const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync, rmdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { app, BrowserWindow, screen } = require('electron');
const { readWindowPixels, setWindowPixels } = require('../dist-main/main/window-pixels.js');
const { loadWindowState, restoreWindowBounds, trackWindowState } = require('../dist-main/main/window-state.js');

app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

async function close(window) {
  const closed = once(window, 'closed');
  window.close();
  await closed;
}

app.whenReady().then(async () => {
  if (process.platform !== 'win32') return app.quit();
  const directory = mkdtempSync(join(tmpdir(), 'codextracker-pixels-test-'));
  const file = join(directory, 'window-state.json');
  const display = screen.getAllDisplays().find(display => display.scaleFactor === 1.5) ?? screen.getPrimaryDisplay();
  const options = { show: false, skipTaskbar: true, opacity: 0 };
  let window;

  try {
    window = new BrowserWindow({ ...options, x: display.workArea.x + 120, y: display.workArea.y + 120, width: 520, height: 300 });
    const physical = readWindowPixels(window);
    assert.ok(physical, 'The native Windows position is available');
    // At 150%, adjacent physical sizes can share a single logical size.
    assert.equal(setWindowPixels(window, { ...physical, width: physical.width + 1, height: physical.height - 1 }), true);
    const original = readWindowPixels(window);
    assert.equal(original.width, physical.width + 1);
    assert.equal(original.height, physical.height - 1);
    trackWindowState(window, file);
    await close(window);

    for (let attempt = 0; attempt < 3; attempt++) {
      const state = loadWindowState(file);
      assert.deepEqual(state?.pixels?.bounds, original);
      window = new BrowserWindow({ ...options, ...state.bounds });
      restoreWindowBounds(window, state);
      trackWindowState(window, file);
      window.showInactive();
      restoreWindowBounds(window, state);
      assert.deepEqual(readWindowPixels(window), original);
      await close(window);
    }

    const normal = loadWindowState(file);
    window = new BrowserWindow({ ...options, ...normal.bounds });
    restoreWindowBounds(window, normal);
    trackWindowState(window, file);
    window.showInactive();
    window.maximize();
    const maximizedPixels = readWindowPixels(window);
    await close(window);

    const saved = loadWindowState(file);
    assert.equal(saved.maximized, true);
    assert.deepEqual(saved.pixels?.bounds, original);
    window = new BrowserWindow({ ...options, ...saved.bounds });
    restoreWindowBounds(window, saved);
    window.maximize();
    assert.deepEqual(readWindowPixels(window), maximizedPixels);
    await close(window);

    writeFileSync(file, JSON.stringify({ ...saved, pixels: { ...saved.pixels, scaleFactor: saved.pixels.scaleFactor + 0.25 } }));
    assert.equal(loadWindowState(file)?.pixels, undefined);
    console.log(`Verified exact physical bounds across three opens at ${display.scaleFactor * 100}% scaling and fallback after a DPI change.`);
  } finally {
    if (window && !window.isDestroyed()) window.destroy();
    rmSync(file, { force: true });
    rmdirSync(directory);
  }
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
