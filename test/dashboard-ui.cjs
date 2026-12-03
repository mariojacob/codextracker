const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync, rmdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { app, BrowserWindow, screen } = require('electron');
const { startPreview } = require('../scripts/screenshots/preview.cjs');
const { fitDashboardWindow } = require('../dist-main/main/window-fit.js');
const { loadWindowState, restoreWindowBounds, trackWindowState } = require('../dist-main/main/window-state.js');

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

async function verifyDashboard(window) {
  const contents = window.webContents;
  const evaluate = (source) => contents.executeJavaScript(source);
  const waitFor = async (source) => {
    const deadline = Date.now() + 5000;
    do {
      if (await evaluate(source)) return;
      await new Promise((resolve) => setTimeout(resolve, 40));
    } while (Date.now() < deadline);
    throw new Error(`Dashboard did not reach expected state: ${source}`);
  };
  const click = (selector) => evaluate(`{ const button = document.querySelector(${JSON.stringify(selector)}); button.focus(); button.click(); }`);
  const control = (label) => `[...document.querySelectorAll('.layout-option')].find(button => button.textContent.trim() === ${JSON.stringify(label)})`;
  const pressed = (label) => `(${control(label)})?.getAttribute('aria-pressed') === 'true'`;
  const choose = (label) => evaluate(`(${control(label)}).click()`);
  const placement = (id, index) => `document.querySelector('[data-grid-grip="${id}"]')?.closest('[data-grid-slot]').dataset.gridSlot === '${index}'`;
  const metric = (id, text) => `document.querySelector('.provider-${id} .compact-metric')?.textContent.includes(${JSON.stringify(text)})`;
  const send = (method, params) => contents.debugger.sendCommand(method, params);
  const keyboard = async (key, windowsVirtualKeyCode) => {
    for (const type of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode,
        ...(key === ' ' && type === 'keyDown' ? { text: ' ' } : {}) });
    }
  };
  const elementCenter = (expression) => evaluate(`(() => {
    const rect = (${expression}).getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  const center = (selector) => elementCenter(`document.querySelector(${JSON.stringify(selector)})`);
  const selectByMouse = async (label) => {
    const point = await elementCenter(control(label));
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { ...point, type, button: 'left', clickCount: 1 });
    }
  };

  async function drag(source, target) {
    const from = await center(source);
    const to = await center(target);
    await send('Input.setInterceptDrags', { enabled: true });
    let listener;
    let timeout;
    try {
      const dragData = new Promise((resolve, reject) => {
        listener = (_event, method, params) => {
          if (method === 'Input.dragIntercepted') resolve(params.data);
        };
        contents.debugger.on('message', listener);
        timeout = setTimeout(() => reject(new Error('Chromium did not start a mouse drag')), 4000);
      });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y + 16, button: 'left', buttons: 1 });
      const data = await dragData;
      await send('Input.dispatchDragEvent', { type: 'dragEnter', ...to, data });
      await send('Input.dispatchDragEvent', { type: 'dragOver', ...to, data });
      await waitFor(`document.querySelector(${JSON.stringify(target)}).classList.contains('module-grid-target')`);
      await send('Input.dispatchDragEvent', { type: 'drop', ...to, data });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', buttons: 0, clickCount: 1 });
    } finally {
      clearTimeout(timeout);
      contents.debugger.off('message', listener);
      await send('Input.setInterceptDrags', { enabled: false });
    }
  }

  await window.loadURL('http://127.0.0.1:5181/index.html?view=layout');
  contents.debugger.attach('1.3');
  await waitFor("document.querySelector('.provider-codex .manual-reset-toolbar') && document.querySelector('.provider-deepseek')");
  await choose('Horizontal');
  await waitFor("!!document.querySelector('.module-list-horizontal')");
  assert.equal(await evaluate("new Set([...document.querySelectorAll('.module-slot')].map(slot => slot.offsetTop)).size"), 1);
  await evaluate("document.querySelector('.app-main').scrollLeft = 400");
  assert.ok(await evaluate("document.querySelector('.app-main').scrollLeft > 0"));
  await evaluate("document.querySelector('.app-main').scrollLeft = 0");
  await click('.module-list-horizontal .module-slot:first-child button[aria-label^="Move"][aria-label$="right"]');
  await waitFor("!!document.querySelector('.module-list-horizontal .module-slot:first-child .provider-antigravity')");
  await choose('Vertical');
  await waitFor("!!document.querySelector('.module-list .module-slot:first-child .provider-antigravity')");

  await choose('Grid');
  await waitFor(placement('antigravity', 0));
  window.setContentSize(380, 700);
  await waitFor("window.innerWidth === 380");
  assert.ok(await evaluate("document.querySelector('.app-main').scrollWidth > window.innerWidth"));
  assert.ok(await evaluate(`(() => {
    const toolbar = document.querySelector('.layout-options');
    const title = document.querySelector('.app-header h1');
    const buttons = [...toolbar.querySelectorAll('button')];
    return toolbar.getBoundingClientRect().top >= title.getBoundingClientRect().bottom
      && buttons.length === 9 && buttons.every(button => button.getBoundingClientRect().right <= innerWidth)
      && new Set(buttons.map(button => button.getBoundingClientRect().top)).size === 1;
  })()`));
  await selectByMouse('Compact');
  await waitFor(pressed('Compact'));
  await waitFor("document.querySelectorAll('.provider-codex .quota-compact [role=progressbar]').length === 2");
  assert.ok(await evaluate(metric('deepseek', 'Available balance')));
  assert.ok(await evaluate(metric('anthropic', 'Reported API spend')));
  assert.equal(await evaluate("document.querySelectorAll('.manual-reset-toolbar').length"), 0);
  assert.equal(await evaluate("document.querySelectorAll('.provider-antigravity .quota-compact').length"), 1);
  assert.ok(await evaluate(`(() => {
    const [week, session] = document.querySelectorAll('.provider-codex .quota-compact');
    const time = session.querySelector('.time-marker');
    return week.querySelector('[aria-label="Weekly"]')?.getAttribute('aria-valuenow') === '46'
      && session.querySelector('[aria-label="5-hour"]')?.getAttribute('aria-valuenow') === '18'
      && week.querySelector('.time-marker') && Math.abs(parseFloat(time.style.left) - 50) < 1
      && time.tabIndex === 0 && time.title.includes('quota window')
      && week.querySelector('.reset-expiry-marker.expiry-warn')?.title.includes('expires')
      && week.querySelector('.reset-expiry-marker.expiry-err')
      && !session.querySelector('.reset-expiry-marker') && !week.querySelector('.quota-summary');
  })()`));
  await click('.provider-codex .module-details-toggle');
  await waitFor("!!document.querySelector('.provider-codex .credits-list')");
  await evaluate(`{
    const select = document.querySelector('.provider-codex .manual-reset-toolbar select');
    select.value = 'banked';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }`);
  await waitFor("!!document.querySelector('.provider-codex .manual-reset-marker')");
  const plannedTime = await evaluate("parseFloat(document.querySelector('.provider-codex .quota-full [aria-label=Weekly]').closest('.bar').querySelector('.time-marker').style.left)");
  await evaluate(`(${control('Medium')}).focus()`);
  await keyboard(' ', 32);
  await waitFor(pressed('Medium'));
  await waitFor("document.querySelectorAll('.provider-codex .quota-medium .quota-summary-reset').length === 2");
  assert.ok(await evaluate("document.querySelector('.provider-codex .quota-summary-reset').textContent.includes('Reset')"));
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.provider-codex .quota-summary')).some(row => /budget/i.test(row.textContent))"));
  assert.equal(await evaluate("document.querySelectorAll('.provider-antigravity .quota-medium').length"), 2);
  assert.equal(await evaluate("document.querySelectorAll('.provider-codex .compact-metric').length"), 2);
  assert.equal(await evaluate("document.querySelectorAll('.provider-codex .manual-reset-toolbar, .provider-codex .credits-list').length"), 0);
  await choose('Full');
  await waitFor("!!document.querySelector('.provider-codex .credits-list')");
  await choose('Compact');
  await waitFor("!!document.querySelector('.provider-codex .quota-compact .manual-reset-marker')");
  const compactPlannedTime = await evaluate("parseFloat(document.querySelector('.provider-codex .quota-compact .time-marker').style.left)");
  assert.ok(Math.abs(compactPlannedTime - plannedTime) < 0.1);

  window.setContentSize(1360, 800);
  await waitFor("window.innerWidth === 1360");
  await evaluate("document.querySelector('[data-grid-grip=antigravity]').focus()");
  await keyboard('Enter', 13);
  await waitFor("document.querySelector('[data-grid-slot=\"0\"]').classList.contains('module-grid-target')");
  await keyboard('ArrowRight', 39);
  await keyboard('ArrowDown', 40);
  await keyboard('ArrowDown', 40);
  await waitFor("document.querySelector('[data-grid-slot=\"5\"]').classList.contains('module-grid-target')");
  await keyboard('Enter', 13);
  await waitFor(placement('antigravity', 5));
  assert.ok(await evaluate("document.querySelector('[data-grid-slot=\"0\"]').classList.contains('module-grid-empty')"));
  await waitFor("document.activeElement.dataset.gridGrip === 'antigravity'");
  await keyboard('Enter', 13);
  await keyboard('ArrowUp', 38);
  await keyboard('Escape', 27);
  assert.ok(await evaluate(placement('antigravity', 5)));
  await waitFor("!document.querySelector('.module-grid-target')");

  await drag('[data-grid-grip="cursor"]', '[data-grid-slot="0"]');
  await waitFor(placement('cursor', 0));
  await drag('[data-grid-grip="cursor"]', '[data-grid-slot="1"]');
  await waitFor(placement('cursor', 1));
  assert.ok(await evaluate(placement('codex', 0)));

  await choose('4');
  await waitFor("document.querySelector('.module-list-grid').dataset.columns === '4'");
  assert.ok(await evaluate(placement('antigravity', 5)));
  assert.ok(await evaluate("document.querySelector('.app-main').scrollWidth <= window.innerWidth"));
  await evaluate("window.originalSetSettings = window.codexAPI.setSettings; void (window.codexAPI.setSettings = async () => ({ ok: false }))");
  await choose('Horizontal');
  await waitFor("!!document.querySelector('.app-main > [role=alert]')");
  assert.ok(await evaluate(placement('antigravity', 5)));
  assert.ok(await evaluate(pressed('Grid')));
  await evaluate('void (window.codexAPI.setSettings = window.originalSetSettings)');
  await choose('Horizontal');
  await waitFor("!!document.querySelector('.module-list-horizontal') && !document.querySelector('.app-main > [role=alert]')");
  await choose('Grid');
  await waitFor(placement('antigravity', 5));

  await evaluate(`(async () => {
    const codex = await window.codexAPI.fetchUsage();
    window.codexAPI.fetchUsage = async () => ({ ...codex, session_window_available: false, weekly_reset_at: null });
    window.codexAPI.refreshProviders = async () => [{
      id: 'deepseek', state: 'ready', fetched_at: null, error: null, plan: null, windows: [], amounts: []
    }];
    document.querySelector('button[title="Refresh now"]').click();
  })()`);
  await waitFor(metric('deepseek', 'No measurements yet'));
  await waitFor("document.querySelectorAll('.provider-codex .quota-compact [role=progressbar]').length === 1");
  assert.equal(await evaluate("document.querySelectorAll('.provider-codex :is(.time-marker, .reset-expiry-marker, .manual-reset-marker)').length"), 0);
  console.log('Verified all three detail levels, quota markers and reset plans, missing readings, direct controls at narrow widths, grid moves and save failure recovery.');

  await click('button[title="Settings"]');
  await waitFor("!!document.querySelector('.settings-dialog:modal')");
  const settingsLayout = `(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
    const dialog = rect('.settings-dialog');
    const providers = rect('.provider-settings');
    const preferences = rect('.settings-preferences');
    const [first, second] = [...document.querySelectorAll('.provider-setting-card')].map(card => card.getBoundingClientRect());
    const content = document.querySelector('.settings-content');
    return {
      fits: dialog.left >= 0 && dialog.right <= innerWidth && dialog.top >= 0 && dialog.bottom <= innerHeight
        && content.scrollWidth === content.clientWidth,
      preferencesBesideProviders: preferences.left >= providers.right,
      cardsShareRow: first.top === second.top && first.right <= second.left,
    };
  })()`;
  assert.deepEqual(await evaluate(settingsLayout), { fits: true, preferencesBesideProviders: true, cardsShareRow: true });

  window.setContentSize(380, 500);
  await waitFor('innerWidth === 380 && innerHeight === 500');
  assert.deepEqual(await evaluate(settingsLayout), { fits: true, preferencesBesideProviders: false, cardsShareRow: false });
  assert.ok(await evaluate(`(() => {
    const content = document.querySelector('.settings-content');
    const heading = document.querySelector('.settings-header');
    const actions = document.querySelector('.settings-actions');
    const top = heading.getBoundingClientRect().top;
    const bottom = actions.getBoundingClientRect().bottom;
    content.scrollTop = content.scrollHeight;
    return content.scrollTop > 0 && heading.getBoundingClientRect().top === top
      && actions.getBoundingClientRect().bottom === bottom
      && document.querySelector('.settings-preferences').getBoundingClientRect().bottom < actions.getBoundingClientRect().top;
  })()`));
  assert.equal(await evaluate("document.querySelectorAll('.settings-dialog input[type=color]').length"), 12);
  await evaluate(`{
    const color = document.querySelector('input[aria-label="Border color for ChatGPT / Codex"]');
    color.value = '#ff8844';
    color.dispatchEvent(new Event('input', { bubbles: true }));
  }`);
  assert.equal(await evaluate('(async () => (await window.codexAPI.getSettings()).module_colors?.codex)()'), undefined);
  await evaluate("document.querySelector('input[aria-label=\"Border color for ChatGPT / Codex\"]').dispatchEvent(new Event('change', { bubbles: true }))");
  await waitFor("getComputedStyle(document.querySelector('.provider-codex')).borderRightColor === 'rgb(255, 136, 68)'");
  assert.equal(await evaluate('(async () => (await window.codexAPI.getSettings()).module_colors.codex)()'), '#ff8844');
  assert.ok(await evaluate(`(() => {
    const style = getComputedStyle(document.querySelector('.provider-codex'));
    return ['Top', 'Right', 'Bottom', 'Left'].every(side => style['border' + side + 'Color'] === 'rgb(255, 136, 68)' && style['border' + side + 'Width'] === '2px');
  })()`));
  await evaluate(`{
    const language = document.querySelector('.settings-preferences select');
    language.value = 'de';
    language.dispatchEvent(new Event('change', { bubbles: true }));
  }`);
  await waitFor("document.querySelector('#settings-title')?.textContent === 'Einstellungen'");
  await keyboard('Escape', 27);
  await waitFor("!document.querySelector('.settings-dialog[open]')");
  assert.equal(await evaluate('document.activeElement.title'), 'Einstellungen');
  console.log('Verified responsive settings, saved module colors, uniform borders, language changes and focus restoration.');

  await window.loadURL('http://127.0.0.1:5181/index.html?view=providers');
  await waitFor("document.querySelectorAll('.provider-card').length === 2");
  await evaluate(`window.codexAPI.fitWindow = (width, height) => new Promise(resolve => {
    window.fitRequest = { width, height, resolve };
  }); void 0`);
  window.setMinimumSize(380, 150);

  async function fit(width) {
    window.setContentSize(1000, 660);
    await waitFor('innerWidth === 1000 && innerHeight === 660');
    await click('button[title="Fit window to modules"]');
    await waitFor('window.fitRequest?.height === undefined && Boolean(window.fitRequest)');
    assert.equal(await evaluate('window.fitRequest.width'), width);
    const fittedWidth = fitDashboardWindow(window, width);
    await evaluate(`{ const request = window.fitRequest; delete window.fitRequest; request.resolve(${fittedWidth}); }`);
    await waitFor('Number.isInteger(window.fitRequest?.height)');
    const height = await evaluate('window.fitRequest.height');
    assert.ok(height < 660);
    fitDashboardWindow(window, width, height);
    await evaluate(`{ const request = window.fitRequest; delete window.fitRequest; request.resolve(${fittedWidth}); }`);
    await waitFor(`innerWidth === ${fittedWidth} && innerHeight === ${height}`);
    assert.ok(await evaluate(`(() => {
      const main = document.querySelector('.app-main');
      const end = document.querySelector('.module-list').getBoundingClientRect().bottom + parseFloat(getComputedStyle(main).paddingBottom);
      return main.scrollWidth === main.clientWidth && main.scrollHeight === main.clientHeight
        && Math.abs(main.getBoundingClientRect().bottom - end) < 1;
    })()`));
  }

  await choose('Compact');
  await waitFor(pressed('Compact'));
  await fit(1);
  await choose('Horizontal');
  await waitFor(pressed('Horizontal'));
  await fit(678);
  await choose('Grid');
  await waitFor(pressed('Grid'));
  await choose('4');
  await waitFor(pressed('4'));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.module-list-grid')).gridTemplateColumns.split(' ').length"), 2);
  await evaluate("document.querySelector('[data-grid-grip=antigravity]').focus()");
  await keyboard('Enter', 13);
  await keyboard('ArrowRight', 39);
  await keyboard('ArrowRight', 39);
  await keyboard('Enter', 13);
  await waitFor(placement('antigravity', 2));
  assert.ok(await evaluate("!document.querySelector('[data-grid-slot=\"0\"]')"));
  await fit(678);
  console.log('Verified fitted window dimensions without scrolling in vertical, horizontal and grid layouts.');
}

async function verifyWindowState() {
  const directory = mkdtempSync(join(tmpdir(), 'codextracker-window-test-'));
  const stateFile = join(directory, 'window-state.json');
  const workArea = screen.getPrimaryDisplay().workArea;
  const bounds = { x: workArea.x + 70, y: workArea.y + 55, width: 520, height: 280 };
  const options = { show: false, skipTaskbar: true, opacity: 0 };
  const windows = [];

  async function close(window) {
    const closed = once(window, 'closed');
    window.close();
    await closed;
  }

  try {
    assert.equal(loadWindowState(stateFile), undefined);
    const original = new BrowserWindow(options);
    windows.push(original);
    trackWindowState(original, stateFile);
    original.setBounds({ ...bounds, width: 600 });
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.deepEqual(loadWindowState(stateFile)?.bounds, { ...bounds, width: 600 });
    original.setBounds(bounds);
    await close(original);

    const saved = loadWindowState(stateFile);
    assert.deepEqual(saved?.bounds, bounds);
    assert.equal(saved.maximized, false);
    const restored = new BrowserWindow({ ...options, ...saved.bounds });
    windows.push(restored);
    restoreWindowBounds(restored, saved);
    assert.deepEqual(restored.getBounds(), bounds);
    trackWindowState(restored, stateFile);
    restored.showInactive();
    restored.maximize();
    assert.equal(restored.isMaximized(), true);
    await close(restored);
    assert.deepEqual(loadWindowState(stateFile), { ...saved, maximized: true });

    writeFileSync(stateFile, JSON.stringify({ bounds: { ...bounds, x: 99999, y: 99999 }, maximized: false }));
    const recovered = loadWindowState(stateFile).bounds;
    assert.ok(screen.getAllDisplays().some(({ workArea }) => recovered.x >= workArea.x && recovered.y >= workArea.y
      && recovered.x + recovered.width <= workArea.x + workArea.width && recovered.y + recovered.height <= workArea.y + workArea.height));
    writeFileSync(stateFile, 'invalid json');
    assert.equal(loadWindowState(stateFile), undefined);
    console.log('Verified persistent window size and position, immediate close, maximized state and recovery from missing monitors.');
  } finally {
    windows.filter(window => !window.isDestroyed()).forEach(window => window.destroy());
    rmSync(stateFile, { force: true });
    rmdirSync(directory);
  }
}

app.whenReady().then(async () => {
  const server = await startPreview();
  const window = new BrowserWindow({ show: false, width: 900, height: 800, webPreferences: { backgroundThrottling: false } });
  try {
    await verifyDashboard(window);
    await verifyWindowState();
  }
  finally {
    window.destroy();
    server.close();
  }
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
