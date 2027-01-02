import type {
  AuthRole,
  AuthStatus,
  AuthUser,
  CleanupRequest,
  CleanupResult,
  ConsistencyFixResult,
  ConsistencyReport,
  ConvertibleImageItem,
  GraphData,
  HealthInfo,
  ImageReplaceResult,
  ImportZipResult,
  IntegrityReport,
  NoteDetail,
  NoteSummary,
  SearchResult,
  SpaceUsageReport,
  TagItem,
  TaskItem,
  TemplateItem,
  TrashItem,
  TreeNode,
  VaultAccessRule,
  VaultMaintenanceInfo,
  VaultPermissionsResponse,
  VaultsResponse,
  FolderBrowseResponse,
} from './types';

export class ConflictError extends Error {
  currentMtime: number;
  currentContent: string;
  constructor(detail: string, currentMtime: number, currentContent: string) {
    super(detail);
    this.name = 'ConflictError';
    this.currentMtime = currentMtime;
    this.currentContent = currentContent;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...options?.headers },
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
  register: (username: string, password: string, remember = true) =>
    request<{ authenticated: boolean; username: string | null; role?: AuthRole | null }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ username, password, remember }),
      },
    ),
  login: (username: string, password: string, remember = false) =>
    request<{ authenticated: boolean; username: string | null; role?: AuthRole | null }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password, remember }),
      },
    ),
  logout: () =>
    request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateAuthSettings: (payload: {
    enabled?: boolean;
    allow_registration?: boolean;
    current_password?: string;
    new_username?: string;
    new_password?: string;
  }) =>
    request<AuthStatus>('/api/auth/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  listUsers: () => request<{ users: AuthUser[] }>('/api/auth/users'),
  createUser: (username: string, password: string, role: AuthRole = 'member', vault_dir?: string) =>
    request<{ user: AuthUser; users: AuthUser[] }>('/api/auth/users', {
      method: 'POST',
      body: JSON.stringify({ username, password, role, vault_dir }),
    }),
  updateUser: (
    username: string,
    payload: { role?: AuthRole; vault_dir?: string; new_password?: string },
  ) =>
    request<{ user: AuthUser; users: AuthUser[] }>(
      `/api/auth/users/${encodeURIComponent(username)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),
  deleteUser: (username: string) =>
    request<{ users: AuthUser[] }>(`/api/auth/users/${encodeURIComponent(username)}`, {
      method: 'DELETE',
    }),
  getVaultPermissions: () => request<VaultPermissionsResponse>('/api/auth/vault-permissions'),
  updateVaultPermissions: (vaultName: string, rule: VaultAccessRule) =>
    request<VaultPermissionsResponse>(
      `/api/auth/vault-permissions/${encodeURIComponent(vaultName)}`,
      {
        method: 'PUT',
        body: JSON.stringify(rule),
      },
    ),
  createSampleVault: (name?: string) =>
    request<VaultsResponse>('/api/vaults/sample', {
      method: 'POST',
      body: JSON.stringify(name ? { name } : {}),
    }),
  listTrash: () => request<{ items: TrashItem[] }>('/api/trash'),
  restoreTrash: (name: string) =>
    request<{ restored: string }>('/api/trash/restore', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  deleteTrashItem: (name: string) =>
    request<{ deleted: string }>('/api/trash/delete', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  emptyTrash: () => request<{ emptied: boolean }>('/api/trash', { method: 'DELETE' }),
  purgeTrash: (olderThanDays: number, dryRun: boolean) =>
    request<{ count: number; size: number; dry_run: boolean }>('/api/trash/purge', {
      method: 'POST',
      body: JSON.stringify({ older_than_days: olderThanDays, dry_run: dryRun }),
    }),
  health: () => request<HealthInfo>('/api/health'),
  vaultVersion: () => request<{ version: number[] }>('/api/vault-version'),
  tree: () => request<{ tree: TreeNode[]; note_count: number }>('/api/tree'),
  notes: () => request<{ notes: NoteSummary[] }>('/api/notes'),
  getNote: (path: string) =>
    request<NoteDetail>(`/api/note?path=${encodeURIComponent(path)}`),
  createNote: (path: string, content = '') =>
    request<NoteDetail>('/api/note', {
      method: 'POST',
      body: JSON.stringify({ path, content }),
    }),
  saveNote: async (path: string, content: string, expected_mtime?: number) => {
    const res = await fetch('/api/note', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, content, expected_mtime }),
    });
    if (res.status === 409) {
      const data = (await res.json()) as {
        detail?: string;
        current_mtime?: number;
        current_content?: string;
      };
      throw new ConflictError(
        data.detail ?? 'Note modified externally.',
        data.current_mtime ?? Date.now() / 1000,
        data.current_content ?? '',
      );
    }
    if (!res.ok) {
      if (res.status === 401) unauthorizedHandler?.();
      let detail = `Request failed (${res.status})`;
      try {
        const data = (await res.json()) as { detail?: string };
        if (data.detail) detail = data.detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return (await res.json()) as NoteDetail;
  },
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
  rename: (
    old_path: string,
    new_path: string,
    conflict?: 'fail' | 'replace' | 'keep-both',
  ) =>
    request<{ old_path: string; new_path: string; updated_links: number }>('/api/rename', {
      method: 'POST',
      body: JSON.stringify({ old_path, new_path, conflict }),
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
  renameTag: (body: {
    old_tag: string;
    new_tag: string;
    include_subtags?: boolean;
    dry_run?: boolean;
  }) =>
    request<{
      old_tag: string;
      new_tag: string;
      affected: Array<{ path: string; title: string; matches: number; subtag_matches: number }>;
      total_notes: number;
      total_matches: number;
      total_subtag_matches: number;
      applied: boolean;
    }>('/api/tags/rename', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  searchReplace: (body: {
    query: string;
    replacement: string;
    case_sensitive?: boolean;
    whole_word?: boolean;
    paths?: string[];
    dry_run?: boolean;
  }) =>
    request<{
      query: string;
      replacement: string;
      affected: Array<{
        path: string;
        title: string;
        count: number;
        previews: Array<{ line: number; before: string; after: string }>;
      }>;
      total_notes: number;
      total_matches: number;
      applied: boolean;
    }>('/api/search/replace', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  search: (q: string, options?: { caseSensitive?: boolean; wholeWord?: boolean }) => {
    const params = new URLSearchParams({ q });
    if (options?.caseSensitive) params.set('case_sensitive', 'true');
    if (options?.wholeWord) params.set('whole_word', 'true');
    return request<{ query: string; results: SearchResult[] }>(
      `/api/search?${params.toString()}`,
    );
  },
  graph: (center?: string, depth = 1) => {
    const params = new URLSearchParams();
    if (center) {
      params.set('center', center);
      params.set('depth', String(depth));
    }
    const qs = params.toString();
    return request<GraphData>(`/api/graph${qs ? `?${qs}` : ''}`);
  },
  getCanvas: (path: string) =>
    request<{ path: string; nodes: unknown[]; edges: unknown[]; mtime: number }>(
      `/api/canvas?path=${encodeURIComponent(path)}`,
    ),
  createCanvas: (path: string) =>
    request<{ path: string; nodes: unknown[]; edges: unknown[]; mtime: number }>('/api/canvas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }),
  saveCanvas: (path: string, data: { nodes: unknown[]; edges: unknown[] }) =>
    request<{ path: string; mtime: number }>('/api/canvas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, nodes: data.nodes, edges: data.edges }),
    }),
  reindex: () => request<HealthInfo>('/api/reindex', { method: 'POST' }),
  getSettings: () =>
    request<{ settings: Record<string, unknown> }>('/api/settings'),
  saveSettings: (settings: Record<string, unknown>) =>
    request<{ settings: Record<string, unknown> }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),
  vaults: () => request<VaultsResponse>('/api/vaults'),
  createVault: (name: string) =>
    request<VaultsResponse>('/api/vaults', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  selectVault: (name: string) =>
    request<VaultsResponse>('/api/vaults/select', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameVault: (old_name: string, new_name: string) =>
    request<VaultsResponse>('/api/vaults/rename', {
      method: 'POST',
      body: JSON.stringify({ old_name, new_name }),
    }),
  closeVault: (name: string) =>
    request<VaultsResponse>('/api/vaults/close', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  openVault: (path: string) =>
    request<VaultsResponse>('/api/vaults/open', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  browseFolders: (path = '') =>
    request<FolderBrowseResponse>(`/api/fs/browse?path=${encodeURIComponent(path)}`),
  deleteVault: (name: string) =>
    request<VaultsResponse>(`/api/vaults/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  importVaultZip: async (
    file: File,
    options: {
      target?: 'active' | 'new';
      vaultName?: string;
      conflict?: 'overwrite' | 'skip' | 'rename';
      stripRoot?: boolean;
    } = {},
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('target', options.target ?? 'active');
    if (options.vaultName) {
      form.append('vault_name', options.vaultName);
    }
    form.append('conflict', options.conflict ?? 'overwrite');
    form.append('strip_root', options.stripRoot === false ? 'false' : 'true');
    const res = await fetch('/api/vaults/import', {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
    });
    if (!res.ok) {
      if (res.status === 401) {
        unauthorizedHandler?.();
      }
      let detail = `Import failed (${res.status})`;
      try {
        const data = (await res.json()) as { detail?: string };
        if (data.detail) detail = data.detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return (await res.json()) as ImportZipResult;
  },
  tasks: (includeCompleted = false) =>
    request<{ tasks: TaskItem[] }>(
      `/api/tasks?include_completed=${includeCompleted ? 'true' : 'false'}`,
    ),
  toggleTask: (path: string, line: number) =>
    request<{ ok: boolean }>('/api/tasks/toggle', {
      method: 'POST',
      body: JSON.stringify({ path, line }),
    }),
  vaultMaintenanceInfo: () =>
    request<VaultMaintenanceInfo>('/api/vault/maintenance/info'),
  analyzeVaultSpace: () =>
    request<SpaceUsageReport>('/api/vault/maintenance/analyze'),
  cleanupVault: (payload: CleanupRequest) =>
    request<CleanupResult>('/api/vault/maintenance/cleanup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listEmptyFolders: () =>
    request<{ empty_folders: string[]; count: number }>('/api/vault/maintenance/empty-folders'),
  checkVaultConsistency: () =>
    request<ConsistencyReport>('/api/vault/maintenance/consistency'),
  fixVaultConsistency: () =>
    request<ConsistencyFixResult>('/api/vault/maintenance/consistency/fix', {
      method: 'POST',
    }),
  checkVaultIntegrity: () =>
    request<IntegrityReport>('/api/vault/maintenance/integrity'),
  listConvertibleImages: () =>
    request<{ images: ConvertibleImageItem[]; total_count: number; total_bytes: number }>(
      '/api/vault/maintenance/images',
    ),
  replaceImageWithWebp: async (originalPath: string, webpBlob: Blob, filename: string) => {
    const form = new FormData();
    form.append('original_path', originalPath);
    form.append('file', new File([webpBlob], filename, { type: 'image/webp' }));
    const res = await fetch('/api/vault/maintenance/replace-image', {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
    });
    if (!res.ok) {
      if (res.status === 401) {
        unauthorizedHandler?.();
      }
      let detail = `Replace failed (${res.status})`;
      try {
        const data = (await res.json()) as { detail?: string };
        if (data.detail) detail = data.detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return (await res.json()) as ImageReplaceResult;
  },
  trashMaintenanceAttachment: (path: string) =>
    request<{ trashed: string; path: string }>('/api/vault/maintenance/trash-attachment', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  trashMaintenanceAttachments: (paths: string[]) =>
    request<{ trashed_count: number; trashed: string[]; skipped: string[] }>(
      '/api/vault/maintenance/trash-attachments',
      {
        method: 'POST',
        body: JSON.stringify({ paths }),
      },
    ),
};
