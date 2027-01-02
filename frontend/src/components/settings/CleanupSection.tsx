import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderMinus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type { VaultMaintenanceInfo } from '../../types';
import { formatBytes } from '../../utils/format';
import { Button } from '../ui/button';
import { SettingsNotice } from './SettingsNotice';
import { SettingsSection } from './SettingsSection';

export interface TrashPreviewItem {
  name: string;
  display_path: string;
  size: number;
}

interface CleanupSectionProps {
  readOnly: boolean;
  info: VaultMaintenanceInfo | null;
  trashCountLive: number | null;
  trashBytesLive: number | null;
  trashPreviewItems: TrashPreviewItem[];
  onTrashCleared: () => void;
  onReindex: () => void;
  onRefreshInfo: () => void;
  onError: (msg: string | null) => void;
}

export function CleanupSection({
  readOnly,
  info,
  trashCountLive,
  trashBytesLive,
  trashPreviewItems,
  onTrashCleared,
  onReindex,
  onRefreshInfo,
  onError,
}: CleanupSectionProps) {
  const { t } = useTranslation();
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);
  const [emptyFolderPreview, setEmptyFolderPreview] = useState<string[] | null>(null);
  const [emptyFolderLoading, setEmptyFolderLoading] = useState(false);
  const [confirmTrashEmpty, setConfirmTrashEmpty] = useState(false);

  const trashCount = trashCountLive ?? info?.trash_count ?? 0;
  const trashBytes = trashBytesLive ?? info?.trash_bytes ?? 0;

  return (
    <>
      {cleanupNotice && <SettingsNotice variant="success">{cleanupNotice}</SettingsNotice>}

      <SettingsSection
        title={t('settings.maintenance.optRemoveEmptyFolders')}
        Icon={FolderMinus}
        action={
          <Button
            size="sm"
            variant="secondary"
            disabled={readOnly || emptyFolderLoading || cleanupBusy}
            onClick={() => {
              setCleanupNotice(null);
              setEmptyFolderLoading(true);
              api
                .listEmptyFolders()
                .then((res) => setEmptyFolderPreview(res.empty_folders))
                .catch((err) =>
                  onError(
                    err instanceof Error ? err.message : t('settings.maintenance.actionError'),
                  ),
                )
                .finally(() => setEmptyFolderLoading(false));
            }}
          >
            {emptyFolderLoading && <RefreshCw size={11} className="animate-spin" />}
            {t('tagRename.preview')}
          </Button>
        }
      >
        {emptyFolderPreview !== null && (
          <div
            className="space-y-2 rounded-md border p-2 text-[11px]"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
            {emptyFolderPreview.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>{t('cleanup.noEmptyFolders')}</p>
            ) : (
              <>
                <div className="max-h-28 space-y-0.5 overflow-y-auto font-mono">
                  {emptyFolderPreview.map((folder) => (
                    <div
                      key={folder}
                      className="truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {folder}/
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEmptyFolderPreview(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={cleanupBusy}
                    onClick={async () => {
                      setCleanupBusy(true);
                      onError(null);
                      try {
                        const res = await api.cleanupVault({
                          empty_trash: false,
                          remove_empty_folders: true,
                          reindex: false,
                        });
                        setCleanupNotice(
                          t('settings.maintenance.cleanupDone', {
                            trash: 0,
                            freed: formatBytes(0),
                            folders: res.empty_folders_removed.length,
                          }),
                        );
                        setEmptyFolderPreview(null);
                        onReindex();
                        onRefreshInfo();
                      } catch (err) {
                        onError(
                          err instanceof Error
                            ? err.message
                            : t('settings.maintenance.actionError'),
                        );
                      } finally {
                        setCleanupBusy(false);
                      }
                    }}
                  >
                    {t('cleanup.removeFolders', { count: emptyFolderPreview.length })}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title={t('settings.maintenance.optEmptyTrash', {
          count: trashCount,
          size: formatBytes(trashBytes),
        })}
        Icon={Trash2}
        action={
          !confirmTrashEmpty ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={readOnly || cleanupBusy || trashCount === 0}
              onClick={() => {
                setCleanupNotice(null);
                setConfirmTrashEmpty(true);
              }}
            >
              {t('tagRename.preview')}
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmTrashEmpty(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={cleanupBusy}
                onClick={async () => {
                  setCleanupBusy(true);
                  onError(null);
                  try {
                    const res = await api.cleanupVault({
                      empty_trash: true,
                      remove_empty_folders: false,
                      reindex: false,
                    });
                    setCleanupNotice(
                      t('settings.maintenance.cleanupDone', {
                        trash: res.trash_items_removed,
                        freed: formatBytes(res.trash_bytes_freed),
                        folders: 0,
                      }),
                    );
                    setConfirmTrashEmpty(false);
                    onTrashCleared();
                    onRefreshInfo();
                  } catch (err) {
                    onError(
                      err instanceof Error
                        ? err.message
                        : t('settings.maintenance.actionError'),
                    );
                  } finally {
                    setCleanupBusy(false);
                  }
                }}
              >
                {t('cleanup.emptyTrashCount', { count: trashCount })}
              </Button>
            </div>
          )
        }
      >
        {confirmTrashEmpty && trashPreviewItems.length > 0 && (
          <div
            className="max-h-36 space-y-0.5 overflow-y-auto rounded-md border p-2 text-[11px]"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
            {trashPreviewItems.slice(0, 50).map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-2">
                <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                  {item.display_path}
                </span>
                <span className="shrink-0 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {formatBytes(item.size)}
                </span>
              </div>
            ))}
            {trashPreviewItems.length > 50 && (
              <div className="pt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {t('cleanup.moreItems', { count: trashPreviewItems.length - 50 })}
              </div>
            )}
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title={t('settings.maintenance.optReindex')}
        Icon={RefreshCw}
        action={
          <Button
            size="sm"
            variant="secondary"
            disabled={readOnly || cleanupBusy}
            onClick={async () => {
              setCleanupBusy(true);
              onError(null);
              try {
                await api.cleanupVault({
                  empty_trash: false,
                  remove_empty_folders: false,
                  reindex: true,
                });
                onReindex();
                onRefreshInfo();
                setCleanupNotice(t('cleanup.reindexed'));
              } catch (err) {
                onError(
                  err instanceof Error ? err.message : t('settings.maintenance.actionError'),
                );
              } finally {
                setCleanupBusy(false);
              }
            }}
          >
            {cleanupBusy && <RefreshCw size={11} className="animate-spin" />}
            {t('settings.vault.reindex')}
          </Button>
        }
      />
    </>
  );
}
