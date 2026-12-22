import { useLayoutEffect, useRef, useState } from 'react';
import { DEFAULT_MODULE_COLORS, type ModuleId } from '../../shared/modules.js';
import type { CachedSnapshot, Settings } from '../../shared/types.js';
import { PROVIDERS, defaultProviderSettings, type ProviderError, type ProviderSettings as Configuration } from '../../shared/providers.js';
import type { ProviderControls } from '../hooks/useProviders.js';
import { useLocale } from '../i18n.js';
import { LoginPrompt } from './LoginPrompt.js';
import { settingsModules, SettingsIcon, Switch, type SettingsModule, type SaveSettings } from './SettingsControls.js';

interface Props {
  settings: Settings;
  save: SaveSettings;
  controls: ProviderControls;
  saving: boolean;
  onWorking: (busy: boolean) => void;
  codexAuthenticated: boolean;
  codexSnapshot: CachedSnapshot | null;
  onCodexRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

function ModuleMark({ item }: { item: SettingsModule }) {
  const initials = item.id === 'codex' ? 'C' : item.id === 'openrouter' ? 'OR' : item.name[0].toUpperCase();
  return <span className="module-mark" style={{ backgroundColor: item.color }} aria-hidden="true">{initials}</span>;
}

function BorderColor({ item, settings, save }: Pick<Props, 'settings' | 'save'> & { item: SettingsModule }) {
  const { t } = useLocale();
  const { id, name, color } = item;
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const input = inputRef.current!;
    // Commit once when the native picker closes, without persisting preview colors.
    async function commit() {
      if (input.value === color) return;
      const saved = await save({ ...settings, module_colors: { ...settings.module_colors, [id]: input.value } });
      if (!saved) input.value = color;
    }
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [id, color, settings, save]);

  function reset() {
    const colors = { ...settings.module_colors };
    delete colors[id];
    void save({ ...settings, module_colors: colors });
  }

  return <div className="settings-row color-row">
    <label>{t('providers.borderColor')}
      <input key={color} ref={inputRef} type="color" defaultValue={color}
        aria-label={t('providers.borderColorFor', { name })} />
    </label>
    {color.toLowerCase() !== DEFAULT_MODULE_COLORS[id] && <button type="button" onClick={reset}
      aria-label={t('settings.resetColor', { name })} title={t('settings.resetColor', { name })}>
      <SettingsIcon name="reset" />{t('settings.defaultColor')}
    </button>}
  </div>;
}

export function ProviderSettings(props: Props) {
  const { t } = useLocale();
  const { settings, controls, codexAuthenticated } = props;
  const items = settingsModules(settings);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<ModuleId | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const directory = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const search = query.toLowerCase().split(/\s+/);
  const matches = items.filter(item => {
    const text = [item.name, item.id, item.id === 'codex' ? 'OpenAI' : '', t('providers.category.' + item.category)].join(' ').toLowerCase();
    return search.every(word => text.includes(word));
  });
  const groups = [
    { title: t('providers.active'), items: matches.filter(item => item.enabled) },
    ...(['subscription', 'api'] as const).map(category => ({
      title: t('providers.category.' + category), items: matches.filter(item => !item.enabled && item.category === category),
    })),
  ];
  const first = groups.find(group => group.items.length)?.items[0];
  const selected = matches.find(item => item.id === selection) ?? first;

  useLayoutEffect(() => {
    if (selected) {
      setSelection(selected.id);
      directory.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    }
    if (details.current) details.current.scrollTop = 0;
  }, [selected?.id, selected?.enabled]);

  function select(id: ModuleId) {
    setSelection(id);
    setShowDetails(true);
    requestAnimationFrame(() => {
      if (!details.current) return;
      details.current.scrollTop = 0;
      if (!directory.current?.offsetWidth) details.current.querySelector<HTMLButtonElement>('.provider-back')?.focus();
      else details.current.querySelector<HTMLElement>('input[type=password], .settings-switch')?.focus({ preventScroll: true });
    });
  }

  function goBack() {
    setShowDetails(false);
    requestAnimationFrame(() => directory.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus());
  }

  return <div className="provider-settings" data-detail={showDetails}>
    <div className="provider-directory" ref={directory}>
      <label className="provider-search">
        <SettingsIcon name="search" />
        <input type="search" aria-label={t('providers.search')} placeholder={t('providers.search')} value={query}
          onChange={event => {
            setQuery(event.target.value);
            setSelection(null);
            setShowDetails(false);
            if (directory.current) directory.current.scrollTop = 0;
          }} onKeyDown={event => {
            if (event.key === 'Enter' && selected) select(selected.id);
          }} />
      </label>
      {groups.map(group => group.items.length > 0 && <section key={group.title}>
        <h3>{group.title} <span>{group.items.length}</span></h3>
        {group.items.map(item => {
          const problem = item.enabled && (item.id === 'codex' ? !codexAuthenticated || props.codexSnapshot?.error
            : controls.snapshots.find(s => s.id === item.id)?.error);
          return <button key={item.id} data-provider={item.id} aria-current={selected?.id === item.id ? 'true' : undefined}
            onClick={() => select(item.id)}>
            <ModuleMark item={item} />
            <span>{item.name}</span>
            {problem && <span className="provider-alert" title={t('providers.status.attention')} aria-label={t('providers.status.attention')}>!</span>}
            <SettingsIcon name="next" />
          </button>;
        })}
      </section>)}
      {!selected && <p role="status">{t('providers.noMatch')}</p>}
    </div>
    <div className="provider-detail" ref={details}>
      <button className="provider-back" onClick={goBack}><SettingsIcon name="back" />{t('providers.all')}</button>
      {selected && <ProviderDetails key={selected.id} {...props} item={selected} />}
    </div>
  </div>;
}

