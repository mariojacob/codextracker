/**
 * App: top-level component.
 *   - Loads settings first so the LocaleProvider can render in the right language
 *   - Header actions for layout, refresh, statistics and settings
 *   - Dashboard modules and Codex sign-in
 *   - SettingsDialog (modal) — language switcher lives here
 */
import { useEffect, useRef, useState } from 'react';
import { LoginPrompt } from './components/LoginPrompt.js';
import { Cards } from './components/Cards.js';
import { SettingsDialog } from './components/SettingsDialog.js';
import { LayoutOptions } from './components/LayoutOptions.js';
import { useCodexData } from './hooks/useCodexData.js';
import { useProviders } from './hooks/useProviders.js';
import { ProviderCards } from './components/ProviderCards.js';
import { LocaleProvider, useLocale } from './i18n.js';
import type { Settings } from '../shared/types.js';
import { DEFAULT_MODULE_COLORS, moveGridModule, moveModule, packedGrid, withDashboardGrid, type DashboardSettings, type ModuleId } from '../shared/modules.js';
import type { ManualReset } from '../shared/manual-reset.js';

function statusClass(pct: number | null, snapshotError: string | null | undefined): 'ok' | 'warn' | 'err' {
  if (snapshotError) return 'err';
  if (pct == null) return 'ok';     // no data yet → don't warn
  if (pct < 30) return 'warn';
  return 'ok';
}

