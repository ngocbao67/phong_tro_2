import type { SuggestedAiAction } from '../../shared/ai.js';

export function chooseFollowups(value: unknown, allowed: SuggestedAiAction[]): SuggestedAiAction[] {
  if (!value || typeof value !== 'object') throw new Error('Invalid follow-up selection');
  const ids = (value as { ids?: unknown }).ids;
  if (!Array.isArray(ids) || ids.length < Math.min(3, allowed.length) || ids.length > 4
    || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !allowed.some(option => option.id === id))) {
    throw new Error('Invalid follow-up selection');
  }
  return ids.map(id => allowed.find(option => option.id === id)!);
}
