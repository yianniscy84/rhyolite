import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Plus, RefreshCw, SearchCheck, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type { ConsistencyReport } from '../../types';
import { formatBytes } from '../../utils/format';
import { Button } from '../ui/button';
import { SettingsSection } from './SettingsSection';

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

interface ConsistencySectionProps {
  readOnly: boolean;
  onReindex: () => void;
  onRefreshInfo: () => void;
  onOpenNote?: (path: string) => void;
  onError: (msg: string | null) => void;
}

export function ConsistencySection({
  readOnly,
  onReindex,
  onRefreshInfo,
  onOpenNote,
  onError,
}: ConsistencySectionProps) {
  const { t } = useTranslation();
  const [consistency, setConsistency] = useState<ConsistencyReport | null>(null);
  const [consistencyBusy, setConsistencyBusy] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);
  const [trashingPath, setTrashingPath] = useState<string | null>(null);
  const [confirmTrashAll, setConfirmTrashAll] = useState(false);
  const [trashAllBusy, setTrashAllBusy] = useState(false);
  const [trashAttNotice, setTrashAttNotice] = useState<{ text: string; isError?: boolean } | null>(
    null,
  );
  const [creatingLinkKey, setCreatingLinkKey] = useState<string | null>(null);
  const [brokenLinkNotice, setBrokenLinkNotice] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  const handleScanConsistency = async () => {
    setConsistencyBusy(true);
    onError(null);
    try {
      const res = await api.checkVaultConsistency();
      setConsistency(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setConsistencyBusy(false);
    }
  };

  const handleFixConsistency = async () => {
    setFixBusy(true);
    onError(null);
    try {
      const res = await api.fixVaultConsistency();
      setConsistency(res.report);
      onRefreshInfo();
      onReindex();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setFixBusy(false);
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
    onError(null);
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
    onError(null);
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
      onRefreshInfo();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('settings.maintenance.actionError');
      if (msg.toLowerCase().includes('not found')) {
        removeFromList();
        setTrashAttNotice({
          text: t('settings.maintenance.attachmentAlreadyMoved', { name: fileName }),
        });
        onRefreshInfo();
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
    onError(null);
    try {
      const paths = consistency.orphaned_attachments.map((a) => a.path);
      const res = await api.trashMaintenanceAttachments(paths);
      const remaining = Math.max(0, consistency.orphaned_attachments_count - res.trashed_count);
      const trashedSet = new Set(res.trashed);
      setConsistency((prev) =>
        prev
          ? {
              ...prev,
              orphaned_attachments_count: Math.max(
                0,
                prev.orphaned_attachments_count - res.trashed_count,
              ),
              orphaned_attachments: prev.orphaned_attachments.filter((a) => !trashedSet.has(a.path)),
            }
          : prev,
      );
      setConfirmTrashAll(false);
      setTrashAttNotice({
        text: t('settings.maintenance.movedAttachmentsToTrash', { count: res.trashed_count }),
      });
      onRefreshInfo();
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
    <SettingsSection
      title={t('settings.maintenance.consistencyTitle')}
      description={t('settings.maintenance.consistencyDesc')}
      Icon={SearchCheck}
      action={
        <>
          {consistency && hasAutoFixableIssues && !readOnly && (
            <Button
              size="sm"
              variant="primary"
              disabled={fixBusy}
              onClick={() => void handleFixConsistency()}
            >
              {fixBusy ? t('settings.maintenance.fixing') : t('settings.maintenance.fixButton')}
            </Button>
          )}
          <Button disabled={consistencyBusy} onClick={() => void handleScanConsistency()}>
            {consistencyBusy && <RefreshCw size={12} className="animate-spin" />}
            {consistencyBusy
              ? t('settings.maintenance.scanning')
              : t('settings.maintenance.scanButton')}
          </Button>
        </>
      }
    >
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
                        <span className="shrink-0 font-mono" style={{ color: 'var(--warning)' }}>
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
                    {t('settings.maintenance.invalidFrontmatter')} (
                    {consistency.invalid_frontmatter_count})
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
                      {t('settings.maintenance.orphanedAttachments')} (
                      {consistency.orphaned_attachments_count})
                    </div>
                    <div className="flex items-center gap-2">
                      {trashAttNotice && (
                        <div
                          role="status"
                          className="truncate text-[11px]"
                          style={{
                            color: trashAttNotice.isError ? 'var(--danger)' : 'var(--accent)',
                          }}
                        >
                          {trashAttNotice.text}
                        </div>
                      )}
                      {!readOnly &&
                        consistency.orphaned_attachments_count > 1 &&
                        (confirmTrashAll ? (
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
                        ))}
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
                                aria-label={t('settings.maintenance.movePathToTrash', {
                                  path: item.path,
                                })}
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
    </SettingsSection>
  );
}
