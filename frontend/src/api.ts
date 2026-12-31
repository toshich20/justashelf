import type {
  AdminOrphanCleanupResult,
  AdminOverview,
  AiStatus,
  AnalyzeDraft,
  AuthResponse,
  Category,
  FieldDefinition,
  FriendEntry,
  FriendsOverview,
  Item,
  ItemPayload,
  ItemStatus,
  TelegramCodeResponse,
  TelegramStatus,
  UiTheme,
  UserProfile,
  UserSearchResult,
} from './types';

const TOKEN_KEY = 'justashelf_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `HTTP ${res.status}`);
    throw new Error(errMsg);
  }

  return data as T;
}

export const api = {
  // Auth
  register(username: string, displayName: string, password: string) {
    return request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password }),
    });
  },
  login(username: string, password: string) {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },
  me() {
    return request<UserProfile>('/api/auth/me');
  },
  uploadAvatar(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return request<UserProfile>('/api/auth/me/avatar', {
      method: 'POST',
      body: fd,
    });
  },
  deleteAvatar() {
    return request<UserProfile>('/api/auth/me/avatar', {
      method: 'DELETE',
    });
  },
  updateTheme(theme: UiTheme) {
    return request<UserProfile>('/api/auth/me/theme', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    });
  },
  updateAccentColor(accentColor: string | null) {
    return request<UserProfile>('/api/auth/me/accent-color', {
      method: 'PATCH',
      body: JSON.stringify({ accentColor }),
    });
  },

  // Categories
  listCategories() {
    return request<Category[]>('/api/categories');
  },
  createCategory(payload: {
    slug: string;
    name: string;
    icon: string;
    accentColor: string;
    description: string;
    fieldSchema: FieldDefinition[];
  }) {
    return request<Category>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateCategory(
    id: number,
    payload: {
      slug: string;
      name: string;
      icon: string;
      accentColor: string;
      description: string;
      fieldSchema: FieldDefinition[];
    }
  ) {
    return request<Category>(`/api/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  deleteCategory(id: number) {
    return request<void>(`/api/categories/${id}`, { method: 'DELETE' });
  },

  // Items
  listItems(params?: {
    categoryId?: number | null;
    status?: ItemStatus | null;
    isPrivate?: boolean | null;
    q?: string;
    tag?: string;
  }) {
    const qs = new URLSearchParams();
    if (params?.categoryId) qs.set('categoryId', String(params.categoryId));
    if (params?.status) qs.set('status', params.status);
    if (params?.isPrivate !== null && params?.isPrivate !== undefined) {
      qs.set('isPrivate', String(params.isPrivate));
    }
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.tag?.trim()) qs.set('tag', params.tag.trim());
    const query = qs.toString();
    return request<Item[]>(`/api/items${query ? '?' + query : ''}`);
  },
  createItem(payload: ItemPayload) {
    return request<Item>('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateItem(id: number, payload: ItemPayload) {
    return request<Item>(`/api/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  patchItemStatus(id: number, status: ItemStatus) {
    return request<Item>(`/api/items/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  deleteItem(id: number) {
    return request<void>(`/api/items/${id}`, { method: 'DELETE' });
  },

  // AI & Uploads
  aiStatus() {
    return request<AiStatus>('/api/ai/status');
  },
  uploadYouTubeCookiesFile(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ configured: boolean }>('/api/ai/youtube-cookies', {
      method: 'POST',
      body: fd,
    });
  },
  uploadYouTubeCookiesText(content: string) {
    return request<{ configured: boolean }>('/api/ai/youtube-cookies/text', {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },
  deleteYouTubeCookies() {
    return request<void>('/api/ai/youtube-cookies', { method: 'DELETE' });
  },
  analyze(input: { text?: string; url?: string; image?: File | null; categoryId?: number | null }) {
    const fd = new FormData();
    if (input.text?.trim()) fd.append('text', input.text.trim());
    if (input.url?.trim()) fd.append('url', input.url.trim());
    if (input.image) fd.append('image', input.image);
    const qs = input.categoryId ? `?categoryId=${input.categoryId}` : '';
    return request<AnalyzeDraft>(`/api/ai/analyze${qs}`, {
      method: 'POST',
      body: fd,
    });
  },
  refreshImage(payload: { query: string; categorySlug?: string; sourceUrl?: string; offset: number }) {
    return request<{ imageUrl: string; nextOffset: number; totalCandidates: number; source: string }>(
      '/api/ai/refresh-image',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
  uploadImage(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ url: string; mimeType: string }>('/api/uploads', {
      method: 'POST',
      body: fd,
    });
  },

  // Friends
  getFriends() {
    return request<FriendsOverview>('/api/friends');
  },
  searchUsers(q: string) {
    return request<UserSearchResult[]>(`/api/friends/search?q=${encodeURIComponent(q)}`);
  },
  sendFriendRequest(username: string) {
    return request<FriendEntry>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ username }),
    });
  },
  acceptFriendRequest(friendshipId: number) {
    return request<FriendEntry>(`/api/friends/${friendshipId}/accept`, { method: 'POST' });
  },
  removeFriendship(friendshipId: number) {
    return request<void>(`/api/friends/${friendshipId}`, { method: 'DELETE' });
  },
  listFriendCategories(friendUserId: number) {
    return request<Category[]>(`/api/friends/${friendUserId}/categories`);
  },
  cloneFriendCategory(friendUserId: number, categoryId: number) {
    return request<Category>(`/api/friends/${friendUserId}/categories/${categoryId}/clone`, {
      method: 'POST',
    });
  },
  listFriendItems(friendUserId: number, params?: { categoryId?: number | null; q?: string }) {
    const qs = new URLSearchParams();
    if (params?.categoryId) qs.set('categoryId', String(params.categoryId));
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    const query = qs.toString();
    return request<Item[]>(`/api/friends/${friendUserId}/items${query ? '?' + query : ''}`);
  },
  cloneFriendItem(friendUserId: number, itemId: number) {
    return request<Item>(`/api/friends/${friendUserId}/items/${itemId}/clone`, {
      method: 'POST',
    });
  },

  // Telegram Bot Linking
  telegramStatus() {
    return request<TelegramStatus>('/api/telegram/status');
  },
  generateTelegramCode() {
    return request<TelegramCodeResponse>('/api/telegram/code', { method: 'POST' });
  },
  unlinkTelegram() {
    return request<void>('/api/telegram/link', { method: 'DELETE' });
  },

  // Admin
  adminOverview() {
    return request<AdminOverview>('/api/admin/overview');
  },
  adminCleanupOrphans() {
    return request<AdminOrphanCleanupResult>('/api/admin/storage/cleanup-orphans', {
      method: 'POST',
    });
  },
};
