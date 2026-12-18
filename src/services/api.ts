import { authFetch, getAccessToken, acceptAuth, endAuth } from './auth';
import type { ClearAiFilter, AiChatAction, AiChatResponse, AiChatMessage, AiConversationContext } from '../../shared/ai';
import { readSse } from '../../shared/sse';
/**
 * Frontend API client
 */
import { Room, RoomImage, LocationItem, Amenity, User, Review, Report, StructuredQuery, AdminStats } from '../types';

const API_BASE = '/api';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function checkedJson(res: Response) {
  if (!res.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError('Máy chủ trả về dữ liệu không hợp lệ. Có thể máy chủ cần khởi động lại để cập nhật API.', res.ok ? 502 : res.status);
  }
  let data;
  try { data = await res.json(); }
  catch { throw new ApiError('Dữ liệu trả về từ máy chủ chưa đầy đủ. Vui lòng thử lại.', 502); }
  if (!res.ok) throw new ApiError(data.error || 'Không thể kết nối máy chủ', res.status);
  return data;
}

function getAuthHeaders(): HeadersInit {
  const token = getAccessToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export const api = {
  // Auth
  async login(email: string, password: string) {
    const res = await authFetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Đăng nhập thất bại');
    }
    return acceptAuth(await res.json());
  },

  async register(data: { full_name: string; email: string; phone?: string; password: string }) {
    const res = await authFetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Đăng ký thất bại');
    }
    return acceptAuth(await res.json());
  },

  async getGoogleAuthConfig(): Promise<{ enabled: boolean; client_id: string | null }> {
    const res = await authFetch(`${API_BASE}/auth/google/config`);
    if (!res.ok) {
      return { enabled: false, client_id: null };
    }
    return res.json();
  },

  async loginWithGoogle(credential: string) {
    const res = await authFetch(`${API_BASE}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Đăng nhập bằng Google thất bại');
    }
    return acceptAuth(await res.json());
  },

  async getMe(): Promise<{ user: User }> {
    const res = await authFetch(`${API_BASE}/auth/me`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error('Chưa đăng nhập');
    }
    return res.json();
  },

  // Locations & Amenities
  async getLocations(): Promise<LocationItem[]> {
    const res = await authFetch(`${API_BASE}/locations`);
    return res.json();
  },

  async getAmenities(): Promise<Amenity[]> {
    const res = await authFetch(`${API_BASE}/amenities`);
    return res.json();
  },

  // Rooms
  async getRooms(params: Record<string, any> = {}, signal?: AbortSignal): Promise<{
    data: Room[];
    meta: { total: number; page: number; limit: number; totalPages: number };
    target_location?: LocationItem;
  }> {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        query.append(key, String(val));
      }
    });

    const res = await authFetch(`${API_BASE}/rooms?${query.toString()}`, { signal });
    return checkedJson(res);
  },

  async getRoomDetail(id: string): Promise<
    Room & {
      distances: Array<{
        location_id: string;
        location_name: string;
        short_name: string;
        type: string;
        distance_km: number;
      }>;
      reviews: Review[];
      average_rating: number;
      similar_rooms: Room[];
    }
  > {
    const res = await authFetch(`${API_BASE}/rooms/${id}`);
    if (!res.ok) {
      throw new Error('Không tìm thấy phòng trọ');
    }
    return res.json();
  },

  async createRoom(data: Partial<Room>): Promise<Room> {
    const res = await authFetch(`${API_BASE}/rooms`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Không thể tạo phòng trọ');
    }
    return res.json();
  },

  async updateRoom(id: string, data: Partial<Room>): Promise<Room> {
    const res = await authFetch(`${API_BASE}/rooms/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Không thể cập nhật phòng trọ');
    }
    return res.json();
  },

  async patchRoom(id: string, data: Partial<Room>): Promise<Room> {
    const res = await authFetch(`${API_BASE}/rooms/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Không thể cập nhật phòng trọ');
    }
    return res.json();
  },

  async uploadRoomImages(
    roomId: string,
    files: File[]
  ): Promise<{ success: boolean; uploaded: RoomImage[]; images: RoomImage[] }> {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append('images', file);
    });

    const token = getAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await authFetch(`${API_BASE}/rooms/${roomId}/images`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Lỗi khi tải ảnh lên');
    }
    return res.json();
  },

  async deleteRoomImage(
    roomId: string,
    imageId: string
  ): Promise<{ success: boolean; images: RoomImage[] }> {
    const res = await authFetch(`${API_BASE}/rooms/${roomId}/images/${imageId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Lỗi khi xóa ảnh phòng trọ');
    }
    return res.json();
  },

  async reorderRoomImages(
    roomId: string,
    imageIds: string[]
  ): Promise<{ success: boolean; images: RoomImage[] }> {
    const res = await authFetch(`${API_BASE}/rooms/${roomId}/images/reorder`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ image_ids: imageIds }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Lỗi khi sắp xếp thứ tự ảnh');
    }
    return res.json();
  },

  async setRoomCoverImage(
    roomId: string,
    imageId: string
  ): Promise<{ success: boolean; images: RoomImage[] }> {
    const res = await authFetch(`${API_BASE}/rooms/${roomId}/images/${imageId}/cover`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Lỗi khi đặt ảnh đại diện');
    }
    return res.json();
  },

  async deleteRoom(id: string) {
    const res = await authFetch(`${API_BASE}/rooms/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Không thể xóa phòng trọ');
    }
    return res.json();
  },

  // AI Chat & AI Search
  async sendAiChat(message: string, sessionId?: string, clearFilter?: ClearAiFilter, pageRoomId?: string, action?: AiChatAction, requestId?: string, signal?: AbortSignal, stream?: { onDelta: (text: string) => void; onReset?: () => void }): Promise<AiChatResponse<Room, LocationItem>> {
    const res = await authFetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), ...(stream ? { Accept: 'text/event-stream' } : {}) },
      signal,
      body: JSON.stringify({ message, session_id: sessionId, clear_filter: clearFilter, page_room_id: pageRoomId, action, client_request_id: requestId }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new ApiError(err.error || 'Lỗi xử lý AI Chat', res.status);
    }
    if (res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
      for await (const event of readSse(res.body)) {
        const data = JSON.parse(event.data);
        if (event.event === 'delta' && typeof data.text === 'string') stream?.onDelta(data.text);
        if (event.event === 'reset') stream?.onReset?.();
        if (event.event === 'error') throw new ApiError(data.error || 'Phản hồi bị gián đoạn. Hãy gửi lại tin nhắn.', data.status || 503);
        if (event.event === 'complete') {
          if (typeof data.reply_text !== 'string' || typeof data.session_id !== 'string' || !Array.isArray(data.rooms)
            || (requestId && data.client_request_id !== requestId)) throw new ApiError('Phản hồi hội thoại không hợp lệ.', 502);
          return data;
        }
      }
      throw new ApiError('Phản hồi bị gián đoạn. Hãy gửi lại tin nhắn.', 503);
    }
    return checkedJson(res);
  },

  async getAiChat(sessionId: string, signal?: AbortSignal): Promise<{ session_id: string; messages: AiChatMessage<Room>[]; context: AiConversationContext }> {
    const data = await checkedJson(await authFetch(`${API_BASE}/ai/chat/${sessionId}`, { headers: getAuthHeaders(), signal }));
    if (data?.session_id !== sessionId || !Array.isArray(data.messages) || !data.context || typeof data.context !== 'object') {
      throw new ApiError('Máy chủ chưa trả về lịch sử hội thoại hợp lệ. Vui lòng thử lại sau khi máy chủ cập nhật.', 502);
    }
    return data;
  },

  async clearAiChat(sessionId: string, signal?: AbortSignal): Promise<{ success: boolean; message: string }> {
    const res = await authFetch(`${API_BASE}/ai/chat/${sessionId}`, {
      method: 'DELETE',
      signal,
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Lỗi khi xóa phiên hội thoại');
    }
    return res.json();
  },

  async searchAi(query: string): Promise<{
    structured_query: StructuredQuery;
    reply_text: string;
    rooms: Room[];
    suggest_rooms?: Room[];
    total_matched: number;
    location_info?: LocationItem;
  }> {
    const res = await authFetch(`${API_BASE}/ai/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Lỗi tìm kiếm bằng AI');
    }
    return res.json();
  },

  // Favorites
  async getFavorites(): Promise<Room[]> {
    const res = await authFetch(`${API_BASE}/favorites`, {
      headers: getAuthHeaders(),
    });
    return res.json();
  },

  async toggleFavorite(roomId: string, isFav: boolean) {
    const method = isFav ? 'DELETE' : 'POST';
    const res = await authFetch(`${API_BASE}/favorites/${roomId}`, {
      method,
      headers: getAuthHeaders(),
    });
    return res.json();
  },

  // Reviews
  async submitReview(roomId: string, rating: number, comment: string): Promise<Review> {
    const res = await authFetch(`${API_BASE}/reviews`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ room_id: roomId, rating, comment }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Không thể gửi đánh giá');
    }
    return res.json();
  },

  // Reports
  async submitReport(roomId: string, reason: string, details: string) {
    const res = await authFetch(`${API_BASE}/reports`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ room_id: roomId, reason, details }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Không thể gửi báo cáo');
    }
    return res.json();
  },

  // Contact
  async sendContact(roomId: string, name: string, phone: string, note: string) {
    const res = await authFetch(`${API_BASE}/contact`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ room_id: roomId, name, phone, note }),
    });
    return res.json();
  },

  // Owner Dashboard
  async getOwnerDashboard() {
    const res = await authFetch(`${API_BASE}/owner/dashboard`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error('Lỗi tải dữ liệu chủ trọ');
    }
    return res.json();
  },

  // Admin Dashboard
  async getAdminDashboard(signal?: AbortSignal): Promise<{ stats: AdminStats; recent_rooms: Room[]; recent_reports: Report[] }> {
    const res = await authFetch(`${API_BASE}/admin/dashboard`, {
      headers: getAuthHeaders(), signal,
    });
    return checkedJson(res);
  },

  async getAdminUsers(signal?: AbortSignal): Promise<User[]> {
    const res = await authFetch(`${API_BASE}/admin/users`, {
      headers: getAuthHeaders(), signal,
    });
    return checkedJson(res);
  },

  async getAdminRooms(signal?: AbortSignal): Promise<Room[]> {
    const res = await authFetch(`${API_BASE}/admin/rooms`, {
      headers: getAuthHeaders(), signal,
    });
    return checkedJson(res);
  },

  async toggleUserStatus(userId: string, status: 'active' | 'locked') {
    const res = await authFetch(`${API_BASE}/admin/users/${userId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    return checkedJson(res);
  },

  async updateRoomStatus(roomId: string, status: string) {
    const res = await authFetch(`${API_BASE}/admin/rooms/${roomId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    return checkedJson(res);
  },

  async getAdminReports(signal?: AbortSignal): Promise<Report[]> {
    const res = await authFetch(`${API_BASE}/admin/reports`, {
      headers: getAuthHeaders(), signal,
    });
    return checkedJson(res);
  },

  async updateReportStatus(reportId: string, status: string) {
    const res = await authFetch(`${API_BASE}/admin/reports/${reportId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    return checkedJson(res);
  },

  // Map / GPS Location
  async updateRoomLocation(
    roomId: string,
    coords: { latitude: number | null; longitude: number | null }
  ): Promise<Room> {
    const res = await authFetch(`${API_BASE}/rooms/${roomId}/location`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(coords),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Không thể cập nhật vị trí phòng trọ');
    }
    return res.json();
  },

  async searchGeoAddress(query: string): Promise<Array<{
    name: string;
    display_name: string;
    latitude: number;
    longitude: number;
    type?: string;
    source?: 'preset' | 'osm';
  }>> {
    if (!query || query.trim().length < 2) return [];
    const res = await authFetch(`${API_BASE}/geo/search?q=${encodeURIComponent(query.trim())}`);
    if (!res.ok) {
      return [];
    }
    return res.json();
  },
};
