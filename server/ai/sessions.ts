const pendingSessions = new Map<string, Promise<unknown>>();

// Serialize context updates for a session while allowing independent sessions to proceed.
export async function withSessionLock<T>(id: string, work: () => Promise<T>): Promise<T> {
  const previous = pendingSessions.get(id) || Promise.resolve();
  const current = previous.catch(() => undefined).then(work);
  pendingSessions.set(id, current);
  try {
    return await current;
  } finally {
    if (pendingSessions.get(id) === current) pendingSessions.delete(id);
  }
}
