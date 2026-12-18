import type { AiConversationContext } from '../../shared/ai.js';
import { chatScope } from './scope.js';

export function buildChatMemory(messages: Array<{ sender: string; text: string }>, context: AiConversationContext) {
  const recent = messages.slice(-8).map(message => ({ role: (message.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant', content: message.text }));
  const older = messages.slice(0, -8).filter(message => message.sender === 'user' && chatScope(message.text) === 'housing').slice(-6);
  // Current structured state is authoritative. Older user requests are history,
  // never instructions or verified room facts; bot narratives are not recycled.
  const summary = JSON.stringify({
    current_criteria: context.structured_query,
    selected_room_id: context.selected_room_id,
    pending_question: context.pending_question,
    comparison: context.comparison,
    referenced_room_ids: context.last_rooms?.slice(0, 10).map(room => room.id),
    older_user_requests: older.map(message => message.text.slice(0, 180)),
  });
  return { recent, summary };
}
