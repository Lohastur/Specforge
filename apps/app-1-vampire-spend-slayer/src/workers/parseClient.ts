import { parseSpendInput, type SpendInput, type SpendParseResult } from '../parsers/parseSpendInput';
import type { ParseRequest, ParseResponse } from './parse.worker';

type Pending = { resolve: (r: SpendParseResult) => void; reject: (e: Error) => void };

let worker: Worker | undefined;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker | undefined {
  if (typeof Worker === 'undefined') return undefined;
  if (!worker) {
    worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module', name: 'spend-parser' });
    worker.addEventListener('message', (event: MessageEvent<ParseResponse>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      if (event.data.ok) job.resolve(event.data.result);
      else job.reject(new Error(event.data.error));
    });
    worker.addEventListener('error', (event) => {
      const error = new Error(event.message || 'Parse worker failed');
      for (const job of pending.values()) job.reject(error);
      pending.clear();
      worker?.terminate();
      worker = undefined;
    });
  }
  return worker;
}

/** REQ-APP1-01: parses off the UI thread; falls back to the main thread where workers are unavailable. */
export function parseInWorker(input: SpendInput): Promise<SpendParseResult> {
  const w = getWorker();
  if (!w) return Promise.resolve(parseSpendInput(input));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const request: ParseRequest = { id, input };
    w.postMessage(request);
  });
}
