/**
 * Settings dialog: refresh interval, notification rules, language switcher.
 * The dashboard owns the saved settings and shares its save lock with this dialog.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Settings, NotificationRule, Language } from '../../shared/types.js';
import { useLocale } from '../i18n.js';
import { ProviderSettings } from './ProviderSettings.js';
import type { ProviderControls } from '../hooks/useProviders.js';

interface Props {
  providers: ProviderControls;
  open: boolean;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onCodexRefresh: () => Promise<void>;
  codexAuthenticated: boolean;
  onQuit: () => void;
  settings: Settings;
  saving: boolean;
  onSave: (next: Settings) => Promise<void>;
}

export function SettingsDialog({
  providers,
  open,
  onClose,
  onSignOut,
  onCodexRefresh,
  codexAuthenticated,
  onQuit,
  settings,
  saving,
  onSave,
}: Props) {
  const { t, locale, setLocale } = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saveError, setSaveError] = useState(false);
  const reloadConnections = providers.reloadConnections;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (open) dialog?.showModal();
    else dialog?.close();
  }, [open]);

  useEffect(() => { if (open) void reloadConnections(); }, [open, reloadConnections]);

  useEffect(() => { if (!open) setSaveError(false); }, [open]);

  async function save(newSettings: Settings) {
    setSaveError(false);
    try {
      await onSave(newSettings);
    } catch (error) {
      setSaveError(true);
      throw error;
    }
  }

  function updateRule(idx: number, patch: Partial<NotificationRule>) {
    const next: Settings = {
      ...settings,
      notifications: {
        ...settings.notifications,
        rules: settings.notifications.rules.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
      },
    };
    void save(next).catch(() => {});
  }

  function addRule() {
    const id = `rule-${Date.now()}`;
    const next: Settings = {
      ...settings,
      notifications: {
        ...settings.notifications,
        rules: [
          ...settings.notifications.rules,
          { id, card: 'session', field: 'pct_left', threshold: 10, enabled: true },
        ],
      },
    };
    void save(next).catch(() => {});
  }

  function removeRule(idx: number) {
    const next: Settings = {
      ...settings,
      notifications: {
        ...settings.notifications,
        rules: settings.notifications.rules.filter((_, i) => i !== idx),
      },
    };
    void save(next).catch(() => {});
  }

  function setRefreshSeconds(n: number) {
    const next = { ...settings, refresh_seconds: Math.max(10, Math.min(3600, n)) };
    void save(next).catch(() => {});
  }

  function setNotifEnabled(enabled: boolean) {
    const next: Settings = {
      ...settings,
      notifications: { ...settings.notifications, enabled },
    };
    void save(next).catch(() => {});
  }

  function setLanguage(lang: Language) {
    const next = { ...settings, language: lang };
    void save(next).then(() => setLocale(lang)).catch(() => {});
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open && <>
        <header className="settings-header">
          <h3 id="settings-title">{t('settings.title')}</h3>
        </header>
        <div className="settings-content">
          {saveError && <p className="provider-error" role="alert">{t('providers.error.settings')}</p>}

          <fieldset className="settings-fields" disabled={saving}>
            <ProviderSettings settings={settings} save={save} controls={providers}
              codexAuthenticated={codexAuthenticated} onCodexRefresh={onCodexRefresh} onSignOut={onSignOut} />

            <div className="settings-preferences">
              <section className="settings-section">
                <h4>{t('settings.section.refresh')}</h4>
                <div className="settings-row">
                  <label>{t('settings.intervalLabel')}</label>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    step={10}
                    value={settings.refresh_seconds}
                    onChange={(e) => setRefreshSeconds(parseInt(e.target.value, 10) || 60)}
                  />
                </div>
              </section>

              <section className="settings-section">
                <h4>{t('settings.section.language')}</h4>
                <div className="settings-row">
                  <label>{t('settings.section.language')}</label>
                  <select
                    value={settings.language ?? locale}
                    onChange={(e) => setLanguage(e.target.value as Language)}
                    style={{ width: 120 }}
                  >
                    <option value="en">{t('settings.language.en')}</option>
                    <option value="de">{t('settings.language.de')}</option>
                  </select>
                </div>
              </section>

              <section className="settings-section">
                <h4>{t('settings.section.notifications')}</h4>
                <p className="provider-note">{t('providers.codexNotifications')}</p>
                <div className="settings-row">
                  <label>{t('settings.notificationsEnabled')}</label>
                  <input
                    type="checkbox"
                    checked={settings.notifications.enabled}
                    onChange={(e) => setNotifEnabled(e.target.checked)}
                  />
                </div>

                {settings.notifications.rules.map((rule, idx) => (
                  <div key={rule.id} className="settings-row">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => updateRule(idx, { enabled: e.target.checked })}
                    />
                    <select
                      value={rule.card}
                      onChange={(e) => updateRule(idx, { card: e.target.value as NotificationRule['card'] })}
                      style={{ width: 80 }}
                    >
                      <option value="session">{t('settings.ruleCard.session')}</option>
                      <option value="weekly">{t('settings.ruleCard.weekly')}</option>
                      <option value="credits">{t('settings.ruleCard.credits')}</option>
                      <option value="resets">{t('settings.ruleCard.resets')}</option>
                    </select>
                    <span style={{ color: 'var(--text-muted)' }}>&lt;</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={rule.threshold}
                      onChange={(e) => updateRule(idx, { threshold: parseInt(e.target.value, 10) || 0 })}
                      style={{ width: 60 }}
                    />
                    <span style={{ color: 'var(--text-muted)' }}>%</span>
                    <button className="btn-tiny" onClick={() => removeRule(idx)} style={{ marginLeft: 'auto' }}>
                      ✕
                    </button>
                  </div>
                ))}
                <button className="btn btn-secondary" onClick={addRule}>
                  {t('settings.addRule')}
                </button>
              </section>
            </div>
          </fieldset>
        </div>

        <footer className="settings-actions">
          {saving && <span className="settings-saving" role="status">{t('settings.saving')}</span>}
          <button className="btn btn-secondary" disabled={saving} onClick={onClose}>
            {t('settings.close')}
          </button>
          <button className="btn btn-danger" disabled={saving} onClick={onQuit}>
            {t('settings.quit')}
          </button>
        </footer>
      </>}
    </dialog>
  );
}
