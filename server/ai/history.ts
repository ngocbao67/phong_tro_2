import type { AiChatMessage, AiConversationContext } from '../../shared/ai.js';
import { getChatMessages, getRoomById, listCompletedChatRequests, type ChatSession, type Room } from '../db.js';
import { suggestedChatActions } from './actions.js';

// Restore saved replies without running search or calling a model.
export async function restoreChatHistory(session: ChatSession): Promise<AiChatMessage<Room>[]> {
  const stored = await getChatMessages(session.id);
  const requests = listCompletedChatRequests(session.id);
  const requestByMessage = new Map(requests.flatMap(request => [
    [request.user_message_id, request] as const, [request.bot_message_id, request] as const,
  ]));
  const roomIds = new Set<string>();
  for (const message of stored) {
    const reply = requestByMessage.get(message.id)?.response;
    for (const room of [...(reply?.rooms || message.matched_rooms || []), ...(reply?.suggest_rooms || [])]) roomIds.add(room.id);
    for (const suggestion of reply?.actions || []) {
      const action = suggestion.action;
      if (action.type === 'select_room' || action.type === 'room_question') roomIds.add(action.room_id);
      if (action.type === 'compare') action.room_ids.forEach(id => roomIds.add(id));
    }
  }
  const current = await Promise.all([...roomIds].map(id => getRoomById(id)));
  const publicIds = new Set(current.filter(room => room?.status === 'available' && room.province === 'Thái Nguyên').map(room => room!.id));
  const messages: AiChatMessage<Room>[] = stored.map(message => {
    const request = requestByMessage.get(message.id);
    const reply = message.sender === 'bot' ? request?.response : undefined;
    const result: AiChatMessage<Room> = {
      id: message.id, sender: message.sender, text: message.text, created_at: message.created_at,
      client_request_id: request?.client_request_id,
    };
    if (message.sender === 'bot') {
      result.intent = reply?.intent;
      result.location_info = reply?.location_info;
      result.structured_query = reply?.structured_query || message.structured_query;
      result.rooms = (reply?.rooms || message.matched_rooms || []).filter((room: Room) => publicIds.has(room.id));
      result.suggest_rooms = (reply?.suggest_rooms || []).filter(room => publicIds.has(room.id));
      result.total_matched = reply?.total_matched;
      result.actions = reply?.actions?.filter(suggestion => {
        const action = suggestion.action;
        if (action.type === 'select_room' || action.type === 'room_question') return publicIds.has(action.room_id);
        if (action.type === 'compare') return action.room_ids.every(id => publicIds.has(id));
        return true;
      });
    }
    return result;
  });
  const latest = [...messages].reverse().find(message => message.sender === 'bot');
  if (latest) {
    const context = session.context as AiConversationContext;
    const latestReply = requestByMessage.get(latest.id)?.response;
    latest.actions = latestReply?.scope_restricted ? latest.actions : await suggestedChatActions({
      ...context,
      structured_query: { ...context.structured_query, province: 'Thái Nguyên', amenities: context.structured_query?.amenities || [] },
      rooms: latest.rooms || [], suggest_rooms: latest.suggest_rooms || [],
    }, stored.filter(message => message.sender === 'user').at(-1)?.text || '');
    if (!latestReply?.scope_restricted && latestReply?.actions?.length) {
      const refreshed = new Map(latest.actions?.map(suggestion => [suggestion.id, suggestion]));
      const preserved = latestReply.actions.map(suggestion => refreshed.get(suggestion.id)).filter(suggestion => suggestion !== undefined);
      if (preserved.length) latest.actions = preserved;
    }
  }
  return messages;
}
