import { PROVIDER_IDS, type ProviderId } from './providers.js';
import type { Settings } from './types.js';

export type ModuleId = 'codex' | ProviderId;
export const MODULE_IDS: readonly ModuleId[] = ['codex', ...PROVIDER_IDS];
export const DEFAULT_MODULE_COLORS: Readonly<Record<ModuleId, string>> = {
  codex: '#10a37f',
  antigravity: '#60a5fa',
  claude: '#d89c79',
  cursor: '#a1a1aa',
  grok: '#a1a1aa',
  minimax: '#a78bfa',
  zai: '#a78bfa',
  kimi: '#a78bfa',
  deepseek: '#60a5fa',
  moonshot: '#a78bfa',
  xai: '#a1a1aa',
  anthropic: '#d89c79',
  venice: '#2dd4bf',
  openrouter: '#94a3ff',
};

export const MODULE_LAYOUTS = ['vertical', 'horizontal', 'grid'] as const;
export const MODULE_DENSITIES = ['full', 'medium', 'compact'] as const;
export const GRID_COLUMNS = [2, 3, 4] as const;
export const MAX_GRID_SLOTS = MODULE_IDS.length * 4;

export type ModuleLayout = typeof MODULE_LAYOUTS[number];
export type ModuleDensity = typeof MODULE_DENSITIES[number];
export type GridColumns = typeof GRID_COLUMNS[number];
export type GridSlot = ModuleId | null;

export interface DashboardSettings {
  layout: ModuleLayout;
  grid_columns: GridColumns;
  grid_slots: readonly GridSlot[];
  density: ModuleDensity;
}

export const DEFAULT_DASHBOARD: DashboardSettings = {
  layout: 'vertical', grid_columns: 2, grid_slots: [], density: 'full',
};

/** Keep saved positions, including disabled modules, and append newly added modules. */
export function moduleOrder(saved: readonly ModuleId[] = []): ModuleId[] {
  return [...new Set([...saved, ...MODULE_IDS])];
}

/** Move to another visible module's position without losing hidden modules. */
export function moveModule(order: readonly ModuleId[], source: ModuleId, target: ModuleId): ModuleId[] {
  const next = moduleOrder(order);
  const from = next.indexOf(source);
  const to = next.indexOf(target);
  if (from === to) return next;
  next.splice(from, 1);
  next.splice(to, 0, source);
  return next;
}

function enabledModules(settings: Settings) {
  const enabled = new Set<ModuleId>(settings.providers.filter((provider) => provider.enabled).map((provider) => provider.id));
  if (settings.codex_enabled) enabled.add('codex');
  return enabled;
}

/** Fill internal gaps in reading order on request. Leave the saved layout alone otherwise. */
export function packedGrid(settings: Settings): readonly GridSlot[] {
  const { grid_slots: slots } = settings.dashboard;
  const enabled = enabledModules(settings);
  const packed = slots.filter((id) => id !== null && enabled.has(id));
  if (packed.every((id, index) => id === slots[index])) return slots;
  // Keep paused modules assigned behind the visible ones for when tracking resumes.
  return [...packed, ...slots.filter((id) => id !== null && !enabled.has(id))];
}

/** Place enabled modules while retaining previously assigned positions. */
export function withDashboardGrid(settings: Settings): Settings {
  const { dashboard } = settings;
  if (dashboard.layout !== 'grid' && !dashboard.grid_slots.length) return settings;
  const enabled = enabledModules(settings);
  const slots = [...dashboard.grid_slots];
  for (const id of moduleOrder(settings.module_order)) {
    if (!enabled.has(id) || slots.includes(id)) continue;
    const empty = slots.indexOf(null);
    if (empty === -1) slots.push(id);
    else slots[empty] = id;
  }
  return { ...settings, dashboard: { ...dashboard, grid_slots: slots } };
}

export function moveGridModule(slots: readonly GridSlot[], source: ModuleId, target: number): readonly GridSlot[] {
  const from = slots.indexOf(source);
  if (from === -1 || from === target || !Number.isInteger(target) || target < 0 || target >= MAX_GRID_SLOTS) return slots;

  const next = Array.from({ length: Math.max(slots.length, target + 1) }, (_, index) => slots[index] ?? null);
  next[from] = next[target];
  next[target] = source;
  while (next.at(-1) === null) next.pop();
  return next;
}
