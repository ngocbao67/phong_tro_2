import { AsyncLocalStorage } from 'node:async_hooks';

const deadlines = new AsyncLocalStorage<number>();

export function withAiDeadline<T>(work: () => Promise<T>): Promise<T> {
  if (deadlines.getStore() !== undefined) return work();
  const configured = Number(process.env.AI_REQUEST_TIMEOUT_MS);
  const budget = Number.isFinite(configured) && configured > 0 ? Math.min(configured, 60000) : 15000;
  return deadlines.run(Date.now() + budget, work);
}

export function remainingAiTime(cap = 15000): number {
  const remaining = (deadlines.getStore() ?? Date.now() + cap) - Date.now();
  if (remaining <= 0) throw new Error('AI request deadline exceeded');
  return Math.max(1, Math.min(cap, remaining));
}
