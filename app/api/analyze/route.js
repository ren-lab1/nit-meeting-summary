import { handleAnalyze } from '../../../backend/analyze.mjs';

export const runtime = 'nodejs';
export const maxDuration = 60;
export async function POST(request) {
  return handleAnalyze(request);
}
