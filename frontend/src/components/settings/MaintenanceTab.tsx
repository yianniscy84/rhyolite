import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type {
  ConsistencyReport,
  IntegrityReport,
  SpaceCategoryItem,
  SpaceUsageReport,
  VaultMaintenanceInfo,
} from '../../types';
import { Button } from '../ui/button';

interface MaintenanceTabProps {
  noteCount: number;
  authUser: string | null;
  reindexing: boolean;
  readOnly: boolean;
  onReindex: () => void;
  onOpenBackup: () => void;
  onOpenNote?: (path: string) => void;
}

const CATEGORY_COLORS: Record<SpaceCategoryItem['id'], string> = {
  notes: 'var(--accent)',
  attachments: '#3b82f6',
  trash: 'var(--danger)',
  metadata: '#a855f7',
  other: 'var(--text-muted)',
};

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 2)} ${units[idx]}`;
}

function formatDate(timestamp: number | null, locale?: string): string {
  if (!timestamp) return '-';
  return new Date(timestamp * 1000).toLocaleDateString(locale || undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/** Build the path for a missing note in the source note's folder. */
function missingNotePath(source: string, target: string): string | null {
  const raw = target.replace(/\\/g, '/').trim();
  const cleaned = raw.replace(/^\/+|\/+$/g, '').replace(/\.md$/i, '').trim();
  if (!cleaned) return null;
  if (cleaned.split('/').some((part) => !part || part === '.' || part === '..')) return null;
  const slash = source.lastIndexOf('/');
  const folder = slash === -1 ? '' : source.slice(0, slash);
  return `${folder ? `${folder}/` : ''}${cleaned}.md`;
}

export function MaintenanceTab({
  noteCount,
  authUser,
  reindexing,
  readOnly,
  onReindex,
  onOpenBackup,
  onOpenNote,
}: MaintenanceTabProps) {
  const { t, i18n } = useTranslation();
  const [info, setInfo] = useState<VaultMaintenanceInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);

  const [spaceReport, setSpaceReport] = useState<SpaceUsageReport | null>(null);
  const [analyzeBusy, setAnalyzeBusy] = useState(false);

  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupTrash, setCleanupTrash] = useState(true);
  const [cleanupEmptyFolders, setCleanupEmptyFolders] = useState(true);
  const [cleanupReindex, setCleanupReindex] = useState(true);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);

  const [consistency, setConsistency] = useState<ConsistencyReport | null>(null);
  const [consistencyBusy, setConsistencyBusy] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);

  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [integrityBusy, setIntegrityBusy] = useState(false);
  const [trashingPath, setTrashingPath] = useState<string | null>(null);
  const [confirmTrashAll, setConfirmTrashAll] = useState(false);
  const [trashAllBusy, setTrashAllBusy] = useState(false);
  const [trashAttNotice, setTrashAttNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [creatingLinkKey, setCreatingLinkKey] = useState<string | null>(null);
  const [brokenLinkNotice, setBrokenLinkNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);

  const loadInfo = () => {
    setInfoError(null);
    api
      .vaultMaintenanceInfo()
      .then((res) => setInfo(res))
      .catch(() => setInfoError(t('settings.maintenance.loadError')));
  };

  useEffect(() => {
    let active = true;
    api
      .vaultMaintenanceInfo()
      .then((res) => {
        if (active) setInfo(res);
      })
      .catch(() => {
        if (active) setInfoError(t('settings.maintenance.loadError'));
      });
    return () => {
      active = false;
    };
  }, [t]);

  const handleAnalyze = async () => {
    setAnalyzeBusy(true);
    setActionError(null);
    try {
      const res = await api.analyzeVaultSpace();
      setSpaceReport(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setAnalyzeBusy(false);
    }
  };

  const handleRunCleanup = async () => {
    setCleanupBusy(true);
    setCleanupNotice(null);
    setActionError(null);
    try {
      const res = await api.cleanupVault({
        empty_trash: cleanupTrash,
        remove_empty_folders: cleanupEmptyFolders,
        reindex: cleanupReindex,
      });
      setCleanupNotice(
        t('settings.maintenance.cleanupDone', {
          trash: res.trash_items_removed,
          freed: formatBytes(res.trash_bytes_freed),
          folders: res.empty_folders_removed.length,
        }),
      );
      setCleanupOpen(false);
      loadInfo();
      if (res.reindexed) onReindex();
      if (spaceReport) {
        const updated = await api.analyzeVaultSpace();
        setSpaceReport(updated);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleScanConsistency = async () => {
    setConsistencyBusy(true);
    setActionError(null);
    try {
      const res = await api.checkVaultConsistency();
      setConsistency(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setConsistencyBusy(false);
    }
  };

  const handleFixConsistency = async () => {
    setFixBusy(true);
    setActionError(null);
    try {
      const res = await api.fixVaultConsistency();
      setConsistency(res.report);
      loadInfo();
      onReindex();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setFixBusy(false);
    }
  };

  const handleCheckIntegrity = async () => {
    setIntegrityBusy(true);
    setActionError(null);
    try {
      const res = await api.checkVaultIntegrity();
      setIntegrity(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setIntegrityBusy(false);
    }
  };

  const handleCreateMissingNote = async (source: string, target: string) => {
    const key = `${source}::${target}`;
    const path = missingNotePath(source, target);
    if (!path) {
      setBrokenLinkNotice({
        text: t('settings.maintenance.invalidLinkTarget', { target }),
        isError: true,
      });
      return;
    }
    setCreatingLinkKey(key);
    setBrokenLinkNotice(null);
    setActionError(null);
    try {
      const title = path.split('/').pop()?.replace(/\.md$/i, '') ?? target;
      const created = await api.createNote(path, `# ${title}\n\n`);
      setConsistency((prev) =>
        prev
          ? {
              ...prev,
              broken_links_count: Math.max(0, prev.broken_links_count - 1),
              broken_links: prev.broken_links.filter(
                (item) => !(item.source === source && item.target === target),
              ),
            }
          : prev,
      );
      setBrokenLinkNotice({
        text: t('settings.maintenance.createdNote', { path: created.path }),
      });
      onReindex();
      if (onOpenNote) onOpenNote(created.path);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('settings.maintenance.actionError');
      const isCollision = msg.toLowerCase().includes('already exists');
      setBrokenLinkNotice({
        text: isCollision
          ? t('settings.maintenance.noteExists', { path })
          : t('settings.maintenance.createNoteFailed', { error: msg }),
        isError: true,
      });
    } finally {
      setCreatingLinkKey(null);
    }
  };

  const handleTrashAttachment = async (path: string) => {
    setTrashingPath(path);
    setActionError(null);
    setTrashAttNotice(null);
    const fileName = path.split('/').pop() ?? path;
    const removeFromList = () =>
      setConsistency((prev) =>
        prev
          ? {
              ...prev,
              orphaned_attachments_count: Math.max(0, prev.orphaned_attachments_count - 1),
              orphaned_attachments: prev.orphaned_attachments.filter((a) => a.path !== path),
            }
          : prev,
      );
    try {
      await api.trashMaintenanceAttachment(path);
      removeFromList();
      setTrashAttNotice({
        text: t('settings.maintenance.movedAttachmentToTrash', { name: fileName }),
      });
      loadInfo();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('settings.maintenance.actionError');
      if (msg.toLowerCase().includes('not found')) {
        removeFromList();
        setTrashAttNotice({
          text: t('settings.maintenance.attachmentAlreadyMoved', { name: fileName }),
        });
        loadInfo();
        return;
      }
      setTrashAttNotice({ text: msg, isError: true });
    } finally {
      setTrashingPath(null);
    }
  };

  const handleTrashAllAttachments = async () => {
    if (!consistency || consistency.orphaned_attachments.length === 0) return;
    setTrashAllBusy(true);
    setTrashAttNotice(null);
    setActionError(null);
    try {
      const paths = consistency.orphaned_attachments.map((a) => a.path);
      const res = await api.trashMaintenanceAttachments(paths);
      const remaining = Math.max(0, consistency.orphaned_attachments_count - res.trashed_count);
      const trashedSet = new Set(res.trashed);
      setConsistency((prev) =>
        prev
          ? {
              ...prev,
              orphaned_attachments_count: Math.max(0, prev.orphaned_attachments_count - res.trashed_count),
              orphaned_attachments: prev.orphaned_attachments.filter((a) => !trashedSet.has(a.path)),
            }
          : prev,
      );
      setConfirmTrashAll(false);
      setTrashAttNotice({
        text: t('settings.maintenance.movedAttachmentsToTrash', { count: res.trashed_count }),
      });
      loadInfo();
      if (remaining > 0) {
        const refreshed = await api.checkVaultConsistency();
        setConsistency(refreshed);
      }
    } catch (err) {
      setTrashAttNotice({
        text: err instanceof Error ? err.message : t('settings.maintenance.actionError'),
        isError: true,
      });
    } finally {
      setTrashAllBusy(false);
    }
  };

  const totalConsistencyIssues = consistency
    ? consistency.broken_links_count +
      consistency.missing_embeds_count +
      consistency.invalid_frontmatter_count +
      consistency.duplicate_stems_count +
      consistency.orphaned_notes_count +
      consistency.orphaned_attachments_count +
      consistency.empty_folders_count +
      consistency.index_drift_count
    : 0;

  const hasAutoFixableIssues = consistency
    ? consistency.empty_folders_count > 0 || consistency.index_drift_count > 0
    : false;

  const renderNoteLink = (path: string) => {
    if (!onOpenNote) {
      return <span className="truncate font-mono text-[11px]">{path}</span>;
    }
    return (
      <button
        type="button"
        onClick={() => onOpenNote(path)}
        className="truncate text-left font-mono text-[11px] underline-offset-2 hover:underline"
        style={{ color: 'var(--accent)' }}
      >
        {path}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* VAULT INFO */}
      <section className="space-y-2">
        <div
          className="text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('settings.maintenance.infoTitle')}
        </div>

        <div
          className="overflow-hidden rounded-lg border"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          {infoError ? (
            <div className="px-3.5 py-3 text-[11px]" style={{ color: 'var(--danger)' }}>
              {infoError}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.maintenance.location')}
                </span>
                <span
                  className="min-w-0 truncate font-mono text-[11px]"
                  style={{ color: 'var(--text-primary)' }}
                  title={info?.location}
                >
                  {info ? info.location : t('common.loading')}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.maintenance.content')}
                </span>
                <span style={{ color: 'var(--text-primary)' }}>
                  {info
                    ? t('settings.maintenance.contentSummary', {
                        notes: info.note_count,
                        attachments: info.attachment_count,
                      })
                    : t('common.loading')}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.maintenance.oldestFile')}
                </span>
                <span style={{ color: 'var(--text-primary)' }}>
                  {info ? formatDate(info.created_at, i18n.language) : t('common.loading')}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.maintenance.size')}
                </span>
                <span className="text-right" style={{ color: 'var(--text-primary)' }}>
                  {info ? (
                    <>
                      <span>{formatBytes(info.total_bytes)}</span>
                      {info.trash_bytes > 0 && (
                        <span className="ml-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          ({t('settings.maintenance.trashSizeHint', { size: formatBytes(info.trash_bytes) })})
                        </span>
                      )}
                    </>
                  ) : (
                    t('common.loading')
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.maintenance.backup')}
                </span>
                <button
                  type="button"
                  onClick={onOpenBackup}
                  className="text-xs font-medium underline-offset-2 hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {t('settings.maintenance.backupLink')}
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-between rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {t('settings.vault.vaultIndex')}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('settings.vault.notesIndexed', { count: noteCount })}
              {authUser ? ` · ${t('settings.vault.signedInAs', { username: authUser })}` : ''}
              {readOnly ? ` · ${t('settings.vault.readOnlyTag')}` : ''}
            </div>
          </div>
          <Button onClick={onReindex}>
            <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
            {t('settings.vault.reindex')}
          </Button>
        </div>
      </section>

      {actionError && (
        <div
          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px]"
          style={{
            borderColor: 'var(--danger)',
            background: 'color-mix(in srgb, var(--danger) 10%, transparent)',
            color: 'var(--danger)',
          }}
        >
          <AlertTriangle size={13} className="shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* SPACE & CLEANUP */}
      <div className="space-y-2.5">
        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.maintenance.analyzeTitle')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.maintenance.analyzeDesc')}
              </div>
            </div>
            <Button
              className="shrink-0"
              disabled={analyzeBusy}
              onClick={() => void handleAnalyze()}
            >
              {analyzeBusy && <RefreshCw size={12} className="animate-spin" />}
              {analyzeBusy
                ? t('settings.maintenance.analyzing')
                : t('settings.maintenance.analyzeButton')}
            </Button>
          </div>

          {spaceReport && (
            <div
              className="space-y-3 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="flex h-2.5 w-full overflow-hidden rounded-full"
                style={{ background: 'var(--bg-sidebar)' }}
              >
                {spaceReport.categories.map((cat) => {
                  const pct =
                    spaceReport.total_bytes > 0
                      ? (cat.bytes / spaceReport.total_bytes) * 100
                      : 0;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={cat.id}
                      title={`${t(`settings.maintenance.categories.${cat.id}`)}: ${formatBytes(cat.bytes)}`}
                      style={{
                        width: `${Math.max(pct, 1)}%`,
                        background: CATEGORY_COLORS[cat.id],
                      }}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                {spaceReport.categories.map((cat) => (
                  <div key={cat.id} className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: CATEGORY_COLORS[cat.id] }}
                    />
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {t(`settings.maintenance.categories.${cat.id}`)}:
                    </span>
                    <span style={{ color: 'var(--text-primary)' }}>
                      {formatBytes(cat.bytes)} ({cat.count})
                    </span>
                  </div>
                ))}
              </div>

              {spaceReport.largest_notes.length > 0 && (
                <div className="space-y-1">
                  <div
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.maintenance.largestNotes')}
                  </div>
                  <div
                    className="divide-y divide-[var(--border-subtle)] rounded-md border"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {spaceReport.largest_notes.slice(0, 5).map((item) => (
                      <div
                        key={item.path}
                        className="flex items-center justify-between gap-3 px-2.5 py-1.5"
                      >
                        {renderNoteLink(item.path)}
                        <span
                          className="shrink-0 font-mono text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {formatBytes(item.bytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {spaceReport.largest_attachments.length > 0 && (
                <div className="space-y-1">
                  <div
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.maintenance.largestAttachments')}
                  </div>
                  <div
                    className="divide-y divide-[var(--border-subtle)] rounded-md border"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {spaceReport.largest_attachments.slice(0, 5).map((item) => (
                      <div
                        key={item.path}
                        className="flex items-center justify-between gap-3 px-2.5 py-1.5"
                      >
                        <span
                          className="truncate font-mono text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {item.path}
                        </span>
                        <span
                          className="shrink-0 font-mono text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {formatBytes(item.bytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.maintenance.cleanupTitle')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.maintenance.cleanupDesc')}
              </div>
              {cleanupNotice && (
                <div className="mt-1 text-[11px]" style={{ color: 'var(--accent)' }}>
                  {cleanupNotice}
                </div>
              )}
            </div>
            <Button
              className="shrink-0"
              disabled={readOnly || cleanupBusy}
              onClick={() => {
                setCleanupNotice(null);
                setCleanupOpen((prev) => !prev);
              }}
            >
              {t('settings.maintenance.cleanupButton')}
            </Button>
          </div>

          {cleanupOpen && !readOnly && (
            <div
              className="space-y-2.5 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <label className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={cleanupTrash}
                  onChange={(e) => setCleanupTrash(e.target.checked)}
                />
                <span>
                  {t('settings.maintenance.optEmptyTrash', {
                    count: info?.trash_count ?? 0,
                    size: formatBytes(info?.trash_bytes ?? 0),
                  })}
                </span>
              </label>

              <label className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={cleanupEmptyFolders}
                  onChange={(e) => setCleanupEmptyFolders(e.target.checked)}
                />
                <span>{t('settings.maintenance.optRemoveEmptyFolders')}</span>
              </label>

              <label className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={cleanupReindex}
                  onChange={(e) => setCleanupReindex(e.target.checked)}
                />
                <span>{t('settings.maintenance.optReindex')}</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button size="sm" variant="ghost" onClick={() => setCleanupOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={
                    cleanupBusy ||
                    (!cleanupTrash && !cleanupEmptyFolders && !cleanupReindex)
                  }
                  onClick={() => void handleRunCleanup()}
                >
                  {cleanupBusy
                    ? t('settings.maintenance.cleaning')
                    : t('settings.maintenance.runCleanup')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MAINTENANCE */}
      <section className="space-y-2.5">
        <div
          className="text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('settings.maintenance.sectionTitle')}
        </div>

        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.maintenance.consistencyTitle')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.maintenance.consistencyDesc')}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {consistency && hasAutoFixableIssues && !readOnly && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={fixBusy}
                  onClick={() => void handleFixConsistency()}
                >
                  {fixBusy
                    ? t('settings.maintenance.fixing')
                    : t('settings.maintenance.fixButton')}
                </Button>
              )}
              <Button
                disabled={consistencyBusy}
                onClick={() => void handleScanConsistency()}
              >
                {consistencyBusy && <RefreshCw size={12} className="animate-spin" />}
                {consistencyBusy
                  ? t('settings.maintenance.scanning')
                  : t('settings.maintenance.scanButton')}
              </Button>
            </div>
          </div>

          {consistency && (
            <div
              className="space-y-2.5 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {brokenLinkNotice && (
                <div
                  role={brokenLinkNotice.isError ? 'alert' : 'status'}
                  className="truncate text-[11px]"
                  style={{
                    color: brokenLinkNotice.isError ? 'var(--danger)' : 'var(--accent)',
                  }}
                >
                  {brokenLinkNotice.text}
                </div>
              )}
              {totalConsistencyIssues === 0 ? (
                <div
                  className="flex items-center gap-2 text-[11px]"
                  style={{ color: 'var(--accent)' }}
                >
                  <CheckCircle2 size={13} />
                  <span>{t('settings.maintenance.consistencyClean')}</span>
                </div>
              ) : (
                <div className="space-y-2 text-[11px]">
                  {consistency.broken_links_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.brokenLinks')} ({consistency.broken_links_count})
                      </div>
                      <div
                        className="max-h-32 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {consistency.broken_links.map((item, i) => {
                          const key = `${item.source}::${item.target}`;
                          const creating = creatingLinkKey === key;
                          return (
                            <div
                              key={`${item.source}-${item.target}-${i}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1"
                            >
                              {renderNoteLink(item.source)}
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="font-mono" style={{ color: 'var(--warning)' }}>
                                  [[{item.target}]]
                                </span>
                                {!readOnly && (
                                  <button
                                    type="button"
                                    disabled={creating}
                                    aria-label={t('settings.maintenance.createNoteAria', {
                                      target: item.target,
                                    })}
                                    title={t('settings.maintenance.createNote')}
                                    onClick={() =>
                                      void handleCreateMissingNote(item.source, item.target)
                                    }
                                    className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                                    style={{
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    {creating ? (
                                      <RefreshCw size={10} className="animate-spin" />
                                    ) : (
                                      <Plus size={10} />
                                    )}
                                    {t('settings.maintenance.createNote')}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {consistency.missing_embeds_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.missingEmbeds')} ({consistency.missing_embeds_count})
                      </div>
                      <div
                        className="max-h-32 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {consistency.missing_embeds.map((item, i) => (
                          <div
                            key={`${item.source}-${item.target}-${i}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1"
                          >
                            {renderNoteLink(item.source)}
                            <span
                              className="shrink-0 font-mono"
                              style={{ color: 'var(--warning)' }}
                            >
                              ![[{item.target}]]
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {consistency.invalid_frontmatter_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.invalidFrontmatter')} ({consistency.invalid_frontmatter_count})
                      </div>
                      <div
                        className="max-h-32 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {consistency.invalid_frontmatter.map((item) => (
                          <div key={item.path} className="space-y-0.5 px-2.5 py-1.5">
                            {renderNoteLink(item.path)}
                            <div style={{ color: 'var(--danger)' }}>{item.error}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {consistency.duplicate_stems_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.duplicateStems')} ({consistency.duplicate_stems_count})
                      </div>
                      <div
                        className="max-h-32 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {consistency.duplicate_stems.map((item) => (
                          <div key={item.stem} className="space-y-0.5 px-2.5 py-1.5">
                            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                              {item.stem}
                            </span>
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                              {item.paths.map((p) => (
                                <span key={p}>{renderNoteLink(p)}</span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {consistency.orphaned_notes_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.orphanedNotes')} ({consistency.orphaned_notes_count})
                      </div>
                      <div
                        className="max-h-32 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {consistency.orphaned_notes.map((p) => (
                          <div key={p} className="px-2.5 py-1">
                            {renderNoteLink(p)}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(consistency.orphaned_attachments_count > 0 || trashAttNotice) && (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          {t('settings.maintenance.orphanedAttachments')} ({consistency.orphaned_attachments_count})
                        </div>
                        <div className="flex items-center gap-2">
                          {trashAttNotice && (
                            <div
                              role="status"
                              className="truncate text-[11px]"
                              style={{ color: trashAttNotice.isError ? 'var(--danger)' : 'var(--accent)' }}
                            >
                              {trashAttNotice.text}
                            </div>
                          )}
                          {!readOnly && consistency.orphaned_attachments_count > 1 && (
                            confirmTrashAll ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={trashAllBusy}
                                  onClick={() => setConfirmTrashAll(false)}
                                  className="rounded px-2 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  {t('common.cancel')}
                                </button>
                                <button
                                  type="button"
                                  disabled={trashAllBusy}
                                  onClick={() => void handleTrashAllAttachments()}
                                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-white disabled:opacity-50"
                                  style={{ background: 'var(--danger)' }}
                                >
                                  {trashAllBusy && <RefreshCw size={10} className="animate-spin" />}
                                  {t('settings.maintenance.confirm')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={trashAllBusy}
                                onClick={() => setConfirmTrashAll(true)}
                                className="rounded px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--danger)' }}
                              >
                                {t('settings.maintenance.moveAllToTrash')}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                      {consistency.orphaned_attachments_count > 0 && (
                      <div
                        className="max-h-32 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {consistency.orphaned_attachments.map((item) => (
                          <div
                            key={item.path}
                            className="flex items-center justify-between gap-3 px-2.5 py-1"
                          >
                            <span
                              className="truncate font-mono text-[11px]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {item.path}
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                              <span
                                className="font-mono text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatBytes(item.bytes)}
                              </span>
                              {!readOnly && (
                                <button
                                  type="button"
                                  aria-label={t('settings.maintenance.movePathToTrash', { path: item.path })}
                                  title={t('settings.maintenance.moveToTrash')}
                                  disabled={trashingPath === item.path}
                                  onClick={() => void handleTrashAttachment(item.path)}
                                  className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--danger)] disabled:opacity-40"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {trashingPath === item.path ? (
                                    <RefreshCw size={12} className="animate-spin" />
                                  ) : (
                                    <Trash2 size={12} />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                      )}
                    </div>
                  )}

                  {consistency.empty_folders_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.emptyFolders')} ({consistency.empty_folders_count})
                      </div>
                      <div
                        className="max-h-28 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border font-mono"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {consistency.empty_folders.map((folder) => (
                          <div key={folder} className="px-2.5 py-1">
                            {folder}/
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {consistency.index_drift_count > 0 && (
                    <div className="space-y-1">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.maintenance.indexDrift')} ({consistency.index_drift_count})
                      </div>
                      <div
                        className="max-h-28 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border font-mono"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--warning)',
                        }}
                      >
                        {consistency.index_drift.map((p) => (
                          <div key={p} className="px-2.5 py-1">
                            {p}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.maintenance.integrityTitle')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.maintenance.integrityDesc')}
              </div>
            </div>
            <Button
              className="shrink-0"
              disabled={integrityBusy}
              onClick={() => void handleCheckIntegrity()}
            >
              {integrityBusy && <RefreshCw size={12} className="animate-spin" />}
              {integrityBusy
                ? t('settings.maintenance.checking')
                : t('settings.maintenance.integrityButton')}
            </Button>
          </div>

          {integrity && (
            <div
              className="border-t pt-3 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {integrity.ok ? (
                <div className="flex items-center gap-2" style={{ color: 'var(--accent)' }}>
                  <CheckCircle2 size={13} />
                  <span>
                    {t('settings.maintenance.integrityPass', { count: integrity.checked_files })}
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2" style={{ color: 'var(--danger)' }}>
                    <AlertTriangle size={13} />
                    <span>
                      {t('settings.maintenance.integrityFail', { count: integrity.issues.length })}
                    </span>
                  </div>
                  <div
                    className="max-h-36 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {integrity.issues.map((issue, idx) => (
                      <div key={`${issue.kind}-${issue.path}-${idx}`} className="space-y-0.5 px-2.5 py-1.5">
                        <div className="font-mono" style={{ color: 'var(--text-primary)' }}>
                          {issue.path}
                        </div>
                        <div style={{ color: 'var(--danger)' }}>
                          {issue.kind}: {issue.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
