const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_DASHBOARD, MAX_GRID_SLOTS, MODULE_IDS, moduleOrder, moveModule, moveGridModule, packedGrid } = require('../dist-main/shared/modules.js');
const { validateSettings } = require('../dist-main/main/security.js');

const settings = (order) => ({
  module_order: order, providers: [], codex_enabled: true, refresh_seconds: 60,
  history_days: 30, language: 'de', notifications: { enabled: false, rules: [] },
});

test('legacy settings keep the default module order; partial orders append missing modules', () => {
  assert.deepEqual(validateSettings(settings(undefined)).module_order, MODULE_IDS);
  const order = validateSettings(settings(['deepseek', 'antigravity', 'codex'])).module_order;
  assert.deepEqual(order.slice(0, 3), ['deepseek', 'antigravity', 'codex']);
  assert.equal(order.length, MODULE_IDS.length);
  assert.equal(new Set(order).size, MODULE_IDS.length);
  assert.deepEqual(moduleOrder(order), order);
});

test('moving visible modules works in both directions, across categories and past disabled modules', () => {
  const initial = moduleOrder();
  const moved = moveModule(initial, 'codex', 'deepseek');
  assert.ok(moved.indexOf('deepseek') < moved.indexOf('codex'));
  assert.deepEqual(moved.filter((id) => id !== 'codex'), initial.filter((id) => id !== 'codex'));
  assert.deepEqual(moveModule(moved, 'codex', 'antigravity'), initial);
  assert.deepEqual(moveModule(initial, 'codex', 'codex'), initial);
  assert.deepEqual(initial, MODULE_IDS, 'the original settings are not mutated');
});

test('invalid persisted module orders are rejected at the IPC boundary', () => {
  for (const order of [null, 'codex', {}, ['codex', 'codex'], ['unknown'], [1], ['__proto__']]) {
    assert.throws(() => validateSettings(settings(order)), /module order/);
  }
});

test('the first grid follows the saved order and places only enabled modules', () => {
  const first = validateSettings({
    ...settings(['deepseek', 'codex', 'antigravity']),
    providers: [{ id: 'deepseek', enabled: true }, { id: 'antigravity', enabled: false }],
    dashboard: { ...DEFAULT_DASHBOARD, layout: 'grid' },
  });
  assert.deepEqual(first.dashboard.grid_slots, ['deepseek', 'codex']);

  const disabled = validateSettings({ ...first, codex_enabled: false });
  assert.deepEqual(disabled.dashboard.grid_slots, first.dashboard.grid_slots);
  const reused = moveGridModule(disabled.dashboard.grid_slots, 'deepseek', 1);
  assert.deepEqual(reused, ['codex', 'deepseek']);
  const reenabled = validateSettings({
    ...disabled, codex_enabled: true,
    dashboard: { ...disabled.dashboard, grid_slots: reused },
  });
  assert.deepEqual(reenabled.dashboard.grid_slots, reused);
});

test('moving to a vacant cell leaves a gap; moving to an occupied cell swaps positions', () => {
  const start = ['codex', 'antigravity', 'deepseek'];
  const moved = moveGridModule(start, 'codex', 5);
  assert.deepEqual(moved, [null, 'antigravity', 'deepseek', null, null, 'codex']);
  assert.deepEqual(moveGridModule(moved, 'codex', 2), [null, 'antigravity', 'codex', null, null, 'deepseek']);
  assert.deepEqual(moveGridModule(moved, 'codex', 0), start);
  assert.strictEqual(moveGridModule(start, 'codex', 0), start);
  assert.strictEqual(moveGridModule(start, 'codex', MAX_GRID_SLOTS), start);
  assert.strictEqual(moveGridModule(start, 'codex', 0.5), start);
});

test('closing grid gaps keeps reading order, preserves disabled modules and survives a reload', () => {
  const slots = ['venice', 'antigravity', null, 'codex', 'minimax', null, 'deepseek'];
  const current = validateSettings({
    ...settings(), providers: ['venice', 'antigravity', 'minimax'].map(id => ({ id, enabled: true })),
    dashboard: { ...DEFAULT_DASHBOARD, layout: 'grid', grid_columns: 3, grid_slots: slots },
  });
  const packed = packedGrid(current);
  assert.deepEqual(packed, ['venice', 'antigravity', 'codex', 'minimax', 'deepseek']);
  assert.deepEqual(current.dashboard.grid_slots, slots);
  const restored = validateSettings({ ...current, dashboard: { ...current.dashboard, grid_slots: packed } });
  assert.deepEqual(restored.dashboard.grid_slots, packed);
  assert.strictEqual(packedGrid(restored), restored.dashboard.grid_slots);
});

test('invalid dashboard modes, columns and grid slots are rejected', () => {
  const invalid = [
    { layout: 'other' }, { grid_columns: 1 }, { grid_columns: '2' }, { compact: 'true' }, { density: 'other' }, { density: null },
    { grid_slots: ['codex', null, 'codex'] }, { grid_slots: ['unknown'] },
    { grid_slots: Array(MAX_GRID_SLOTS + 1).fill(null) }, { grid_slots: Array(1) },
  ];
  for (const patch of invalid) {
    assert.throws(() => validateSettings({ ...settings(), dashboard: { ...DEFAULT_DASHBOARD, ...patch } }), /dashboard/);
  }
});