function Inner({ initialSettings }: { initialSettings: Settings }) {
  const { t } = useLocale();
  const [currentSettings, setCurrentSettings] = useState(initialSettings);
  const codexEnabled = currentSettings.codex_enabled;
  const packed = currentSettings.dashboard.layout === 'grid' ? packedGrid(currentSettings) : currentSettings.dashboard.grid_slots;
  const { auth, snapshot, signIn, signOut } = useCodexData(codexEnabled);
  const providers = useProviders();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dashboardError, setDashboardError] = useState(false);
  const [fitting, setFitting] = useState(false);
  const [fitError, setFitError] = useState(false);
  const dashboardRef = useRef<HTMLElement>(null);
  const savePending = useRef(false);

  async function persistSettings(settings: Settings) {
    if (savePending.current) throw new Error('Settings save in progress.');
    savePending.current = true;
    setSaving(true);
    setDashboardError(false);
    try {
      const next = withDashboardGrid(settings);
      const result = await window.codexAPI.setSettings(next);
      if (!result.ok) throw new Error('Settings save failed.');
      setCurrentSettings(next);
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  }

  async function saveDashboard(next: Settings) {
    if (savePending.current || settingsOpen) return;
    try { await persistSettings(next); }
    catch { setDashboardError(true); }
  }

  async function handleMoveModule(source: ModuleId, target: ModuleId) {
    if (source !== target) await saveDashboard({ ...currentSettings, module_order: moveModule(currentSettings.module_order, source, target) });
  }

  function handleLayoutChange(patch: Partial<DashboardSettings>) {
    void saveDashboard({ ...currentSettings, dashboard: { ...currentSettings.dashboard, ...patch } });
  }

  function handleGridMove(source: ModuleId, target: number) {
    const { grid_slots } = currentSettings.dashboard;
    const next = moveGridModule(grid_slots, source, target);
    if (next !== grid_slots) handleLayoutChange({ grid_slots: next });
  }

  async function handleRefresh() {
    setBusy(true);
    try {
      await Promise.allSettled([...(codexEnabled ? [signIn()] : []), providers.refresh()]);
    } finally {
      setBusy(false);
    }
  }

  async function handleManualReset(id: ModuleId, value: ManualReset | undefined, bankedBudget = false) {
    if (settingsOpen) throw new Error('Settings dialog open.');
    const resets = { ...currentSettings.manual_resets };
    if (value) resets[id] = value;
    else delete resets[id];
    await persistSettings({ ...currentSettings, manual_resets: resets,
      ...(id === 'codex' ? { codex_banked_reset_budget: bankedBudget } : {}) });
  }

  async function handleSignOut() {
    await signOut();
  }

  async function handleQuit() {
    await window.codexAPI.quit();
  }

  async function handleOpenStats() {
    await window.codexAPI.openStatsWindow();
  }

  async function handleFitWindow() {
    const main = dashboardRef.current;
    if (!main || fitting) return;
    setFitting(true);
    setFitError(false);
    try {
      const list = main.querySelector('.module-list-grid, .module-list-horizontal');
      let fitWidth = 1;
      if (list?.childElementCount) {
        list.classList.add('module-list-measure');
        const { paddingLeft, paddingRight } = getComputedStyle(main);
        fitWidth = Math.ceil(list.getBoundingClientRect().width + parseFloat(paddingLeft) + parseFloat(paddingRight));
        list.classList.remove('module-list-measure');
      }

      const width = await window.codexAPI.fitWindow(fitWidth);
      // The window resize reaches the renderer on a later frame.
      await new Promise<void>((resolve) => {
        const deadline = performance.now() + 400;
        function waitForWidth() {
          if (Math.abs(window.innerWidth - width) <= 1 || performance.now() >= deadline) resolve();
          else requestAnimationFrame(waitForWidth);
        }
        requestAnimationFrame(waitForWidth);
      });

      const surroundingHeight = window.innerHeight - main.getBoundingClientRect().height;
      main.classList.add('app-main-measure');
      const fitHeight = Math.ceil(surroundingHeight + main.getBoundingClientRect().height);
      main.classList.remove('app-main-measure');
      await window.codexAPI.fitWindow(fitWidth, fitHeight);
    } catch {
      setFitError(true);
    } finally {
      setFitting(false);
    }
  }

  const isAuthed = auth?.authenticated ?? false;
  const updatedAt = [codexEnabled ? snapshot?.fetched_at : null, ...providers.snapshots.map((provider) => provider.fetched_at)]
    .filter((value): value is string => !!value).sort().at(-1);

  return (
    <div className="app">
      <header className="app-header">
        <h1>{t('app.title')}</h1>

        <LayoutOptions dashboard={currentSettings.dashboard} saving={saving} disabled={settingsOpen}
          onChange={handleLayoutChange} />

        <div className="app-header-actions">
          {packed !== currentSettings.dashboard.grid_slots && <button className="btn-tiny grid-pack" type="button"
            disabled={saving || settingsOpen} onClick={() => handleLayoutChange({ grid_slots: packed })}>
            {t('layout.pack')}
          </button>}
          <button className="icon-btn" type="button" onClick={() => void handleFitWindow()} disabled={fitting || saving}
            title={t('app.fitWindow.tooltip')} aria-label={t('app.fitWindow.tooltip')}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 5h3V2m9 3h-3V2m3 9h-3v3m-9-3h3v3" />
            </svg>
          </button>
          <button className="icon-btn" onClick={() => void handleRefresh()} disabled={busy}
            title={t('app.refresh.tooltip')} aria-label={t('app.refresh.tooltip')}>{busy ? '⟳' : '↻'}</button>

          <button
            className="icon-btn"
            onClick={handleOpenStats}
            title={t('app.stats.tooltip')}
            aria-label={t('app.stats.tooltip')}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <line x1="2" y1="12" x2="2" y2="9" />
              <line x1="6" y1="12" x2="6" y2="5" />
              <line x1="10" y1="12" x2="10" y2="7" />
              <line x1="1" y1="12.5" x2="13" y2="12.5" />
            </svg>
          </button>

          <button
            className="icon-btn"
            onClick={() => setSettingsOpen(true)}
            disabled={saving}
            title={t('app.settings.tooltip')}
          >
            ⚙
          </button>
        </div>
      </header>

      <main className="app-main" ref={dashboardRef}>
        {dashboardError && <div className="error-banner" role="alert">{t('providers.error.settings')}</div>}
        {fitError && <div className="error-banner" role="alert">{t('app.fitWindow.error')}</div>}
        <ProviderCards key={currentSettings.dashboard.density} snapshots={providers.snapshots} error={providers.error}
          manualResets={currentSettings.manual_resets} onManualReset={handleManualReset}
          dashboard={currentSettings.dashboard} colors={currentSettings.module_colors} order={currentSettings.module_order}
          onMove={handleMoveModule} onGridMove={handleGridMove} saving={saving || settingsOpen}
          codex={codexEnabled ? (controls, density, detailsId) =>
          <section className="provider-card provider-codex"
            style={{ borderColor: currentSettings.module_colors?.codex ?? DEFAULT_MODULE_COLORS.codex }}>
            <div className="provider-card-head"><h3 draggable={!saving && !settingsOpen}>ChatGPT / Codex</h3>
              {density === 'full' && (snapshot?.plan || auth?.plan) && <span className="header-plan">{snapshot?.plan || auth?.plan}</span>}
              {controls}
            </div>
            <div id={detailsId}>
              {isAuthed ? <>
                {density === 'full' && (auth?.email || snapshot?.email) && <p className="provider-note provider-account">{auth?.email || snapshot?.email}</p>}
                {density === 'full' && snapshot?.session_window_available &&
                  <span className={`status-pill ${statusClass(snapshot.session_pct_left, snapshot.error)}`}>
                    {snapshot.session_pct_left != null && snapshot.session_pct_left < 30 ? t('status.sessionLow') : t('status.ok')}
                  </span>}
                <Cards snapshot={snapshot} manualReset={currentSettings.manual_resets?.codex}
                  density={density} bankedBudget={currentSettings.codex_banked_reset_budget ?? false}
                  onManualReset={(value, bankedBudget) => handleManualReset('codex', value, bankedBudget)} saving={saving || settingsOpen} />
                {density === 'full' && <div className="provider-card-footer">
                  <span>{snapshot?.fetched_at ? `${t('app.footer.updated')} ${formatTime(snapshot.fetched_at)}` : ''}</span>
                  <button className="btn-tiny" onClick={() => void handleOpenStats()}>{t('app.stats.tooltip')}</button>
                </div>}
              </> : <LoginPrompt onImported={() => void signIn()} />}
            </div>
          </section> : null} />
        {!codexEnabled && !providers.snapshots.length && <div className="providers-empty">
          <p className="provider-note">{t('providers.empty')}</p>
          <button className="btn btn-secondary" disabled={saving} onClick={() => setSettingsOpen(true)}>{t('settings.title')}</button>
        </div>}
      </main>

      <footer className="app-footer">
        <span>
          {updatedAt
            ? `${t('app.footer.updated')} ${formatTime(updatedAt)}`
            : t('providers.noReadings')}
        </span>
        <span>{t('app.version')}</span>
      </footer>

      <SettingsDialog
        providers={providers}
        open={settingsOpen}
        onClose={() => { if (!savePending.current) setSettingsOpen(false); }}
        onSignOut={handleSignOut}
        onCodexRefresh={signIn}
        codexAuthenticated={isAuthed}
        codexSnapshot={snapshot}
        onQuit={handleQuit}
        settings={currentSettings}
        saving={saving}
        onSave={persistSettings}
      />
    </div>
  );
}

export default function App() {
  const [initialSettings, setInitialSettings] = useState<Settings | null>(null);

  // Pull the persisted locale once, before first render of Inner.
  // Until then we render nothing (avoid a flash of English UI for German users).
  useEffect(() => {
    let cancelled = false;
    void window.codexAPI.getSettings().then((s) => {
      if (!cancelled) setInitialSettings(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (initialSettings == null) {
    // Minimal shell so the first paint doesn't blink from no-root → full UI.
    return <div className="app" />;
  }

  return (
    <LocaleProvider initial={initialSettings.language}>
      <Inner initialSettings={initialSettings} />
    </LocaleProvider>
  );
}

function formatTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