function ProviderDetails({ settings, save, controls, saving, onWorking, item, codexAuthenticated,
  codexSnapshot, onCodexRefresh, onSignOut }: Props & { item: SettingsModule }) {
  const { t, locale } = useLocale();
  const { id, name, enabled } = item;
  const definition = PROVIDERS.find(p => p.id === id);
  const config = id === 'codex' ? null : settings.providers.find(p => p.id === id) ?? defaultProviderSettings(id);
  const snapshot = controls.snapshots.find(p => p.id === id && p.region === config?.region);
  const stored = controls.connections.some(c => c.id === id && c.region === config?.region && c.configured);
  const local = definition?.auth === 'local';
  const [draft, setDraft] = useState('');
  const [team, setTeam] = useState(config?.team_id ?? '');
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<ProviderError | null>(null);
  const needsKey = definition && !local && !stored;
  const showInput = needsKey || editing;
  const needsTeam = id === 'xai' && !config?.team_id;
  const missingAccess = id === 'codex' ? !codexAuthenticated : needsKey || needsTeam;
  const fetchError = id === 'codex' ? (codexSnapshot?.error ? 'network' : null) : snapshot?.error;
  const problem = error ?? (enabled && !(missingAccess && fetchError === 'needs_auth') ? fetchError : null);
  const status = problem ? 'attention' : !enabled ? 'off' : missingAccess ? 'setup'
    : id === 'codex' ? 'signedIn' : snapshot?.state === 'ready' ? 'ready' : 'loading';
  const ready = status === 'ready' || status === 'signedIn';
  const reading = id === 'codex' ? codexSnapshot : snapshot;
  const showHelp = id === 'codex' ? !enabled : !ready || editing;

  function clearEditor() {
    setDraft('');
    setEditing(false);
    setConfirm(false);
    setError(null);
  }

  async function run(action: () => Promise<void>) {
    setError(null);
    onWorking(true);
    try { await action(); }
    catch { setError('network'); }
    finally { onWorking(false); }
  }

  async function configure(patch: Partial<Configuration>) {
    if (!config) return;
    const providers = [...settings.providers.filter(p => p.id !== id), { ...config, ...patch }];
    if (await save({ ...settings, providers })) {
      if (patch.region) clearEditor();
      await controls.reloadConnections();
    }
  }

  function toggle(value: boolean) {
    void run(async () => {
      setConfirm(false);
      if (id === 'codex') await save({ ...settings, codex_enabled: value });
      else await configure({ enabled: value });
    });
  }

  function credential(action: 'save' | 'import' | 'remove') {
    if (id === 'codex') return;
    void run(async () => {
      const result = action === 'save' ? await controls.saveCredential(id, draft)
        : action === 'import' ? await controls.importCredential(id) : await controls.removeCredential(id);
      if (!result.ok) { setError(result.error ?? 'keyring'); return; }
      clearEditor();
      if (!enabled && action !== 'remove') await configure({ enabled: true });
    });
  }

  const removeLabel = t(id === 'codex' ? 'settings.signOut' : 'providers.removeCredential');
  const canRemove = id === 'codex' ? enabled && codexAuthenticated : !local && stored;
  const dashboard = id !== 'codex' && <button className="settings-link" onClick={() =>
    void run(async () => { await window.codexAPI.openProviderDashboard(id); })}>
    {t('providers.dashboard')}<SettingsIcon name="external" />
  </button>;

  return <fieldset className="provider-form" disabled={saving} data-detail-id={id}>
    <div className="provider-heading">
      <ModuleMark item={item} />
      <div>
        <h3>{name}</h3>
        <span className="provider-status" data-status={status} role="status">{t('providers.status.' + status)}</span>
      </div>
      {(enabled || !needsKey) && <label className="provider-enable">
        {t(enabled ? 'providers.active' : 'providers.enable')}
        <Switch label={t('providers.toggle', { name })} checked={enabled} onChange={toggle} />
      </label>}
    </div>
    <BorderColor item={item} settings={settings} save={save} />
    {problem && <p role="alert" className="settings-error">{t('providers.error.' + problem)}</p>}
    {controls.error && !problem && definition && <p role="alert" className="settings-error">{t('providers.loadError')}</p>}
    {showHelp && <div className="provider-help">
      <p>{definition ? definition.help[locale] : t('providers.codexHelp')}</p>
      {dashboard}
    </div>}
    {definition?.regions && config && <label className="settings-row">
      {t('providers.region')}
      <select value={config.region} onChange={event => {
        const region = event.target.value as Configuration['region'];
        void run(() => configure({ region }));
      }}>
        <option value="global">{t('providers.global')}</option><option value="china">{t('providers.china')}</option>
      </select>
    </label>}
    {id === 'xai' && <form className="provider-team" onSubmit={event => {
      event.preventDefault();
      void run(() => configure({ team_id: team }));
    }}>
      <label>{t('providers.teamId')}
        <input value={team} autoComplete="off" maxLength={128} required pattern="[a-zA-Z0-9_\-]+" onChange={event => setTeam(event.target.value)} />
      </label>
      <button disabled={config?.team_id === team || !/^[a-zA-Z0-9_-]{1,128}$/.test(team)}>{t('providers.saveTeam')}</button>
    </form>}
    {id === 'codex' && enabled && !codexAuthenticated && <LoginPrompt onImported={() => void run(onCodexRefresh)} />}
    {definition && !local && showInput && <form className="credential-form" onSubmit={event => {
      event.preventDefault();
      if (draft.trim()) credential('save');
    }}>
      <label>{t('providers.auth.' + definition.auth)}
        <input type="password" autoComplete="off" spellCheck={false} required value={draft} maxLength={16384}
          placeholder={t(stored ? 'providers.replaceSecret' : 'providers.enterSecret')} onChange={event => setDraft(event.target.value)} />
      </label>
      <div className="provider-actions">
        <button type="submit" className="settings-primary" disabled={!draft.trim() || needsTeam || team !== config?.team_id}>
          {t(enabled ? 'providers.saveCredential' : 'providers.saveAndEnable')}
        </button>
        {definition.localImport && <button type="button" onClick={() => credential('import')}>
          {t(enabled ? 'providers.import' : 'providers.importAndEnable')}
        </button>}
        {stored && <button type="button" onClick={clearEditor}>{t('manual.cancel')}</button>}
      </div>
      <p className="credential-storage"><SettingsIcon name="lock" />{t('providers.storage')}</p>
    </form>}
    {enabled && !showInput && (id !== 'codex' || codexAuthenticated) && <>
      <div className="settings-group connection-data">
        {id === 'codex' && codexSnapshot?.email &&
          <div className="settings-row">{t('providers.account')}<strong>{codexSnapshot.email}</strong></div>}
        {reading?.plan && <div className="settings-row">{t('providers.plan')}<strong>{reading.plan}</strong></div>}
        {reading?.fetched_at && <div className="settings-row">{t('providers.updated')}
          <strong>{new Date(reading.fetched_at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</strong>
        </div>}
      </div>
      <div className="provider-actions">
        <button onClick={() => void run(() => id === 'codex' ? onCodexRefresh() : controls.refresh(id))}>
          <SettingsIcon name="refresh" />{t('providers.check')}
        </button>
        {!showHelp && dashboard}
      </div>
    </>}
    {canRemove && !editing && <div className="credential-management">
      <h4>{t('providers.access')}</h4>
      {confirm ? <>
        <p>{t(id === 'codex' ? 'providers.confirmSignOut' : 'providers.confirmRemove', { name })}</p>
        <div className="provider-actions">
          <button onClick={() => setConfirm(false)}>{t('manual.cancel')}</button>
          <button className="settings-danger" onClick={() => {
            if (id === 'codex') void run(async () => { await onSignOut(); setConfirm(false); });
            else credential('remove');
          }}>{removeLabel}</button>
        </div>
      </> : <>
        <p className="credential-storage"><SettingsIcon name="lock" />{t(id === 'codex' ? 'providers.codexAccess' : 'providers.stored')}</p>
        <div className="provider-actions">
          {definition && <button onClick={() => setEditing(true)}>{t('providers.edit')}</button>}
          <button className="settings-danger" onClick={() => setConfirm(true)}>{removeLabel}</button>
        </div>
      </>}
    </div>}
    {enabled && <p className="provider-pause">{t('providers.pause')}</p>}
  </fieldset>;
}
