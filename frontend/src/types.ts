export interface TreeNode {
  type: 'folder' | 'note' | 'attachment';
  name: string;
  path: string;
  children?: TreeNode[];
  tags?: string[];
  mtime?: number;
  is_image?: boolean;
}

export interface NoteSummary {
  path: string;
  title: string;
  folder: string;
  tags: string[];
  mtime: number;
}

export interface BacklinkItem {
  source: string;
  title: string;
  snippet: string;
}

export interface OutgoingLinkItem {
  target: string;
  path: string | null;
  exists: boolean;
}

export interface UnlinkedMention {
  source: string;
  title: string;
  snippet: string;
}

export interface TaskItem {
  path: string;
  title: string;
  line: number;
  text: string;
  checked: boolean;
}

export interface NoteDetail {
  path: string;
  title: string;
  folder: string;
  content: string;
  frontmatter: Record<string, unknown>;
  tags: string[];
  backlinks: BacklinkItem[];
  outgoing: OutgoingLinkItem[];
  unlinked_mentions?: UnlinkedMention[];
  mtime: number;
  size: number;
}

export interface TagItem {
  tag: string;
  count: number;
  notes: string[];
}

export interface SearchResult {
  path: string;
  title: string;
  folder: string;
  tags: string[];
  snippet: string;
  score: number;
}

export interface GraphNode {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  degree: number;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface HealthInfo {
  status: string;
  vault_dir?: string;
  note_count?: number;
  last_indexed?: number;
}

export type AuthRole = 'admin' | 'member';

export interface AuthUser {
  username: string;
  role: AuthRole;
  vault_dir?: string;
  created_at: number | null;
}

export interface AuthStatus {
  enabled: boolean;
  authenticated: boolean;
  username: string | null;
  role?: AuthRole | null;
  needs_setup?: boolean;
  has_account?: boolean;
  allow_registration?: boolean;
  read_only?: boolean;
}

export interface TemplateItem {
  path: string;
  title: string;
}

export type VaultAccessLevel = 'none' | 'read' | 'write';

export interface VaultAccessRule {
  default: VaultAccessLevel;
  users: Record<string, VaultAccessLevel>;
}

export interface VaultPermissionsResponse {
  multi_vault: boolean;
  vaults: string[];
  users: Array<{ username: string; role: AuthRole }>;
  rules: Record<string, VaultAccessRule>;
}

export interface VaultItem {
  name: string;
  nickname?: string;
  active: boolean;
  note_count: number;
  access?: VaultAccessLevel;
}

export interface VaultsResponse {
  multi_vault: boolean;
  active: string;
  active_access?: VaultAccessLevel;
  vaults: VaultItem[];
  hidden_vaults?: string[];
}

export interface TrashItem {
  name: string;
  display_path: string;
  type: 'file' | 'folder';
  size: number;
  deleted_at: number;
}

export interface ImportZipResult {
  vault: string;
  created_vault: boolean;
  imported: number;
  overwritten: number;
  skipped: number;
  rejected: number;
  stripped_root: string | null;
  warnings: string[];
}

export type ViewMode = 'edit' | 'split' | 'preview';
export type SidebarTab = 'explorer' | 'search' | 'tags' | 'tasks';
