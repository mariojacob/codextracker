import { PROVIDERS, isBalance, type ProviderAmount, type ProviderSnapshot } from '../../shared/providers.js';
import { amountLabelKey, veniceCredits } from '../provider-amounts.js';
import { useLocale } from '../i18n.js';
import { ManualResetControl, type SaveManualReset } from './ManualResetControl.js';
import { QuotaSection } from './QuotaSection.js';
import { manualResetWindow, type ManualReset, type ResetWindow } from '../../shared/manual-reset.js';
import { FIVE_HOUR_SECONDS, WEEK_SECONDS } from '../../shared/quota.js';
import type { Settings } from '../../shared/types.js';
import { useId, useState, type ReactNode } from 'react';
import { DEFAULT_MODULE_COLORS, moduleOrder, type DashboardSettings, type ModuleDensity, type ModuleId } from '../../shared/modules.js';
import { CompactMetric } from './CompactMetric.js';
import { ModuleGrid } from './ModuleGrid.js';

interface Props {
  snapshots: ProviderSnapshot[];
  error: boolean;
  codex?: ((controls: ReactNode, density: ModuleDensity, detailsId: string) => ReactNode) | null;
  dashboard: DashboardSettings;
  colors: Settings['module_colors'];
  order: ModuleId[];
  onMove: (source: ModuleId, target: ModuleId) => Promise<void>;
  onGridMove: (source: ModuleId, target: number) => void;
  saving: boolean;
  manualResets: Settings['manual_resets'];
  onManualReset: (id: ModuleId, value: ManualReset | undefined) => Promise<void>;
}

const moduleName = (id: ModuleId) => id === 'codex' ? 'ChatGPT / Codex' : PROVIDERS.find((provider) => provider.id === id)!.name;
const category = (id: ModuleId) => id === 'codex' ? 'subscription' : PROVIDERS.find((provider) => provider.id === id)!.category;

