const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync, rmdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { app, BrowserWindow, screen } = require('electron');
const { startPreview } = require('../scripts/screenshots/preview.cjs');
const { MODULE_IDS } = require('../dist-main/shared/modules.js');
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
        ...(type === 'keyDown' && (key === ' ' || key === 'Enter') ? { text: key === 'Enter' ? '\r' : ' ' } : {}) });
    }
  };
  const elementCenter = (expression) => evaluate(`(() => {
    const rect = (${expression}).getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  const center = (selector) => elementCenter(`document.querySelector(${JSON.stringify(selector)})`);
  const clickAt = async (point) => {
    await send('Input.dispatchMouseEvent', { ...point, type: 'mouseMoved' });
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { ...point, type, button: 'left', clickCount: 1 });
    }
  };

  const selectByMouse = async (label) => clickAt(await elementCenter(control(label)));

  async function drag(source, target) {
    const from = await center(source);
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
      await waitFor(`!!document.querySelector(${JSON.stringify(target)})`);
      const to = await center(target);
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
  await waitFor("document.querySelector('.module-list-horizontal') && getComputedStyle(document.querySelector('.module-list-horizontal')).display === 'grid'");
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
  const settingsFits = `(() => {
    const dialog = document.querySelector('.settings-dialog');
    const box = dialog.getBoundingClientRect();
    const fits = element => !element.clientWidth || element.scrollWidth <= element.clientWidth + 1;
    return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight
      && [...dialog.querySelectorAll('.settings-header,.settings-nav,.settings-content,.provider-directory,.provider-detail,.settings-page,.settings-rule')].every(fits);
  })()`;
  const page = name => click('[data-page="' + name + '"]');
  const selectProvider = id => click('[data-provider="' + id + '"]');
  const setField = async (selector, value) => evaluate(`{
    const input = document.querySelector(${JSON.stringify(selector)});
    input.focus();
    if (input.tagName === 'SELECT') input.value = ${JSON.stringify(value)};
    else Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }`);
  const saved = expression => `(async () => { const settings = await window.codexAPI.getSettings(); return ${expression}; })()`;
  const setupDone = "!!document.querySelector('.provider-form:enabled .credential-management')";
  assert.ok(await evaluate(settingsFits));
  assert.equal(await evaluate("document.querySelectorAll('.settings-nav button').length"), 4);
  assert.equal(await evaluate("document.querySelectorAll('[data-provider]').length"), MODULE_IDS.length);
  assert.ok(await evaluate(`document.querySelector('.provider-directory').getBoundingClientRect().right
    <= document.querySelector('.provider-detail').getBoundingClientRect().left`));
  assert.ok(await evaluate("!!document.querySelector('[data-detail-id=codex]')"));
  await setField('.provider-search input', 'unknown.example');
  await waitFor("!document.querySelector('[data-detail-id]') && !!document.querySelector('.provider-directory [role=status]')");
  await setField('.provider-search input', 'open router');
  await waitFor("!!document.querySelector('[data-detail-id=openrouter] input[type=password]')");
  assert.equal(await evaluate("document.querySelectorAll('[data-provider]').length"), 1);
  await keyboard('Enter', 13);
  await waitFor("document.activeElement.type === 'password'");
  await setField('.provider-search input', '');
  await selectProvider('minimax');
  await setField('.credential-form input', 'dummy-regional-value');
  await setField('.provider-form select', 'china');
  await waitFor(saved("settings.providers.find(p => p.id === 'minimax')?.region === 'china'"));
  await waitFor("document.querySelector('.credential-form input:enabled')?.value === ''");
  assert.ok(await evaluate(saved("!settings.providers.find(p => p.id === 'minimax').enabled")));
  await selectProvider('codex');
  await click('.credential-management .settings-danger');
  assert.ok(await evaluate("!!document.querySelector('.credential-management .provider-actions button:not(.settings-danger)')"));
  await click('.credential-management .provider-actions button:not(.settings-danger)');
  assert.ok(await evaluate("!!document.querySelector('.provider-codex .quota-compact')"));
  window.setContentSize(380, 150);
  await waitFor('innerWidth === 380 && innerHeight === 150');
  assert.ok(await evaluate(settingsFits));
  assert.ok(await evaluate(`(() => {
    const pane = document.querySelector('.provider-detail');
    pane.scrollTop = pane.scrollHeight;
    return pane.scrollTop > 0 && pane.clientHeight >= 90 && document.querySelector('.settings-close').getBoundingClientRect().left
      > document.querySelector('[data-page=general]').getBoundingClientRect().right;
  })()`));

  window.setContentSize(380, 500);
  await waitFor('innerWidth === 380 && innerHeight === 500');
  assert.ok(await evaluate(settingsFits));
  await click('.provider-back');
  await waitFor("document.activeElement.dataset.provider === 'codex'");
  assert.ok(await evaluate(`(() => {
    const list = document.querySelector('.provider-directory');
    const top = document.querySelector('.settings-nav').getBoundingClientRect().top;
    list.scrollTop = list.scrollHeight;
    return list.scrollTop > 0 && document.querySelector('.settings-nav').getBoundingClientRect().top === top
      && document.querySelector('.provider-search').getBoundingClientRect().top >= top;
  })()`));
  await page('display');
  assert.ok(await evaluate(settingsFits));
  await click('.settings-page .layout-group:nth-of-type(2) button:first-child');
  await waitFor(saved("settings.dashboard.grid_columns === 2"));
  assert.ok(await evaluate(placement('antigravity', 5)));
  await click('.settings-page .layout-group:nth-of-type(2) button:last-child');
  await waitFor(saved("settings.dashboard.grid_columns === 4"));
  assert.ok(await evaluate("!document.querySelector('.settings-page input[type=color]')"));
  await page('providers');
  await selectProvider('codex');
  await waitFor("document.querySelector('.provider-form input[type=color]')?.offsetWidth > 0");
  const codexColor = '.provider-form input[aria-label="Border color for ChatGPT / Codex"]';
  await setField(codexColor, '#ff8844');
  assert.equal(await evaluate(saved('settings.module_colors?.codex')), undefined);
  await evaluate(`document.querySelector('${codexColor}').dispatchEvent(new Event('change', { bubbles: true }))`);
  await waitFor("getComputedStyle(document.querySelector('.provider-codex')).borderRightColor === 'rgb(255, 136, 68)'");
  assert.equal(await evaluate(saved('settings.module_colors.codex')), '#ff8844');
  assert.ok(await evaluate(`(() => {
    const style = getComputedStyle(document.querySelector('.provider-codex'));
    return ['Top', 'Right', 'Bottom', 'Left'].every(side => style['border' + side + 'Color'] === 'rgb(255, 136, 68)' && style['border' + side + 'Width'] === '2px');
  })()`));
  await click('.provider-back');
  await selectProvider('venice');
  const veniceColor = '.provider-form input[aria-label="Border color for Venice AI"]';
  await setField(veniceColor, '#22bbff');
  await evaluate(`document.querySelector('${veniceColor}').dispatchEvent(new Event('change', { bubbles: true }))`);
  await waitFor(saved("settings.module_colors.venice === '#22bbff' && !settings.providers.some(p => p.id === 'venice' && p.enabled)"));
  assert.ok(await evaluate(settingsFits));
  await click('.provider-back');
  await selectProvider('codex');
  await waitFor(`document.querySelector('${codexColor}')?.value === '#ff8844'`);
  await click('.color-row button');
  await waitFor(saved("!settings.module_colors.codex"));
  assert.ok(await evaluate(saved("settings.module_colors.venice === '#22bbff'")));
  await waitFor(`document.querySelector('${codexColor}').value === '#10a37f'`);
  await click('.provider-back');

  await page('general');
  assert.ok(await evaluate(settingsFits));
  await setField('.number-setting input', '1');
  assert.equal(await evaluate(saved('settings.refresh_seconds')), 60);
  await setField('.number-setting input', '120');
  await waitFor("document.querySelector('.number-setting input:focus:valid')?.value === '120' && !!document.querySelector('.number-setting button:enabled')");
  await keyboard('Enter', 13);
  await waitFor(saved('settings.refresh_seconds === 120'));
  await setField('[name=language]', 'de');
  await waitFor("document.querySelector('#settings-title')?.textContent === 'Einstellungen'");
  assert.equal(await evaluate("document.querySelector('.app-footer span:last-child').textContent"), 'v' + require('../package.json').version);

  await page('notifications');
  await click('.settings-page .settings-switch');
  await waitFor(saved('settings.notifications.enabled'));
  await click('.settings-add');
  await waitFor(saved('settings.notifications.rules.length === 1'));
  await setField('.settings-rule select', 'credits');
  await waitFor("document.querySelector('.settings-rule .number-setting span')?.textContent === 'Credits'");
  await setField('.settings-rule input[type=number]', '15');
  assert.ok(await evaluate(settingsFits));
  await click('.settings-rule button[type=submit]');
  await waitFor(saved('settings.notifications.rules[0].threshold === 15'));
  await click('.settings-remove');
  await waitFor(saved('settings.notifications.rules.length === 0'));
  await page('providers');
  await selectProvider('xai');
  await setField('.provider-team input', 'example-team_12');
  await click('.provider-team button');
  await waitFor(saved("settings.providers.find(p => p.id === 'xai')?.team_id === 'example-team_12'"));
  await click('.provider-back');

  for (const [id, hint] of [['venice', 'Inference Only'], ['openrouter', 'API-Schlüssel']]) {
    await selectProvider(id);
    await waitFor(`!!document.querySelector('[data-detail-id=${id}] input[type=password]:enabled')`);
    assert.ok(await evaluate("!!document.querySelector('.provider-form input[aria-label^=\"Rahmenfarbe für\"]')"));
    assert.ok(await evaluate(settingsFits));
    assert.ok(await evaluate(`document.querySelector('.provider-form').textContent.includes('${hint}')`));
    await setField('.credential-form input', 'dummy-key-' + id);
    await click('.credential-form button[type=submit]');
    await waitFor(setupDone);
    assert.ok(await evaluate(saved(`settings.providers.some(p => p.id === '${id}' && p.enabled)`)));
    assert.ok(await evaluate(saved("!JSON.stringify(settings).includes('dummy-')")));
    await click('.credential-management .settings-danger');
    assert.ok(await evaluate("!!document.querySelector('.credential-management .provider-actions button:not(.settings-danger)')"));
    await click('.credential-management .provider-actions button:not(.settings-danger)');
    await click('.credential-management button:not(.settings-danger)');
    assert.equal(await evaluate("document.querySelector('.credential-form input').value"), '');
    await click('.credential-form button[type=button]');
    await click('.provider-enable input');
    await waitFor(saved(`settings.providers.some(p => p.id === '${id}' && !p.enabled)`));
    await waitFor(setupDone);
    await click('.provider-enable input');
    await waitFor(saved(`settings.providers.some(p => p.id === '${id}' && p.enabled)`));
    await waitFor(setupDone);
    await keyboard('Escape', 27);
    await waitFor(`document.activeElement.dataset.provider === '${id}'`);
  }
  await keyboard('Escape', 27);
  await waitFor("!document.querySelector('.settings-dialog[open]')");
  assert.equal(await evaluate('document.activeElement.title'), 'Einstellungen');
  console.log('Verified responsive settings, provider search, keyboard navigation, regional credentials, activation, colors, language, interval and rules.');

  await waitFor(metric('venice', 'Prepaid-Guthaben'));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.provider-venice')).borderTopColor"), 'rgb(34, 187, 255)');
  assert.ok(await evaluate(metric('venice', '234,56 Credits')));
  assert.ok(await evaluate(metric('venice', '12,3456')));
  await click('.provider-venice .module-details-toggle');
  await waitFor("document.querySelectorAll('.provider-venice .provider-amounts dd').length === 3");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.provider-venice dt')].map(node => node.textContent)"),
    ['Prepaid-Guthaben', 'Abo-Guthaben', 'Tagesguthaben']);
  assert.ok(await evaluate("document.querySelector('.provider-venice').textContent.includes('375 Credits')"));
  assert.ok(await evaluate("document.querySelector('.provider-venice').textContent.includes('1,023 DIEM')"));
  await waitFor(metric('openrouter', '74,75'));
  assert.ok(!await evaluate(metric('openrouter', 'Credits')));
  await click('.provider-openrouter .module-details-toggle');
  await waitFor("document.querySelector('.provider-openrouter')?.textContent.includes('8,75')");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.provider-openrouter dt')].map(node => node.textContent)"),
    ['Prepaid-Guthaben', 'Bonusguthaben']);
  await window.loadURL('http://127.0.0.1:5181/stats.html?view=api');
  await waitFor("!!document.querySelector('option[value=\"venice:global\"]')");
  await evaluate(`{
    const module = document.querySelector('.stats-selectors select');
    module.value = 'venice:global';
    module.dispatchEvent(new Event('change', { bubbles: true }));
  }`);
  await waitFor("document.querySelector('.stat-card')?.textContent.includes('1,234.56 Credits')");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.stats-selectors label:last-child option')].map(node => node.textContent)"),
    ['Prepaid balance · USD', 'Plan balance · USD', 'Daily balance · DIEM']);
  console.log('Verified Venice setup, German balances, credit conversion and separate statistics.');
  await evaluate(`{
    const module = document.querySelector('.stats-selectors select');
    module.value = 'openrouter:global';
    module.dispatchEvent(new Event('change', { bubbles: true }));
  }`);
  await waitFor("document.querySelector('.stat-card')?.textContent.includes('74.75')");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.stats-selectors label:last-child option')].map(node => node.textContent)"),
    ['Prepaid balance · USD', 'Active grants · USD']);
  console.log('Verified OpenRouter credentials form, prepaid balance and separate grants in both views.');

  window.setContentSize(1000, 350);
  await window.loadURL('http://127.0.0.1:5181/index.html?view=arrange');
  await waitFor(placement('minimax', 4));
  const columnCount = "getComputedStyle(document.querySelector('.module-list-grid')).gridTemplateColumns.split(' ').length";
  assert.equal(await evaluate(columnCount), 3);
  assert.ok(await evaluate("document.querySelector('.app-main').scrollWidth <= window.innerWidth"));
  const checkStacks = async () => assert.ok(await evaluate(`(() => {
    const rect = id => document.querySelector('.provider-' + id).getBoundingClientRect();
    return Math.abs(rect('codex').top - rect('venice').bottom - 10) < 1
      && Math.abs(rect('minimax').top - rect('antigravity').bottom - 10) < 1
      && rect('codex').top !== rect('minimax').top;
  })()`), 'each module follows the previous one in its own column');
  await checkStacks();
  const rightColumn = await center('.provider-minimax');
  await click('.provider-venice .module-details-toggle');
  await waitFor("!!document.querySelector('.provider-venice .provider-amounts')");
  await checkStacks();
  assert.deepEqual(await center('.provider-minimax'), rightColumn);
  await click('.provider-venice .module-details-toggle');
  await waitFor(metric('venice', 'Prepaid-Guthaben'));
  const before = await center('.provider-antigravity');
  await clickAt(await center('[data-grid-grip=codex]'));
  await waitFor("!!document.querySelector('[data-grid-slot=\"2\"] .module-grid-destination')");
  assert.deepEqual(await center('.provider-antigravity'), before, 'starting a move must not shift the columns');
  await clickAt(await center('[data-grid-slot="2"]'));
  await waitFor(placement('codex', 2));
  await clickAt(await center('[data-grid-grip=venice]'));
  await waitFor("!!document.querySelector('.module-grid-destination')");
  await clickAt(await center('.provider-minimax'));
  await waitFor(placement('minimax', 0));
  assert.ok(await evaluate(placement('venice', 4)));
  await drag('.provider-minimax h3', '[data-grid-slot="3"]');
  await waitFor(placement('minimax', 3));
  assert.equal(await evaluate(columnCount), 3);
  await click('.grid-pack');
  await waitFor(placement('antigravity', 0));
  assert.ok(await evaluate(placement('venice', 3)));
  assert.deepEqual(await evaluate('window.codexAPI.getSettings().then(s => s.dashboard.grid_slots)'),
    ['antigravity', 'codex', 'minimax', 'venice']);
  assert.ok(await evaluate("!document.querySelector('.grid-pack')"));
  console.log('Verified stable three-column grid with vacant tracks, click placement, swapping, title drag and closing gaps.');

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
  assert.equal(await evaluate(columnCount), 4);
  await evaluate("document.querySelector('[data-grid-grip=antigravity]').focus()");
  await keyboard('Enter', 13);
  await keyboard('ArrowRight', 39);
  await keyboard('ArrowRight', 39);
  await keyboard('Enter', 13);
  await waitFor(placement('antigravity', 2));
  assert.ok(await evaluate("document.querySelector('[data-grid-slot=\"0\"]').classList.contains('module-grid-empty')"));
  await fit(1328);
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
