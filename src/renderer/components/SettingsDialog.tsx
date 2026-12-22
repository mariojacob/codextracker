import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CachedSnapshot, Language, NotificationRule, Settings } from '../../shared/types.js';
import type { ProviderControls } from '../hooks/useProviders.js';
import { useLocale } from '../i18n.js';
import { LayoutOptions } from './LayoutOptions.js';
import { ProviderSettings } from './ProviderSettings.js';
import { NumberSetting, SettingsIcon, Switch, type SaveSettings } from './SettingsControls.js';

interface Props {
  providers: ProviderControls;
  open: boolean;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onCodexRefresh: () => Promise<void>;
  codexAuthenticated: boolean;
  codexSnapshot: CachedSnapshot | null;
  onQuit: () => void;
  settings: Settings;
  saving: boolean;
  onSave: (next: Settings) => Promise<void>;
}

const pages = ['providers', 'display', 'notifications', 'general'] as const;
type Page = typeof pages[number];
type Preferences = { settings: Settings; save: SaveSettings };

export function SettingsDialog(props: Props) {
  const { open, onClose, settings, saving, onSave, providers } = props;
  const { t } = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<Page>('providers');
  const [saveError, setSaveError] = useState(false);
  const [working, setWorking] = useState(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (open) dialog?.showModal();
    else {
      dialog?.close();
      setPage('providers');
      setSaveError(false);
    }
  }, [open]);

  const reload = providers.reloadConnections;
  useEffect(() => { if (open) void reload(); }, [open, reload]);

  // Handle Back before Chromium treats another Escape as a non-cancelable dialog close.
  useEffect(() => {
    if (!open) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const back = dialogRef.current?.querySelector<HTMLButtonElement>('.provider-back');
      if (back?.offsetWidth) {
        event.preventDefault();
        back.click();
      } else if (working || saving) event.preventDefault();
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [open, working, saving]);

  async function save(next: Settings) {
    setSaveError(false);
    try { await onSave(next); return true; }
    catch { setSaveError(true); return false; }
  }

  return <dialog ref={dialogRef} className="settings-dialog" aria-labelledby="settings-title"
    onCancel={event => {
      event.preventDefault();
      if (!working) onClose();
    }}
    onClick={event => { if (!working && event.target === event.currentTarget) onClose(); }}>
    {open && <>
      <header className="settings-header">
        <h2 id="settings-title">{t('settings.title')}</h2>
        {(saving || working) && <span role="status">{t(saving ? 'settings.saving' : 'providers.working')}</span>}
        <button className="settings-close" disabled={saving || working} onClick={onClose}
          title={t('settings.close')} aria-label={t('settings.close')}><SettingsIcon name="close" /></button>
      </header>
      <nav className="settings-nav" aria-label={t('settings.title')}>
        {pages.map(id => <button key={id} data-page={id} aria-current={page === id ? 'page' : undefined}
          onClick={() => {
            const back = dialogRef.current?.querySelector<HTMLButtonElement>('.provider-back');
            if (id === 'providers' && page === id && back?.offsetWidth) back.click();
            setPage(id);
          }}><SettingsIcon name={id} />{t('settings.page.' + id)}</button>)}
      </nav>
      {saveError && <p className="settings-error" role="alert">{t('providers.error.settings')}</p>}
      <div className="settings-content">
        <div className="settings-providers" hidden={page !== 'providers'}>
          <ProviderSettings settings={settings} save={save} controls={providers} saving={saving || working}
            onWorking={setWorking} codexAuthenticated={props.codexAuthenticated} codexSnapshot={props.codexSnapshot}
            onCodexRefresh={props.onCodexRefresh} onSignOut={props.onSignOut} />
        </div>
        {page !== 'providers' && <fieldset className="settings-page" key={page} disabled={saving || working}>
          {page === 'display' && <DisplaySettings settings={settings} save={save} />}
          {page === 'notifications' && <Notifications settings={settings} save={save} />}
          {page === 'general' && <GeneralSettings settings={settings} save={save} onQuit={props.onQuit} />}
        </fieldset>}
      </div>
    </>}
  </dialog>;
}

