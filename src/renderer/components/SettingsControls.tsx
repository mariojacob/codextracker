import { useState } from 'react';
import { DEFAULT_MODULE_COLORS } from '../../shared/modules.js';
import { PROVIDERS } from '../../shared/providers.js';
import type { Settings } from '../../shared/types.js';
import { useLocale } from '../i18n.js';

export function settingsModules(settings: Settings) {
  return [
    { id: 'codex' as const, name: 'ChatGPT / Codex', category: 'subscription' as const, enabled: settings.codex_enabled },
    ...PROVIDERS.map(({ id, name, category }) => ({
      id, name, category, enabled: settings.providers.some(p => p.id === id && p.enabled),
    })),
  ].map(item => ({ ...item, color: settings.module_colors?.[item.id] ?? DEFAULT_MODULE_COLORS[item.id] }));
}

export type SettingsModule = ReturnType<typeof settingsModules>[number];
export type SaveSettings = (next: Settings) => Promise<boolean>;

const icons = {
  providers: 'M6 3h12v6H6z M12 9v5 M5 17v-3h14v3 M2 17h6v4H2z M16 17h6v4h-6z',
  display: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  notifications: 'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20a2.5 2.5 0 0 0 4 0',
  general: 'M3 7h3m6 0h9M3 17h9m6 0h3 M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M18 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  close: 'M5 5l14 14M19 5 5 19',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M9 6l6 6-6 6',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  refresh: 'M20 10a8 8 0 1 0-1 7 M20 4v6h-6',
  external: 'M13 4h7v7m0-7L10 14 M9 5H4v15h15v-5',
  remove: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7m4-7v7',
  reset: 'M4 10a8 8 0 1 1 1 7 M4 4v6h6',
  check: 'M4 12l5 5L20 6',
};

export function SettingsIcon({ name }: { name: keyof typeof icons }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={icons[name]} />
  </svg>;
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <input className="settings-switch" aria-label={label} type="checkbox" role="switch"
    checked={checked} onChange={event => onChange(event.target.checked)} />;
}

// Keep partial edits local. Saving on every digit would disable and blur the field mid-entry.
export function NumberSetting({ value, label, unit, min, max, showApplyText, onSave }: {
  value: number; label: string; unit: string; min: number; max: number; showApplyText?: boolean;
  onSave: (value: number) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(String(value));
  const changed = draft !== String(value);
  return <form className="number-setting" onSubmit={event => {
    event.preventDefault();
    if (changed) void onSave(Number(draft)).then(saved => { if (saved) setDraft(String(Number(draft))); });
  }}>
    <input required type="number" aria-label={label} min={min} max={max} value={draft}
      onChange={event => setDraft(event.target.value)} />
    <span>{unit}</span>
    {changed && <button className="settings-primary" type="submit" title={t('settings.apply')} aria-label={t('settings.apply')}>
      {showApplyText ? t('settings.apply') : <SettingsIcon name="check" />}
    </button>}
  </form>;
}