export function ProviderCards({ snapshots, error, codex, dashboard, colors, order, onMove, onGridMove, saving, manualResets, onManualReset }: Props) {
  const { t } = useLocale();
  const detailsPrefix = useId();
  const [expansions, setExpansions] = useState<ReadonlySet<ModuleId>>(new Set());
  const [dragging, setDragging] = useState<ModuleId | null>(null);
  const [dropTarget, setDropTarget] = useState<ModuleId | null>(null);
  const byId = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
  const visible = moduleOrder(order).filter((id) => id === 'codex' ? !!codex : byId.has(id));
  const horizontal = dashboard.layout === 'horizontal';

  function clearDrag() { setDragging(null); setDropTarget(null); }
  function renderCard(id: ModuleId, moveControls: ReactNode) {
    const expanded = expansions.has(id);
    const showDetails = dashboard.density !== 'full';
    const detailsId = `${detailsPrefix}-${id}`;
    const controls = (showDetails || moveControls) && <div className="module-order-controls">
      {showDetails && <button type="button" className="btn-tiny module-details-toggle"
        aria-expanded={expanded} aria-controls={detailsId}
        aria-label={t(expanded ? 'layout.hideDetailsFor' : 'layout.detailsFor', { name: moduleName(id) })}
        onClick={() => setExpansions((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })}>
        {t(expanded ? 'layout.hideDetails' : 'layout.details')}
      </button>}
      {moveControls}
    </div>;
    const density = expanded ? 'full' : dashboard.density;
    return id === 'codex' ? codex?.(controls, density, detailsId)
      : <ProviderCard snapshot={byId.get(id)!} borderColor={colors?.[id] ?? DEFAULT_MODULE_COLORS[id]}
        controls={controls} density={density} detailsId={detailsId}
        manualReset={manualResets?.[id]} onManualReset={(value) => onManualReset(id, value)} saving={saving} />;
  }
  return <>
    {error && <div className="error-banner">{t('providers.loadError')}</div>}
    {dashboard.layout === 'grid' ? (
      <ModuleGrid columns={dashboard.grid_columns} slots={dashboard.grid_slots} visible={visible}
        saving={saving} getName={moduleName} renderCard={renderCard} onMove={onGridMove} />
    ) : <div className={`module-list${horizontal ? ' module-list-horizontal' : ''}`}>
      {visible.map((id, index) => {
        const name = moduleName(id);
        const previousLabel = t(horizontal ? 'modules.left' : 'modules.up', { name });
        const nextLabel = t(horizontal ? 'modules.right' : 'modules.down', { name });
        const controls = visible.length > 1 && <>
          <span className="module-drag-handle" draggable={!saving} title={t('modules.drag', { name })} aria-hidden="true">⠿</span>
          <button type="button" className="icon-btn" disabled={saving || index === 0}
            title={previousLabel} aria-label={previousLabel}
            onClick={() => void onMove(id, visible[index - 1])}>{horizontal ? '←' : '↑'}</button>
          <button type="button" className="icon-btn" disabled={saving || index === visible.length - 1}
            title={nextLabel} aria-label={nextLabel}
            onClick={() => void onMove(id, visible[index + 1])}>{horizontal ? '→' : '↓'}</button>
        </>;
        const dropPosition = dragging && visible.indexOf(dragging) < index ? 'after' : 'before';
        return <div className={`module-slot${dragging === id ? ' module-dragging' : ''}${dropTarget === id ? ` module-drop-${dropPosition}` : ''}`} key={id}
          aria-busy={saving}
          onDragStart={(event) => {
            if (saving || visible.length < 2 || !(event.target instanceof HTMLElement) || !event.target.matches('h3, .module-drag-handle')) {
              event.preventDefault();
              return;
            }
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', id);
            setDragging(id);
          }}
          onDragEnd={clearDrag}
          onDragOver={(event) => {
            if (!saving && dragging && dragging !== id && visible.includes(dragging)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDropTarget(id);
            }
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null);
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (!saving && dragging && visible.includes(dragging)) void onMove(dragging, id);
            clearDrag();
          }}>
          {!horizontal && (index === 0 || category(visible[index - 1]) !== category(id)) &&
            <h2 className="provider-group-title">{t(`providers.category.${category(id)}`)}</h2>}
          {renderCard(id, controls)}
        </div>;
    })}</div>}
  </>;
}

function compactWindows(windows: ResetWindow[]): ResetWindow[] {
  const measured = windows.filter(({ used_percent }) => used_percent != null && Number.isFinite(used_percent));
  const main = measured.find((window) => window.window_seconds === WEEK_SECONDS) ?? manualResetWindow(measured);
  if (!main) return [];
  const session = main.window_seconds === FIVE_HOUR_SECONDS ? undefined
    : measured.find((window) => window.window_seconds === FIVE_HOUR_SECONDS);
  return session ? [main, session] : [main];
}

