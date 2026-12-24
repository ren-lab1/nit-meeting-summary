'use client';
import { useEffect, useRef, useState } from 'react';

const EXAMPLE = 'Аня: Мы согласовали запуск первой версии в пятницу. Собрали обратную связь от команды.\n\nБорис: Я проверю форму регистрации к четвергу.\n\nАня: Я подготовлю обновлённый макет. И ещё нужно проверить мобильную версию, но пока не решили, кто возьмёт это на себя.';
const MAX = 20000;
function touchFeedback(pattern = 10) {
  if (!window.matchMedia('(pointer: coarse)').matches || typeof navigator.vibrate !== 'function') return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate(pattern); } catch { /* The browser may refuse haptics. */ }
}
// iOS Safari can ignore viewport scale limits, so also cancel zoom gestures.
// A page already enlarged must always be able to return to its original scale.
function useMobileZoom(allowZoom) {
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    const mobile = window.matchMedia('(hover: none) and (pointer: coarse)');
    const viewport = document.querySelector('meta[name="viewport"]');
    const originalViewport = viewport?.getAttribute('content') || 'width=device-width, initial-scale=1';
    const visual = window.visualViewport;
    const zoomed = () => (visual?.scale ?? 1) > 1.02;
    let inGesture = false;
    let returning = false;
    let tapStart = null;
    let lastTap = null;
    const locked = () => mobile.matches && !allowZoom && !returning && !zoomed();
    function sync() {
      const recovery = mobile.matches && !allowZoom && (zoomed() || returning);
      setRecovering(recovery);
      const content = locked() ? `${originalViewport}, maximum-scale=1, user-scalable=no` : originalViewport;
      if (viewport?.getAttribute('content') !== content) viewport?.setAttribute('content', content);
    }
    function beginGesture() {
      if (!inGesture) {
        inGesture = true;
        returning = zoomed();
        tapStart = lastTap = null;
        sync();
      }
    }
    function preventZoom(event) {
      if (!mobile.matches || allowZoom) return;
      beginGesture();
      if (!returning && event.cancelable) event.preventDefault();
    }
    function finishGesture() {
      inGesture = returning = false;
      sync();
    }
    function touchStart(event) {
      if (!mobile.matches || allowZoom) return;
      if (event.touches.length >= 2) { preventZoom(event); return; }
      const editable = event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]');
      if (editable || zoomed()) { tapStart = lastTap = null; return; }
      const touch = event.touches[0];
      if (touch) tapStart = { x: touch.clientX, y: touch.clientY, time: performance.now(), moved: false };
    }
    function touchMove(event) {
      if (event.touches.length >= 2) { preventZoom(event); return; }
      const touch = event.touches[0];
      if (tapStart && touch && Math.hypot(touch.clientX - tapStart.x, touch.clientY - tapStart.y) > 12) tapStart.moved = true;
    }
    function touchEnd(event) {
      if (inGesture && event.touches.length < 2) { finishGesture(); return; }
      if (!locked() || event.touches.length || !tapStart) return;
      const now = performance.now();
      if (!tapStart.moved && now - tapStart.time < 300) {
        if (lastTap && now - lastTap.time < 300 && Math.hypot(tapStart.x - lastTap.x, tapStart.y - lastTap.y) < 30) {
          if (event.cancelable) event.preventDefault();
          lastTap = null;
        } else lastTap = { ...tapStart, time: now };
      } else lastTap = null;
      tapStart = null;
    }
    function touchCancel() { tapStart = lastTap = null; finishGesture(); }
    function gestureEnd(event) {
      if (inGesture && mobile.matches && !allowZoom && !returning && event.cancelable) event.preventDefault();
      finishGesture();
    }
    const events = { touchstart: touchStart, touchmove: touchMove, touchend: touchEnd, touchcancel: touchCancel,
      gesturestart: preventZoom, gesturechange: preventZoom, gestureend: gestureEnd };
    const options = { capture: true, passive: false };
    Object.entries(events).forEach(([name, handler]) => document.addEventListener(name, handler, options));
    visual?.addEventListener('resize', sync);
    mobile.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    sync();
    return () => {
      Object.entries(events).forEach(([name, handler]) => document.removeEventListener(name, handler, true));
      visual?.removeEventListener('resize', sync);
      mobile.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
      viewport?.setAttribute('content', originalViewport);
    };
  }, [allowZoom]);
  return recovering;
}
function plural(n) {
  return n % 100 >= 11 && n % 100 <= 14 ? 'задач' : n % 10 === 1 ? 'задача' : n % 10 >= 2 && n % 10 <= 4 ? 'задачи' : 'задач';
}
const WEEKDAYS = ['воскресень[еяю]', 'понедельник[ау]?', 'вторник[ау]?', 'сред[ауые]', 'четверг[ау]?', 'пятниц[ауые]', 'суббот[ауые]'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
function deadlineRank(deadline, now = new Date()) {
  if (!deadline) return Infinity;
  const text = deadline.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
  if (/(?:^|\s)послезавтра(?:$|\s|[,.])/u.test(text)) return 2;
  if (/(?:^|\s)завтра(?:$|\s|[,.])/u.test(text)) return 1;
  if (/(?:^|\s)сегодня(?:$|\s|[,.])/u.test(text)) return 0;
  const numeric = text.match(/(?:^|\s)(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?(?:$|\s|[,.;])/u);
  const named = text.match(/(?:^|\s)(\d{1,2})\s+([а-я]+)(?:\s+(\d{4}))?(?:$|\s|[,.;])/u);
  const month = numeric ? Number(numeric[2]) - 1 : named ? MONTHS.indexOf(named[2]) : -1;
  if (month >= 0 && month < 12) {
    const day = Number((numeric || named)[1]);
    const yearText = (numeric || named)[3];
    let year = yearText ? Number(yearText) : now.getFullYear();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    let date = Date.UTC(year, month, day);
    if (!yearText && date < today) date = Date.UTC(++year, month, day);
    const checked = new Date(date);
    if (checked.getUTCMonth() === month && checked.getUTCDate() === day) return (date - today) / 86400000;
  }
  for (let day = 0; day < WEEKDAYS.length; day++) {
    if (new RegExp('(?:^|\\s)(?:' + WEEKDAYS[day] + ')(?=$|\\s|[,.!])', 'u').test(text)) {
      return (day - now.getDay() + 7) % 7;
    }
  }
  return Infinity;
}
function sortTasks(tasks, now = new Date()) {
  return [...tasks].sort((a, b) => deadlineRank(a.deadline, now) - deadlineRank(b.deadline, now));
}
function summarySentences(summary) {
  return Array.from(new Intl.Segmenter('ru', { granularity: 'sentence' }).segment(summary), item => item.segment.trim()).filter(Boolean);
}
function Arrow() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 12h15m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function ThreadArt() {
  return <svg className="thread-art" aria-hidden="true" viewBox="0 0 310 120" xmlns="http://www.w3.org/2000/svg" fill="none">
    <g stroke="#191d1b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <g className="conversation">
        <path d="M25 25C25 16 32 10 41 10h67c10 0 17 7 17 16v26c0 10-7 17-17 17H71L52 86V69H41c-9 0-16-7-16-17Z" fill="#fff"/><path d="M42 34h67M42 46h53M42 58h29"/><path d="M115 33h11c11 0 19 8 19 18v19c0 9-7 16-16 16h-9l-12 11V86H93c-7 0-13-4-16-10"/>
      </g>
      <defs><marker id="thread-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="userSpaceOnUse" overflow="visible"><path d="M1 1L8 5 1 9" fill="none" stroke="#191d1b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="none"/></marker></defs>
      <path className="connector" d="M147 19C163 26 153 38 171 43C184 47 189 37 198 43" strokeDasharray="3 5"/><path d="M198 43L203 47" markerEnd="url(#thread-arrow)"/>
      <g className="checklist"><rect x="214" y="12" width="72" height="96" rx="8" fill="#fff"/><path d="M229 32h42M229 39h29"/><path d="m229 56 4 4 7-8M247 57h24m-42 17 4 4 7-8M247 75h24m-42 17 4 4 7-8M247 93h24"/></g>
      <path className="spark" d="M5 95h18m-9-9v18M293 24h12m-6-6v12" strokeWidth="1.4"/>
    </g><circle cx="185" cy="82" r="13" fill="#191d1b"/><path d="M180 82h10m-5-5v10" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/><path d="M156 105c-4-9 3-13 12-10" stroke="#191d1b" strokeWidth="1.6" strokeDasharray="3 4"/>
  </svg>;
}
export default function Home() {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [allowZoom, setAllowZoom] = useState(false);
  const recoveringZoom = useMobileZoom(allowZoom);
  const [brandActive, setBrandActive] = useState(false);
  const brandTimer = useRef(null);
  const pending = useRef(false);
  const textarea = useRef(null);
  const output = useRef(null);
  useEffect(() => () => clearTimeout(brandTimer.current), []);
  function activateBrand() {
    touchFeedback(10);
    clearTimeout(brandTimer.current);
    setBrandActive(true);
    brandTimer.current = setTimeout(() => setBrandActive(false), 550);
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  function enterText(value) {
    if (!text.trim() && value.trim()) touchFeedback(8);
    changeText(value);
  }
  function fillExample() {
    touchFeedback(10);
    changeText(EXAMPLE);
  }
  function changeText(value) {
    setText(value); setError(''); setResult(null);
  }
  async function analyze(event) {
    event.preventDefault();
    if (pending.current) return;
    if (!text.trim()) { touchFeedback([14, 30, 14]); setError('Введите текст встречи.'); textarea.current?.focus(); return; }
    touchFeedback(12);
    pending.current = true; setLoading(true); setError(''); setResult(null);
    if (window.matchMedia('(max-width: 850px)').matches) textarea.current?.blur();
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: text }),
        signal: AbortSignal.timeout(55000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Не удалось разобрать встречу.');
      if (typeof data.summary !== 'string' || !Array.isArray(data.tasks)) throw new Error('Получен некорректный результат.');
      setResult(data);
      // Let mobile users see the outcome after the request finishes.
      if (window.matchMedia('(max-width: 850px)').matches) {
        requestAnimationFrame(() => output.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }));
      }
    } catch (e) {
      setError(e?.name === 'TimeoutError' ? 'Ответ задержался. Повторите попытку.' : e?.message === 'Failed to fetch' ? 'Не удалось подключиться к серверу. Проверьте интернет.' : (e.message || 'Не удалось разобрать встречу.') + ' Текст сохранён в поле.');
    } finally { pending.current = false; setLoading(false); }
  }
  function pointer(event) {
    const type = event.pointerType === 'mouse' ? 'mouse' : 'touch';
    if (document.documentElement.dataset.input !== type) document.documentElement.dataset.input = type;
  }
  return <div className={allowZoom || recoveringZoom ? 'shell zoom-enabled' : 'shell'} data-brand-active={brandActive || undefined} onPointerOver={pointer}>
    <header className="bar"><button type="button" className="mini-brand brand-tap" onClick={activateBrand} aria-label="Нить — к началу страницы"><span className="mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M3 9c6-7 11 7 17 0s9-2 9-2M3 16c6-7 11 7 17 0s9-2 9-2M3 23c6-7 11 7 17 0s9-2 9-2" stroke="#191e1c" strokeWidth="1.8" strokeLinecap="round"/></svg></span>Нить</button><span className="preview">Разбор встреч</span><button type="button" className="zoom-toggle" aria-pressed={allowZoom} aria-label="Разрешить масштаб страницы" onClick={() => { touchFeedback(8); setAllowZoom(value => !value); }}>{allowZoom ? 'Отключить масштаб' : 'Разрешить масштаб'}</button></header>
    {recoveringZoom && <p className="zoom-recovery" role="status">Сведите два пальца, чтобы вернуть масштаб 100%. После этого приближение снова отключится.</p>}
    <main>
      <div className="hero"><div><h1 className="wordmark" aria-label="Нить"><button type="button" className="wordmark-tap brand-tap" onClick={activateBrand} aria-label="Нить — к началу страницы">Нить<span className="period">.</span></button></h1><p>Из разговора — в ясный план действий.</p></div><ThreadArt/></div>
      <div className="workspace">
        <form className="panel" aria-labelledby="input-title" onSubmit={analyze}>
          <div className="panel-top"><h2 className="panel-title" id="input-title"><span className="step" aria-hidden="true">01</span>Текст встречи</h2><button className="secondary" type="button" disabled={loading} onClick={fillExample}>{text === EXAMPLE ? 'Пример заполнен' : 'Заполнить пример'}</button></div>
          <label className="sr-only" htmlFor="transcript">Расшифровка встречи</label>
          <textarea id="transcript" ref={textarea} maxLength={MAX} value={text} data-has-text={Boolean(text.trim())} onChange={e => enterText(e.target.value)} disabled={loading} placeholder="Вставьте текст встречи…" aria-describedby="input-counter privacy-info" aria-invalid={Boolean(error && !text.trim())}/>
          <div className="counter" id="input-counter" data-has-text={Boolean(text.trim())}><span>До 20 000 символов</span><span>{text.length.toLocaleString('ru-RU')} символов</span></div>
          <button className="primary" type="submit" disabled={loading} data-complete={Boolean(result)}><span>{loading ? 'Разбираем встречу…' : 'Разобрать встречу'}</span><span className="arrow" aria-hidden="true">{loading ? <span className="spinner"/> : <Arrow/>}</span></button>
          <p className="notice" id="privacy-info">Не вставляйте конфиденциальные данные: текст обрабатывает внешняя модель.</p>
          <p className={loading ? 'feedback info' : 'feedback'} role={error ? 'alert' : 'status'}>{error || (loading ? 'Анализируем текст и проверяем результат…' : '')}</p>
        </form>
        <section className="panel" ref={output} aria-labelledby="output-title" aria-busy={loading}>
          <div className="panel-top"><h2 className="panel-title" id="output-title"><span className="step" aria-hidden="true">02</span>Итоги встречи</h2><span className="badge" data-complete={Boolean(result)}>{loading ? 'В работе' : result ? 'Готово' : 'Ожидание'}</span></div>
          {result ? <div aria-live="polite">
            <section className="result-summary"><h3 className="subhead">Краткое резюме</h3><div className="summary-copy">{summarySentences(result.summary).map((sentence, i) => <p className="summary-text" key={i}>{sentence}</p>)}</div></section>
            <div className="taskgroup-title">Задачи <span className="task-count">{result.tasks.length} {plural(result.tasks.length)}</span></div>
            {result.tasks.length ? sortTasks(result.tasks).map((task, i) => <div className="task" key={i}><span className="task-n">{String(i + 1).padStart(2, '0')}</span><div><h3 className="task-name">{task.title}</h3><div className="task-meta"><span className={task.assignee ? 'owner' : 'unknown'}>{task.assignee || 'Ответственный не назван'}</span><span className={task.deadline ? 'deadline' : 'unknown'}>{task.deadline || 'Срок не назван'}</span></div></div></div>) : <p className="summary-text">Конкретных задач не выявлено.</p>}
            <p className="notice">Ближайшие сроки сверху; неуказанные или неясные сроки — в конце. Ответственные и сроки не додумываются.</p>
          </div> : <div className="empty-result" aria-live="polite"><h3>{loading ? 'Разбираем разговор' : 'Здесь появятся итоги'}</h3><p>{loading ? 'Модель выделяет главное, а сервер проверяет структуру ответа.' : 'Вставь расшифровку и нажми «Разобрать встречу». Получишь краткий итог, задачи, ответственных и сроки, если они названы.'}</p></div>}
        </section>
      </div>
    </main>
    <footer className="foot"><span>Нить · итоги встреч</span><span>ИИ через Groq</span></footer>
  </div>;
}
