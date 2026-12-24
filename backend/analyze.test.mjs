import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnalyze, normalizeResult, MODEL } from './analyze.mjs';

const transcript = 'Аня: Запуск в пятницу. Борис: Проверю форму регистрации к четвергу. Аня: Я подготовлю обновлённый макет. Проверить мобильную версию, но ответственный пока не назначен.';
const valid = { summary: 'Запуск в пятницу.', tasks: [
  { title: 'Проверить форму регистрации', evidence: 'Борис: Проверю форму регистрации к четвергу.', assignee: 'Борис', assigneeEvidence: 'Борис: Проверю форму регистрации к четвергу.', deadline: 'к четвергу', deadlineEvidence: 'Борис: Проверю форму регистрации к четвергу.' },
  { title: 'Подготовить макет', evidence: 'Аня: Я подготовлю обновлённый макет.', assignee: 'Аня', assigneeEvidence: 'Аня: Я подготовлю обновлённый макет.', deadline: null, deadlineEvidence: null },
  { title: 'Проверить мобильную версию', evidence: 'Проверить мобильную версию, но ответственный пока не назначен.', assignee: null, assigneeEvidence: null, deadline: null, deadlineEvidence: null }
] };
const request = data => new Request('http://localhost/api/analyze', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(data) });
const fakeResponse = data => Response.json({ choices: [{ finish_reason:'stop', message:{content:JSON.stringify(data)} }] });
test('explicit assignee and deadline, unknown stay null', async () => {
  let called = 0;
  const r = await handleAnalyze(request({transcript}),{apiKey:'test-only',fetchImpl:async(url,info)=>{
    called++;
    assert.match(url,/api\.groq\.com/);
    const body=JSON.parse(info.body);
    assert.equal(body.model, MODEL);assert.equal(body.messages[1].content,transcript);
    assert.equal(body.response_format.json_schema.strict,true);
    return fakeResponse(valid);
  }});
  assert.equal(r.status,200);assert.equal(called,1);
  assert.equal(r.headers.get('cache-control'),'no-store');
  const d=await r.json();assert.equal(d.tasks[0].deadline,'к четвергу');assert.equal(d.tasks[1].deadline,null);assert.equal(d.tasks[2].assignee,null);
});
test('empty text never invokes provider', async () => {
  const r=await handleAnalyze(request({transcript:' \n\t '}),{fetchImpl:()=>assert.fail('provider invoked')});
  assert.equal(r.status,400);
});
test('over limit never invokes provider', async () => {
  const r=await handleAnalyze(request({transcript:'я'.repeat(20001)}),{fetchImpl:()=>assert.fail('provider invoked')});
  assert.equal(r.status,413);
});
test('unknown or invented names/deadlines dropped', () => {
  const task={...valid.tasks[0],assignee:'Вася',assigneeEvidence:valid.tasks[0].evidence,deadline:'завтра',deadlineEvidence:valid.tasks[0].evidence};
  const d=normalizeResult({summary:'Итог',tasks:[task]},transcript);
  assert.equal(d.tasks[0].assignee,null);assert.equal(d.tasks[0].deadline,null);
});
test('task without source evidence fails',()=>{
  assert.throws(()=>normalizeResult({summary:'Итог',tasks:[{...valid.tasks[0],evidence:'Выдуманная цитата'}]},transcript),/подтвердить/);
});
test('no tasks remains empty',()=>{
  assert.deepEqual(normalizeResult({summary:'Обсудили результаты.',tasks:[]},'Обсудили результаты.').tasks,[]);
});
test('provider 429 is retryable without fake result',async()=>{
  const r=await handleAnalyze(request({transcript}),{apiKey:'test-only',fetchImpl:async()=>new Response('',{status:429})});
  assert.equal(r.status,429);assert.match((await r.json()).error,/лимит/i);
});
test('invalid model JSON rejected',async()=>{
  const r=await handleAnalyze(request({transcript}),{apiKey:'test-only',fetchImpl:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'not JSON'}}]})});
  assert.equal(r.status,502);
});
test('missing key is explicit',async()=>{
  const r=await handleAnalyze(request({transcript}),{apiKey:'',fetchImpl:()=>assert.fail('provider called')});assert.equal(r.status,503);
});
test('cross-site rejected',async()=>{
  const r=await handleAnalyze(new Request('http://localhost/api/analyze',{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'cross-site'},body:JSON.stringify({transcript})}),{fetchImpl:()=>assert.fail()});
  assert.equal(r.status,403);
});
test('release date from a different conversation fragment is not a task deadline',()=>{
  const task={...valid.tasks[1],deadline:'в пятницу',deadlineEvidence:'Аня: Запуск в пятницу.'};
  const d=normalizeResult({summary:'Запуск в пятницу.',tasks:[task]},transcript);
  assert.equal(d.tasks[0].deadline,null);
});
test('scheduled release is a summary fact and not an unassigned task',()=>{
  const text='Аня: Запуск первой версии в пятницу.';
  const d=normalizeResult({summary:'Запуск в пятницу.',tasks:[{title:'Запуск первой версии',evidence:text,assignee:null,assigneeEvidence:null,deadline:'в пятницу',deadlineEvidence:text}]},text);
  assert.deepEqual(d.tasks,[]);
});
test('explicit launch commitment stays a task',()=>{
  const text='Аня: Я запущу первую версию в пятницу.';
  const d=normalizeResult({summary:'План запуска.',tasks:[{title:'Запуск первой версии',evidence:text,assignee:'Аня',assigneeEvidence:text,deadline:'в пятницу',deadlineEvidence:text}]},text);
  assert.equal(d.tasks.length,1);
});