function GeneralSettings({ settings, save, onQuit }: Preferences & { onQuit: () => void }) {
  const { t, setLocale } = useLocale();
  async function languageChanged(language: Language) {
    if (await save({ ...settings, language })) await setLocale(language);
  }

  return <>
    <h3>{t('settings.page.general')}</h3>
    <div className="settings-group">
      <label className="settings-row">{t('settings.section.language')}
        <select name="language" value={settings.language} onChange={event => void languageChanged(event.target.value as Language)}>
          <option value="de">{t('settings.language.de')}</option>
          <option value="en">{t('settings.language.en')}</option>
        </select>
      </label>
      <div className="settings-row">
        <div>{t('settings.section.refresh')}<p>{t('settings.intervalHelp')}</p></div>
        <NumberSetting label={t('settings.intervalLabel')} value={settings.refresh_seconds} min={10} max={3600} showApplyText
          unit={t('settings.seconds')} onSave={refresh_seconds => save({ ...settings, refresh_seconds })} />
      </div>
    </div>
    <h3>CodexTracker</h3>
    <div className="settings-group">
      <div className="settings-row">
        <div>{t('app.version')}<p>{t('settings.quitHint')}</p></div>
        <button className="settings-danger" onClick={onQuit}>{t('settings.quit')}</button>
      </div>
    </div>
  </>;
}

function Notifications({ settings, save }: Preferences) {
  const { t } = useLocale();
  const { rules, enabled } = settings.notifications;
  const saveRules = (next: NotificationRule[]) => save({ ...settings, notifications: { enabled, rules: next } });
  const update = (index: number, patch: Partial<NotificationRule>) =>
    saveRules(rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  return <>
    <h3>{t('settings.section.notifications')}</h3>
    <label className="settings-row settings-group">
      <div>ChatGPT / Codex<p>{t('providers.codexNotifications')}</p></div>
      <Switch label={t('settings.section.notifications')} checked={enabled}
        onChange={value => void save({ ...settings, notifications: { enabled: value, rules } })} />
    </label>
    <h3>{t('settings.rules')}</h3>
    <p>{t(enabled && settings.codex_enabled ? 'settings.rulesHelp' : 'settings.rulesPaused')}</p>
    <div className="settings-group">
      {rules.map((rule, index) => {
        const name = t('settings.ruleCard.' + rule.card);
        const unit = rule.card === 'credits' || rule.card === 'resets' ? name : '%';
        const params = { n: index + 1 };
        return <div key={rule.id} className="settings-rule">
          <Switch label={t('settings.toggleRule', params)} checked={rule.enabled} onChange={value => void update(index, { enabled: value })} />
          <select aria-label={t('settings.ruleType', params)} value={rule.card}
            onChange={event => void update(index, { card: event.target.value as NotificationRule['card'] })}>
            {['session', 'weekly', 'credits', 'resets'].map(key =>
              <option value={key} key={key}>{t('settings.ruleCard.' + key)}</option>)}
          </select>
          <span>{t('settings.below')}</span>
          <NumberSetting label={t('settings.threshold', params)} unit={unit} min={0} max={100}
            value={rule.threshold} onSave={threshold => update(index, { threshold })} />
          <button className="settings-remove" aria-label={t('settings.deleteRule', params)} title={t('settings.deleteRule', params)}
            onClick={() => void saveRules(rules.filter((_, i) => i !== index))}><SettingsIcon name="remove" /></button>
        </div>;
      })}
    </div>
    <button className="settings-add" disabled={rules.length >= 100} onClick={() => void saveRules([...rules, {
      id: 'rule-' + Date.now(), card: 'session', field: 'pct_left', threshold: 10, enabled: true,
    }])}>{t('settings.addRule')}</button>
  </>;
}

function DisplaySettings({ settings, save }: Preferences) {
  const { t } = useLocale();
  return <>
    <h3>{t('settings.dashboard')}</h3>
    <LayoutOptions dashboard={settings.dashboard} showLabels disabled={false} saving={false}
      onChange={patch => void save({ ...settings, dashboard: { ...settings.dashboard, ...patch } })} />
  </>;
}
