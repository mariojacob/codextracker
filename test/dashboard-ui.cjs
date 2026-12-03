const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const { startPreview } = require('../scripts/screenshots/preview.cjs');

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
}

app.whenReady().then(async () => {
  const server = await startPreview();
  const window = new BrowserWindow({ show: false, width: 900, height: 800, webPreferences: { backgroundThrottling: false } });
  try { await verifyDashboard(window); }
  finally {
    window.destroy();
    server.close();
  }
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