test('assignee evidence may include adjacent introduction and task', () => {
  for (const name of ['Миха', 'Миша', 'Зоя', 'Alex', 'Nika_7', 'Иван Петров', 'Лёша']) {
    const action = 'До среды подготовлю отчёт.';
    const text = `Я ${name}. ${action}`;
    const task = {title:'Подготовить отчёт', evidence:action, assignee:name,
      assigneeEvidence:text, deadline:'До среды', deadlineEvidence:action};
    assert.equal(normalizeResult({summary:'План.',tasks:[task]},text).tasks[0].assignee,name);
  }
});
test('assignee can be explicitly recorded after the task', () => {
  const action = 'До среды проверить форму.';
  const text = action + '\nОтветственный: Жека';
  const task = {title:'Проверить форму', evidence:action, assignee:'Жека',
    assigneeEvidence:text, deadline:'До среды', deadlineEvidence:action};
  assert.equal(normalizeResult({summary:'План.',tasks:[task]},text).tasks[0].assignee,'Жека');
});
test('unrelated or partial names still do not assign a task', () => {
  const action = 'Проверить форму до среды.';
  const text = 'Миша обсуждал дизайн. ' + action;
  const task = {title:'Проверить форму', evidence:action, assignee:'Миша',
    assigneeEvidence:'Миша обсуждал дизайн.', deadline:'до среды', deadlineEvidence:action};
  assert.equal(normalizeResult({summary:'План.',tasks:[task]},text).tasks[0].assignee,null);
  const partial = { ...task, assignee:'Миш', assigneeEvidence:text };
  assert.equal(normalizeResult({summary:'План.',tasks:[partial]},text).tasks[0].assignee,null);
});

test('short note with name on a separate line retains assignee', () => {
  const action = 'Задача: выполнить монтаж до среды.';
  const text = 'Миха. ' + action;
  const task = {title:'Выполнить монтаж', evidence:action, assignee:'Миха', assigneeEvidence:text,
    deadline:'до среды', deadlineEvidence:action};
  const result = normalizeResult({summary:'План.',tasks:[task]},text).tasks[0];
  assert.equal(result.assignee,'Миха');
  assert.equal(result.deadline,'до среды');
});
