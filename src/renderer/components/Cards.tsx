import { Section } from './Section.js';
import { useLocale, makeRelativeFormatter } from '../i18n.js';
import { useNow } from '../hooks/useNow.js';
import { availableResetCredits, creditExpiry, expiryUrgency, FIVE_HOUR_SECONDS } from '../../shared/quota.js';
import { ManualResetControl, type SaveManualReset } from './ManualResetControl.js';
import { QuotaSection } from './QuotaSection.js';
import { CompactMetric } from './CompactMetric.js';
import { bankedResetPlan, type ManualReset, type ResetWindow } from '../../shared/manual-reset.js';
import type { CachedSnapshot, Language } from '../../shared/types.js';
import type { ModuleDensity } from '../../shared/modules.js';

function absolute(timestamp: number | null | undefined, locale: Language): string {
  if (timestamp == null || !Number.isFinite(timestamp)) return '—';
  return new Date(timestamp).toLocaleString(locale === 'de' ? 'de-AT' : 'en-GB', {
    weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

export function Cards({ snapshot, manualReset, bankedBudget = false, onManualReset, saving, density }: {
  snapshot: CachedSnapshot | null; manualReset?: ManualReset; bankedBudget?: boolean; onManualReset: SaveManualReset; saving: boolean; density: ModuleDensity;
}) {
  const { t, locale } = useLocale();
  const now = useNow();
  const number = (n: number) => n.toLocaleString(locale === 'de' ? 'de-AT' : 'en-GB', { maximumFractionDigits: 1 });
  const relative = makeRelativeFormatter(locale);
  const resetLabel = (timestamp: number | null | undefined) => timestamp == null ? '—' : `${absolute(timestamp, locale)} · ${relative(timestamp - now)}`;
  const windows: ResetWindow[] = [
    { id: 'weekly', label: t('section.weekly'), used_percent: snapshot?.weekly_pct_left == null ? null : 100 - snapshot.weekly_pct_left,
      reset_at: snapshot?.weekly_reset_at ?? null, window_seconds: snapshot?.weekly_window_seconds ?? null },
    ...(snapshot?.session_window_available ? [{ id: 'session', label: t(density === 'full' ? 'section.session' : 'providers.window.5h'),
      used_percent: snapshot.session_pct_left == null ? null : 100 - snapshot.session_pct_left,
      reset_at: snapshot.session_reset_at, window_seconds: FIVE_HOUR_SECONDS }] : []),
  ];
  const full = density === 'full';
  const shownWindows = density === 'compact'
    ? windows.filter(({ used_percent }) => used_percent != null && Number.isFinite(used_percent))
    : [...windows].reverse();
  const credits = availableResetCredits(snapshot?.reset_credit_details ?? [], now);
  const nextExpiry = credits.map(creditExpiry).find((expiry) => expiry != null) ?? null;
  const bankedPlan = bankedBudget ? bankedResetPlan(windows[0], credits, now) : undefined;
  const creditCount = snapshot ? t('hint.available', { n: credits.length }) : '—';
  const balance = snapshot?.credits_balance == null ? undefined : t('hint.creditBalance', { n: number(snapshot.credits_balance) });
  return <>
    {!snapshot && <p className="provider-note" role="status">{t('providers.loading')}</p>}
    {snapshot?.error && <div className="error-banner" role="status">{snapshot.error}</div>}
    {full && <ManualResetControl windows={windows} value={manualReset} onSave={onManualReset} disabled={saving}
      bankedReset={{ selected: bankedBudget, resetAt: nextExpiry }} />}
    {shownWindows.map((quota) => <QuotaSection key={quota.id} quota={quota} density={density} manualReset={bankedBudget ? bankedPlan : manualReset}
      planningLabel={bankedBudget ? t('banked.deadline') : undefined} budgetNote={bankedBudget ? t('banked.budgetNote') : undefined}
      credits={quota.id === 'weekly' ? credits : []} showUnavailable={quota.id === 'weekly'} />)}
    {density === 'compact' && snapshot && !snapshot.error && !shownWindows.length &&
      <CompactMetric label={t('layout.noValue')} />}
    {density === 'medium' && snapshot && <>
      <CompactMetric label={t('section.resetCredits')} value={creditCount} />
      {balance !== undefined && <CompactMetric label={t('section.credits')} value={balance} />}
    </>}

    {full && <>
      <Section title={t('section.resetCredits')} hint={creditCount}
        meta={[{ label: t('meta.nextExpiry'), value: <span className={`expiry-${expiryUrgency(nextExpiry, now)}`}>{nextExpiry == null ? (credits.length ? t('credits.unknownExpiry') : '—') : resetLabel(nextExpiry)}</span> },
          { label: t('meta.plan'), value: snapshot?.plan || '—', muted: true }]}>
        {!!credits.length && <div className="credits-list">{credits.map((credit) => {
          const expiry = creditExpiry(credit);
          const urgency = expiryUrgency(expiry, now);
          return <div className={`credit-row expiry-${urgency}`} key={credit.id}>
            <span className="credit-row-title">{credit.title || credit.id.slice(0, 12)}
              {(urgency === 'warn' || urgency === 'err') && <strong className="expiry-badge">{t(urgency === 'err' ? 'credits.urgent' : 'credits.soon')}</strong>}
            </span>
            <span className="credit-row-meta">{expiry == null ? t('credits.unknownExpiry') : resetLabel(expiry)}</span>
          </div>;
        })}</div>}
      </Section>

      <Section title={t('section.credits')}
        hint={balance ?? '—'}
        meta={[{ label: t('meta.balance'), value: snapshot?.credits_balance == null ? '—' : number(snapshot.credits_balance) },
          { label: t('meta.plan'), value: snapshot?.plan || '—', muted: true }]} noDivider />
    </>}
  </>;
}
