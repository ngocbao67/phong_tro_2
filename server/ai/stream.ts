import type { Request, Response } from 'express';

export function chatTransport(req: Request, res: Response) {
  const enabled = req.get('Accept')?.includes('text/event-stream') === true;
  let hasDelta = false;
  let completed = false;
  res.once('close', () => { if (enabled && !completed) console.warn('[AI Chat] AI_STREAM_INTERRUPTED'); });
  const event = (name: string, data: unknown) => {
    if (!res.destroyed && !res.writableEnded) res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const start = () => {
    if (!enabled || res.headersSent || res.destroyed) return;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    event('start', {});
  };
  const delta = (text: string) => {
    if (!enabled || !text) return;
    start();
    hasDelta = true;
    event('delta', { text });
  };
  return {
    enabled, start, delta,
    reset() { if (enabled) { hasDelta = false; event('reset', {}); } },
    complete<T extends { reply_text: string }>(reply: T) {
      if (!enabled) return res.json(reply);
      start();
      if (!hasDelta) delta(reply.reply_text);
      completed = true;
      event('complete', reply);
      return res.end();
    },
    error(message: string) {
      if (!res.headersSent) return res.status(503).json({ error: message });
      event('error', { error: message, status: 503 });
      return res.end();
    },
  };
}
