import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, RotateCcw, Search, X } from 'lucide-react';
import { SliderRow, SwitchRow } from './GraphControls';
import type { GraphPrefs } from './graphPrefs';

interface GraphFilterDrawerProps {
  prefs: GraphPrefs;
  updatePrefs: (patch: Partial<GraphPrefs>) => void;
  resetPrefs: () => void;
  filtersOpen: boolean;
  setFiltersOpen: (fn: (v: boolean) => boolean) => void;
  groupsOpen: boolean;
  setGroupsOpen: (fn: (v: boolean) => boolean) => void;
  displayOpen: boolean;
  setDisplayOpen: (fn: (v: boolean) => boolean) => void;
  forcesOpen: boolean;
  setForcesOpen: (fn: (v: boolean) => boolean) => void;
  allTags: string[];
  selectedTag: string | null;
  setSelectedTag: (tag: string | null) => void;
  groups: Array<{ name: string; count: number }>;
  selectedGroup: string | null;
  setSelectedGroup: (group: string | null) => void;
  colorMap: Map<string, string>;
  startTimelapse: () => void;
}

export function GraphFilterDrawer({
  prefs,
  updatePrefs,
  resetPrefs,
  filtersOpen,
  setFiltersOpen,
  groupsOpen,
  setGroupsOpen,
  displayOpen,
  setDisplayOpen,
  forcesOpen,
  setForcesOpen,
  allTags,
  selectedTag,
  setSelectedTag,
  groups,
  selectedGroup,
  setSelectedGroup,
  colorMap,
  startTimelapse,
}: GraphFilterDrawerProps) {
  const { t } = useTranslation();

  return (
    <div
      className="max-h-[calc(100vh-12rem)] w-64 overflow-y-auto rounded-xl border shadow-xl"
      style={{
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-3 py-2 text-xs font-semibold"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <span>{t('graphView.filters')}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={resetPrefs}
            title={t('graphView.resetFilters')}
            aria-label={t('graphView.resetFilters')}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <RotateCcw size={12} />
          </button>
          <button
            type="button"
            onClick={() => updatePrefs({ drawerOpen: false })}
            aria-label={t('settings.close')}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Filters section */}
      <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {filtersOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {t('graphView.filters')}
        </button>
        {filtersOpen && (
          <div className="space-y-2">
            <div
              className="flex items-center gap-1.5 rounded-lg border px-2 py-1 focus-within:border-[var(--accent)]"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              <Search size={11} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={prefs.filterQuery}
                onChange={(e) => updatePrefs({ filterQuery: e.target.value })}
                placeholder={t('graphView.filterQueryPlaceholder')}
                aria-label={t('graphView.filterQueryPlaceholder')}
                className="w-full bg-transparent text-[11px] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              {prefs.filterQuery && (
                <button
                  type="button"
                  onClick={() => updatePrefs({ filterQuery: '' })}
                  aria-label={t('graphView.clearSearch')}
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
            <SwitchRow
              label={t('graphView.orphans')}
              checked={prefs.showOrphans}
              onChange={(v) => updatePrefs({ showOrphans: v })}
            />
            <SwitchRow
              label={t('graphView.hideDailyNotes')}
              checked={prefs.hideDailyNotes}
              onChange={(v) => updatePrefs({ hideDailyNotes: v })}
            />
            {allTags.length > 0 && (
              <div className="pt-1">
                <select
                  value={selectedTag ?? ''}
                  onChange={(e) => setSelectedTag(e.target.value || null)}
                  aria-label={t('graphView.tagFilter')}
                  className="w-full rounded-lg border px-2 py-1 text-[11px] outline-none"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">{t('graphView.allTags')}</option>
                  {allTags.map((tg) => (
                    <option key={tg} value={tg}>
                      #{tg}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Groups section */}
      {groups.length > 0 && (
        <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            onClick={() => setGroupsOpen((v) => !v)}
            className="flex w-full items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            {groupsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {t('graphView.groups')}
          </button>
          {groupsOpen && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {groups.map((g) => {
                const active = selectedGroup === g.name;
                const color = colorMap.get(g.name) ?? 'var(--accent)';
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => setSelectedGroup(active ? null : g.name)}
                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      background: active ? 'var(--accent-surface)' : undefined,
                      color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                    <span>{g.name}</span>
                    <span className="opacity-60">{g.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Display section */}
      <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={() => setDisplayOpen((v) => !v)}
          className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {displayOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {t('graphView.display')}
        </button>
        {displayOpen && (
          <div className="space-y-2.5">
            <SwitchRow
              label={t('graphView.arrows')}
              checked={prefs.arrows}
              onChange={(v) => updatePrefs({ arrows: v })}
            />
            <SliderRow
              label={t('graphView.textFade')}
              value={prefs.textFade}
              min={-2}
              max={2}
              step={0.1}
              onChange={(v) => updatePrefs({ textFade: v })}
            />
            <SliderRow
              label={t('graphView.nodeSize')}
              value={prefs.nodeSize}
              min={0.5}
              max={2}
              step={0.05}
              onChange={(v) => updatePrefs({ nodeSize: v })}
            />
            <SliderRow
              label={t('graphView.linkThickness')}
              value={prefs.linkThickness}
              min={0.5}
              max={3}
              step={0.1}
              onChange={(v) => updatePrefs({ linkThickness: v })}
            />
            <button
              type="button"
              onClick={startTimelapse}
              className="w-full rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {t('graphView.animate')}
            </button>
          </div>
        )}
      </div>

      {/* Forces section */}
      <div className="px-3 py-2">
        <button
          type="button"
          onClick={() => setForcesOpen((v) => !v)}
          className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {forcesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {t('graphView.forces')}
        </button>
        {forcesOpen && (
          <div className="space-y-2.5">
            <SliderRow
              label={t('graphView.centerForce')}
              value={prefs.centerForce}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => updatePrefs({ centerForce: v })}
            />
            <SliderRow
              label={t('graphView.repelForce')}
              value={prefs.repelForce}
              min={1}
              max={20}
              step={0.5}
              onChange={(v) => updatePrefs({ repelForce: v })}
            />
            <SliderRow
              label={t('graphView.linkForce')}
              value={prefs.linkForce}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => updatePrefs({ linkForce: v })}
            />
            <SliderRow
              label={t('graphView.linkDistance')}
              value={prefs.linkDistance}
              min={30}
              max={300}
              step={5}
              onChange={(v) => updatePrefs({ linkDistance: v })}
            />
          </div>
        )}
      </div>
    </div>
  );
}
