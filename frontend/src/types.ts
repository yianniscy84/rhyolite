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
  aliases?: string[];
  mtime: number;
}

export interface BacklinkItem {
  source: string;
  title: string;
  snippet: string;
  context?: string;
  line?: number;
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
  aliases?: string[];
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
  line?: number;
  match_query?: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

export interface GraphNode {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  degree: number;
  mtime?: number;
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
  external?: boolean;
  path?: string;
}

export interface FolderBrowseResponse {
  path: string;
  parent: string | null;
  looks_like_vault: boolean;
  entries: { name: string; path: string }[];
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

export interface VaultMaintenanceInfo {
  location: string;
  note_count: number;
  attachment_count: number;
  folder_count: number;
  trash_count: number;
  created_at: number | null;
  total_bytes: number;
  trash_bytes: number;
  last_indexed: number;
}

export interface SpaceCategoryItem {
  id: 'notes' | 'attachments' | 'trash' | 'metadata' | 'other';
  bytes: number;
  count: number;
}

export interface SpaceFileItem {
  path: string;
  bytes: number;
}

export interface SpaceUsageReport {
  total_bytes: number;
  categories: SpaceCategoryItem[];
  largest_notes: SpaceFileItem[];
  largest_attachments: SpaceFileItem[];
}

export interface CleanupRequest {
  empty_trash: boolean;
  remove_empty_folders: boolean;
  reindex: boolean;
}

export interface CleanupResult {
  trash_items_removed: number;
  trash_bytes_freed: number;
  empty_folders_removed: string[];
  reindexed: boolean;
  note_count: number;
}

export interface ConsistencyLinkIssue {
  source: string;
  target: string;
}

export interface ConsistencyFrontmatterIssue {
  path: string;
  error: string;
}

export interface ConsistencyDuplicateStem {
  stem: string;
  paths: string[];
}

export interface ConsistencyReport {
  broken_links_count: number;
  broken_links: ConsistencyLinkIssue[];
  missing_embeds_count: number;
  missing_embeds: ConsistencyLinkIssue[];
  invalid_frontmatter_count: number;
  invalid_frontmatter: ConsistencyFrontmatterIssue[];
  duplicate_stems_count: number;
  duplicate_stems: ConsistencyDuplicateStem[];
  orphaned_notes_count: number;
  orphaned_notes: string[];
  orphaned_attachments_count: number;
  orphaned_attachments: SpaceFileItem[];
  empty_folders_count: number;
  empty_folders: string[];
  index_drift_count: number;
  index_drift: string[];
}

export interface ConsistencyFixResult {
  empty_folders_removed: string[];
  reindexed: boolean;
  report: ConsistencyReport;
}

export interface IntegrityIssue {
  kind: string;
  path: string;
  detail: string;
}

export interface IntegrityReport {
  ok: boolean;
  checked_files: number;
  checked_at: number;
  issues: IntegrityIssue[];
}

export interface ConvertibleImageItem {
  path: string;
  name: string;
  ext: string;
  size: number;
  ref_count: number;
}

export interface ImageReplaceResult {
  original_path: string;
  new_path: string;
  original_size: number;
  new_size: number;
  updated_notes: number;
  trashed_name: string;
}

export type ViewMode = 'edit' | 'split' | 'preview';
export type SidebarTab = 'explorer' | 'search' | 'tags' | 'tasks';