function ProviderCard({ snapshot, borderColor, controls, density, detailsId, manualReset, onManualReset, saving }: {
  snapshot: ProviderSnapshot; borderColor: string; controls: ReactNode; density: ModuleDensity; detailsId: string; manualReset?: ManualReset; onManualReset: SaveManualReset; saving: boolean;
}) {
  const { t, locale } = useLocale();
  const definition = PROVIDERS.find((provider) => provider.id === snapshot.id)!;
  const language = locale === 'de' ? 'de-AT' : 'en-GB';
  const date = (value: number) => new Date(value).toLocaleString(language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const label = (value: string) => value.split(' · ').map((part) => {
    const key = `providers.window.${part}`;
    return t(key) === key ? part : t(key);
  }).join(' · ');
  const amountLabel = (row: ProviderAmount) => t(`providers.amount.${amountLabelKey(snapshot.id, row)}`);
  function amountValue(row: ProviderAmount) {
    if (/^[A-Z]{3}$/.test(row.currency)) {
      const venice = snapshot.id === 'venice' && row.currency === 'USD';
      const maximumFractionDigits = venice ? 6 : snapshot.id === 'openrouter' ? 4 : undefined;
      const value = row.value.toLocaleString(language, { style: 'currency', currency: row.currency, maximumFractionDigits });
      return venice ? `${veniceCredits(row.value, language)} (${value})` : value;
    }
    return `${row.value.toLocaleString(language, { maximumFractionDigits: row.currency === 'DIEM' ? 4 : 2 })} ${row.currency === 'points' ? t('providers.points') : row.currency}`;
  }
  const windows = snapshot.windows.map((quota) => ({ ...quota, label: label(quota.label) }));
  const full = density === 'full';
  const shownWindows = density === 'compact' ? compactWindows(windows) : windows;
  const mainAmount = snapshot.amounts.find(isBalance) ?? snapshot.amounts[0];
  const summaryAmounts = density === 'medium' ? snapshot.amounts
    : density === 'compact' && !shownWindows.length && mainAmount ? [mainAmount] : [];
  return <section className={`provider-card provider-${snapshot.id}${snapshot.state === 'error' ? ' provider-stale' : ''}`}
    style={{ borderColor }}>
    <div className="provider-card-head"><h3 draggable={!saving}>{definition.name}</h3>{full && snapshot.plan && <span className="header-plan">{snapshot.plan}</span>}{controls}</div>
    {snapshot.state === 'loading' && <p className="provider-note" role="status">{t('providers.loading')}</p>}
    {snapshot.error && <p className="provider-error" role="status">{t(`providers.error.${snapshot.error}`)}</p>}
    {snapshot.error && snapshot.fetched_at && <p className="provider-note">{t('providers.stale')}</p>}
    {snapshot.warnings?.map((warning) => <p className="provider-error" key={warning}>{t(`providers.warning.${warning}`)}</p>)}
    <div id={detailsId}>
      {full && <ManualResetControl windows={windows}
        value={manualReset} onSave={onManualReset} disabled={saving} />}
      {shownWindows.map((quota) => <QuotaSection key={quota.id} quota={quota} density={density}
        manualReset={manualReset} allowBudget={snapshot.state === 'ready' && !snapshot.warnings?.includes('monthly_exhausted')} />)}
      {summaryAmounts.map((row, index) => <CompactMetric key={`${row.kind}-${row.currency}-${index}`}
        label={amountLabel(row)} value={`${amountValue(row)}${row.partial ? ` · ${t('providers.partial')}` : ''}`} />)}
      {!full && !shownWindows.length && !summaryAmounts.length && snapshot.state === 'ready' &&
        <CompactMetric label={t('layout.noValue')} />}
      {full && <>
        {!!snapshot.amounts.length && <dl className="provider-amounts">{snapshot.amounts.map((row, index) => <div key={`${row.kind}-${row.currency}-${index}`}>
          <dt>{amountLabel(row)}{row.period && <small>{t(`providers.period.${row.period}`)}</small>}</dt>
          <dd>{amountValue(row)}{row.partial && <small className="provider-error">{t('providers.partial')}</small>}</dd>
        </div>)}</dl>}
        {snapshot.id === 'xai' && !!snapshot.amounts.length && <p className="provider-note">{t('providers.postedNote')}</p>}
        {snapshot.amounts.some(row => row.kind === 'grant_balance') && <p className="provider-note">{t('providers.grantNote')}</p>}
        <div className="provider-card-footer"><span>{snapshot.fetched_at ? `${t('app.footer.updated')} ${date(Date.parse(snapshot.fetched_at))}` : ''}</span>
          <button className="btn-tiny" onClick={() => void window.codexAPI.openProviderDashboard(snapshot.id)}>{t('providers.dashboard')}</button></div>
      </>}
    </div>
  </section>;
}
