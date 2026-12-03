import { activeManualReset, manualResetBudget, manualResetMarker, type ManualReset, type ResetWindow } from '../../shared/manual-reset.js';
import { expiryUrgency, quotaElapsedPercent, resetExpiryMarkers, weeklyBudget } from '../../shared/quota.js';
import type { ResetCreditEntry } from '../../shared/types.js';
import type { ModuleDensity } from '../../shared/modules.js';
import { useNow } from '../hooks/useNow.js';
import { makeRelativeFormatter, useLocale } from '../i18n.js';
import { Section } from './Section.js';

export function QuotaSection({ quota, density, manualReset, allowBudget = true, credits = [], showUnavailable = false, planningLabel, budgetNote }: {
  quota: ResetWindow; density: ModuleDensity; manualReset?: ManualReset; allowBudget?: boolean; credits?: ResetCreditEntry[]; showUnavailable?: boolean;
  planningLabel?: string; budgetNote?: string;
}) {
  const { t, locale } = useLocale();
  const now = useNow();
  const number = (n: number) => n.toLocaleString(locale === 'de' ? 'de-AT' : 'en-GB', { maximumFractionDigits: 1 });
  const date = (at: number) => new Date(at).toLocaleString(locale === 'de' ? 'de-AT' : 'en-GB', {
    weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const relative = makeRelativeFormatter(locale);
  const when = (at: number | null) => at == null ? '—' : `${date(at)} · ${relative(at - now)}`;
  const pending = activeManualReset(manualReset, quota.id, now);
  const planLabel = planningLabel ?? t('manual.title');
  const manual = pending && manualReset.enabled ? manualReset : undefined;
  const left = quota.used_percent == null ? null : 100 - quota.used_percent;
  const manualBudget = manual ? manualResetBudget(left, manual, now) : null;
  const budget = !allowBudget ? null : manual ? manualBudget : weeklyBudget(left, quota.reset_at, quota.window_seconds, now);
  const timeMarker = manual ? manualBudget?.elapsedPct : budget?.elapsedPct ?? quotaElapsedPercent(quota.reset_at, quota.window_seconds, now);
  const timeLabel = timeMarker === undefined ? undefined
    : t(budget || manualBudget ? 'budget.marker' : 'quota.elapsed', { pct: number(timeMarker) });
  const marker = manualResetMarker(manualReset, quota, now);
  const markerLabel = pending ? `${planLabel}: ${when(manualReset.reset_at)}` : '';
  const expiryMarkers = resetExpiryMarkers(credits, quota.reset_at, quota.window_seconds, now).flatMap(({ credit, expiresAt, pct }) => {
    if (manual) {
      if (expiresAt <= manual.start_at || expiresAt > manual.reset_at) return [];
      pct = manual.start_used_percent + (100 - manual.start_used_percent) * (expiresAt - manual.start_at) / (manual.reset_at - manual.start_at);
    }
    return [{ id: credit.id, pct, urgency: expiryUrgency(expiresAt, now),
      label: t('credits.expiryMarker', { name: credit.title || credit.id.slice(0, 12), when: when(expiresAt) }) }];
  });
  const full = density === 'full';
  const usage = left == null ? '—' : t('quota.usage', { used: number(100 - left), left: number(left) });
  const hint = full || left == null ? usage : t('layout.quotaLeft', { n: number(left) });
  const resetLabel = manual ? planLabel : t('meta.reset');
  const resetTime = when(manual?.reset_at ?? quota.reset_at);
  return <Section className={`quota-${density}`} title={quota.label} hint={hint} progressLabel={usage} pct={quota.used_percent}
    warn={left != null && left < 30} err={left != null && left < 10}
    currentDay={budget?.day} timeMarker={timeMarker}
    segmentEnds={budget && 'segmentEnds' in budget ? budget.segmentEnds as number[] : undefined}
    markerLabel={timeLabel}
    manualMarker={marker == null ? undefined : { pct: marker, label: markerLabel }}
    expiryMarkers={expiryMarkers}
    meta={full ? [{ label: resetLabel, value: resetTime, muted: true },
      { label: budget ? t(manual ? 'manual.day' : 'budget.day', { day: budget.day }) : t('meta.left'),
        value: budget ? t('budget.target', { pct: number(budget.targetPct) }) : left == null ? '—' : `${number(left)} %` }] : undefined}>
    {density === 'medium' && <div className="quota-summary">
      <div className="quota-summary-reset"><span>{resetLabel}</span><span>{resetTime}</span></div>
      {budget && <div className={budget.over > 0 ? 'budget-over' : undefined}>
        {t(budget.over > 0 ? 'budget.over' : 'budget.remaining', { n: number(budget.over || budget.available) })}
      </div>}
    </div>}
    {full && <>
      {budget ? <div className={`budget-info${budget.over > 0 ? ' warn' : ''}`} title={manual ? budgetNote ?? t('manual.budgetNote') : t('budget.note')}>
        <div>{t('budget.available', { when: date(budget.dayEnd), n: number(budget.available) })}</div>
        {budget.over > 0 && <div className="budget-over">{t('budget.over', { n: number(budget.over) })}</div>}
        <div className="budget-legend"><span className="legend-tick" />{timeLabel}</div>
        {!!expiryMarkers.length && <div className="budget-legend"><span className="legend-expiry" />{t('credits.expiryLegend')}</div>}
      </div> : showUnavailable ? <div className="budget-unavailable">{t('budget.unavailable')}</div> : null}
      {marker != null && <div className="budget-legend"><span className="legend-manual" />{markerLabel}</div>}
    </>}
  </Section>;
}
