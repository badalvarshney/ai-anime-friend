const AUTH_TOKEN_KEY = 'ai_anime_auth_token_v1';

export function getStoredAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getApiBase() {
  if (typeof window !== 'undefined' && window.desktopApp?.apiBaseUrl) {
    return window.desktopApp.apiBaseUrl.replace(/\/+$/, '');
  }
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim()) {
    const clean = envUrl.trim().replace(/\/+$/, '');
    return clean.endsWith('/api') ? clean : `${clean}/api`;
  }
  return '/api';
}

async function request(path, options = {}) {
  const token = getStoredAuthToken();
  const base = getApiBase();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request('/health'),

  // Auth & Cloud Account Sync
  register: ({ email, password, displayName }) =>
    request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName }),
    }),
  login: ({ email, password }) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  getMe: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),

  // Releases & Downloads
  getDownloads: () => request('/downloads'),

  // Conversations & Chat
  getConversations: () => request('/conversations'),
  createConversation: (title) =>
    request('/conversations', { method: 'POST', body: JSON.stringify({ title }) }),
  getConversation: (id) => request(`/conversations/${encodeURIComponent(id)}`),
  deleteConversation: (id) =>
    request(`/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearConversations: () => request('/conversations', { method: 'DELETE' }),
  sendMessage: ({ conversationId, message, language, includeAudio = false }) =>
    request('/chat', {
      method: 'POST',
      body: JSON.stringify({ conversationId, message, language, includeAudio }),
    }),
  greetCall: ({ conversationId, language, includeAudio = false }) =>
    request('/call/greet', {
      method: 'POST',
      body: JSON.stringify({ conversationId, language, includeAudio }),
    }),
  sendVoiceTurn: (formData) =>
    request('/call/voice-turn', {
      method: 'POST',
      body: formData,
    }),

  // Memories
  getMemories: () => request('/memories'),
  addMemory: ({ category, key, value, importance }) =>
    request('/memories', {
      method: 'POST',
      body: JSON.stringify({ category, key, value, importance }),
    }),
  deleteMemory: (id) => request(`/memories/${id}`, { method: 'DELETE' }),
  clearMemories: () => request('/memories', { method: 'DELETE' }),

  // Settings & API keys
  getSettings: () => request('/settings'),
  updateSettings: (payload) =>
    request('/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  saveApiKey: ({ provider, apiKey, baseUrl }) =>
    request('/settings/api-key', {
      method: 'POST',
      body: JSON.stringify({ provider, apiKey, baseUrl }),
    }),

  // Characters
  getCharacters: () => request('/characters'),
  updateCharacterAppearance: (id, payload) =>
    request(`/characters/${encodeURIComponent(id)}/appearance`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Speech Visemes
  getVisemes: (text, rate) =>
    request('/speech/visemes', {
      method: 'POST',
      body: JSON.stringify({ text, rate }),
    }),
};
