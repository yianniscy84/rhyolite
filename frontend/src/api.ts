import type {
  AuthStatus,
  GraphData,
  HealthInfo,
  NoteDetail,
  NoteSummary,
  SearchResult,
  TagItem,
  TemplateItem,
  TreeNode,
} from './types';

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      unauthorizedHandler?.();
    }
    let detail = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) detail = data.detail;
    } catch {
      // ignore json parse errors
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export const api = {
  authStatus: () => request<AuthStatus>('/api/auth/status'),
  login: (username: string, password: string, remember = false) =>
    request<{ authenticated: boolean; username: string | null }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, remember }),
    }),
  logout: () =>
    request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),
  health: () => request<HealthInfo>('/api/health'),
  tree: () => request<{ tree: TreeNode[]; note_count: number }>('/api/tree'),
  notes: () => request<{ notes: NoteSummary[] }>('/api/notes'),
  getNote: (path: string) =>
    request<NoteDetail>(`/api/note?path=${encodeURIComponent(path)}`),
  createNote: (path: string, content = '') =>
    request<NoteDetail>('/api/note', {
      method: 'POST',
      body: JSON.stringify({ path, content }),
    }),
  saveNote: (path: string, content: string) =>
    request<NoteDetail>('/api/note', {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    }),
  deleteNote: (path: string) =>
    request<{ deleted: string }>(`/api/note?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    }),
  createFolder: (path: string) =>
    request<{ path: string }>('/api/folder', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  deleteFolder: (path: string) =>
    request<{ deleted: string }>(`/api/folder?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    }),
  rename: (old_path: string, new_path: string) =>
    request<{ old_path: string; new_path: string; updated_links: number }>('/api/rename', {
      method: 'POST',
      body: JSON.stringify({ old_path, new_path }),
    }),
  templates: () => request<{ templates: TemplateItem[] }>('/api/templates'),
  uploadAttachment: async (file: File, folder = 'Attachments') => {
    const form = new FormData();
    form.append('file', file);
    form.append('folder', folder);
    const res = await fetch('/api/upload', {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
    });
    if (!res.ok) {
      if (res.status === 401) {
        unauthorizedHandler?.();
      }
      let detail = `Upload failed (${res.status})`;
      try {
        const data = (await res.json()) as { detail?: string };
        if (data.detail) detail = data.detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return (await res.json()) as { path: string; filename: string; size: number };
  },
  tags: () => request<{ tags: TagItem[] }>('/api/tags'),
  search: (q: string) =>
    request<{ query: string; results: SearchResult[] }>(
      `/api/search?q=${encodeURIComponent(q)}`,
    ),
  graph: (center?: string, depth = 1) => {
    const params = new URLSearchParams();
    if (center) {
      params.set('center', center);
      params.set('depth', String(depth));
    }
    const qs = params.toString();
    return request<GraphData>(`/api/graph${qs ? `?${qs}` : ''}`);
  },
  reindex: () => request<HealthInfo>('/api/reindex', { method: 'POST' }),
};
