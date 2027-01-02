import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { VaultMaintenanceInfo } from '../../types';
import { CleanupSection, type TrashPreviewItem } from './CleanupSection';
import { ConsistencySection } from './ConsistencySection';
import { IntegritySection } from './IntegritySection';
import { SettingsNotice } from './SettingsNotice';
import { SpaceUsageSection } from './SpaceUsageSection';
import { WebpConverterSection } from './WebpConverterSection';

interface MaintenanceTabProps {
  readOnly: boolean;
  onReindex: () => void;
  onOpenNote?: (path: string) => void;
  section?: 'all' | 'space' | 'cleanup' | 'consistency' | 'integrity' | 'images';
}

export function MaintenanceTab({
  readOnly,
  onReindex,
  onOpenNote,
  section = 'all',
}: MaintenanceTabProps) {
  const showSpace = section === 'all' || section === 'space';
  const showCleanup = section === 'all' || section === 'cleanup';
  const showConsistency = section === 'all' || section === 'consistency';
  const showIntegrity = section === 'all' || section === 'integrity';
  const showImages = section === 'all' || section === 'images';

  const [info, setInfo] = useState<VaultMaintenanceInfo | null>(null);
  const [trashCountLive, setTrashCountLive] = useState<number | null>(null);
  const [trashBytesLive, setTrashBytesLive] = useState<number | null>(null);
  const [trashPreviewItems, setTrashPreviewItems] = useState<TrashPreviewItem[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadInfo = () => {
    api
      .listTrash()
      .then((res) => {
        setTrashCountLive(res.items.length);
        setTrashBytesLive(res.items.reduce((sum, it) => sum + (it.size || 0), 0));
        setTrashPreviewItems(res.items);
      })
      .catch(() => {
        // fallback to info response
      });
    api
      .vaultMaintenanceInfo()
      .then((res) => setInfo(res))
      .catch(() => {
        // optional metadata used for cleanup trash count
      });
  };

  useEffect(() => {
    let active = true;
    api
      .listTrash()
      .then((res) => {
        if (!active) return;
        setTrashCountLive(res.items.length);
        setTrashBytesLive(res.items.reduce((sum, it) => sum + (it.size || 0), 0));
        setTrashPreviewItems(res.items);
      })
      .catch(() => {
        // fallback to info response
      });
    api
      .vaultMaintenanceInfo()
      .then((res) => {
        if (active) setInfo(res);
      })
      .catch(() => {
        // optional metadata used for cleanup trash count
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      {actionError && <SettingsNotice variant="error">{actionError}</SettingsNotice>}

      {showSpace && (
        <SpaceUsageSection onOpenNote={onOpenNote} onError={setActionError} />
      )}

      {showCleanup && (
        <CleanupSection
          readOnly={readOnly}
          info={info}
          trashCountLive={trashCountLive}
          trashBytesLive={trashBytesLive}
          trashPreviewItems={trashPreviewItems}
          onTrashCleared={() => {
            setTrashCountLive(0);
            setTrashBytesLive(0);
            setTrashPreviewItems([]);
          }}
          onReindex={onReindex}
          onRefreshInfo={loadInfo}
          onError={setActionError}
        />
      )}

      {showConsistency && (
        <ConsistencySection
          readOnly={readOnly}
          onReindex={onReindex}
          onRefreshInfo={loadInfo}
          onOpenNote={onOpenNote}
          onError={setActionError}
        />
      )}

      {showIntegrity && <IntegritySection onError={setActionError} />}

      {showImages && (
        <WebpConverterSection readOnly={readOnly} onConverted={loadInfo} />
      )}
    </div>
  );
}
