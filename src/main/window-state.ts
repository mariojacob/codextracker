import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { screen, type BrowserWindow, type Rectangle } from 'electron';
import { readWindowPixels, setWindowPixels } from './window-pixels.js';

interface PhysicalPlacement {
  bounds: Rectangle;
  displayBounds: Rectangle;
  scaleFactor: number;
}

interface WindowState {
  bounds: Rectangle;
  maximized: boolean;
  pixels?: PhysicalPlacement;
}

const axes = ['x', 'y', 'width', 'height'] as const;
const sameBounds = (left: Rectangle, right: Rectangle) => axes.every((axis) => left[axis] === right[axis]);

function isValidBounds(bounds: unknown): bounds is Rectangle {
  if (!bounds || typeof bounds !== 'object') return false;
  const { x, y, width, height } = bounds as Rectangle;
  return [x, y, width, height].every((value) => Number.isInteger(value) && Math.abs(value) <= 100000)
    && width > 0 && height > 0;
}

export function loadWindowState(file: string): WindowState | undefined {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<WindowState>;
    if (!isValidBounds(saved?.bounds) || typeof saved.maximized !== 'boolean') return;

    const { maximized } = saved;
    const { x, y, width: savedWidth, height: savedHeight } = saved.bounds;
    const bounds = { x, y, width: savedWidth, height: savedHeight };
    // Keep saved coordinates when enough of the title bar is still reachable.
    const reachable = screen.getAllDisplays().some(({ workArea }) => {
      const visibleWidth = Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x);
      const visibleTitleHeight = Math.min(bounds.y + 48, workArea.y + workArea.height) - Math.max(bounds.y, workArea.y);
      return visibleWidth >= 96 && visibleTitleHeight >= 24;
    });
    if (reachable) {
      const pixels = saved.pixels;
      if (process.platform === 'win32' && isValidBounds(pixels?.bounds) && isValidBounds(pixels.displayBounds)) {
        const display = screen.getDisplayMatching(bounds);
        const logical = screen.screenToDipRect(null, pixels.bounds);
        if (pixels.scaleFactor === display.scaleFactor && sameBounds(pixels.displayBounds, display.bounds)
          && axes.every((axis) => Math.abs(logical[axis] - bounds[axis]) <= 4)) {
          return { bounds, maximized, pixels };
        }
      }
      return { bounds, maximized };
    }

    const { workArea } = screen.getDisplayMatching(bounds);
    const width = Math.min(bounds.width, workArea.width);
    const height = Math.min(bounds.height, workArea.height);
    return { maximized, bounds: {
      x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width)),
      y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height)),
      width,
      height,
    } };
  } catch {
    return undefined;
  }
}

export function restoreWindowBounds(window: BrowserWindow, { bounds, pixels }: WindowState): void {
  if (pixels) {
    const current = readWindowPixels(window);
    if (current && (sameBounds(current, pixels.bounds) || setWindowPixels(window, pixels.bounds))) return;
  }

  window.setBounds(bounds);
  const actual = window.getBounds();
  if (sameBounds(actual, bounds)) return;

  // Windows can round outward when converting between logical and physical pixels.
  const corrected = { ...bounds };
  for (const axis of axes) {
    const difference = bounds[axis] - actual[axis];
    if (Math.abs(difference) <= 2) corrected[axis] += difference;
  }
  if (axes.some((axis) => corrected[axis] !== bounds[axis])) window.setBounds(corrected);
}

export function trackWindowState(window: BrowserWindow, file: string): void {
  let state: WindowState | undefined;
  let lastSaved = '';
  let timer: ReturnType<typeof setTimeout> | undefined;

  function capture() {
    if (window.isMinimized()) return;
    const maximized = window.isMaximized();
    if (maximized || window.isFullScreen()) {
      const bounds = window.getNormalBounds();
      const pixels = state && sameBounds(state.bounds, bounds) ? state.pixels : undefined;
      state = { bounds, maximized, ...(pixels && { pixels }) };
    } else {
      const bounds = window.getBounds();
      const physical = readWindowPixels(window);
      const display = physical && screen.getDisplayMatching(bounds);
      const pixels = display && physical && { bounds: physical, displayBounds: display.bounds, scaleFactor: display.scaleFactor };
      state = { bounds, maximized, ...(pixels && { pixels }) };
    }
  }

  function save() {
    clearTimeout(timer);
    if (!state) return;
    const json = JSON.stringify(state);
    if (json === lastSaved) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      writeFileSync(temporary, json, 'utf8');
      renameSync(temporary, file);
      lastSaved = json;
    } catch (error) {
      console.warn('Could not save dashboard window placement.', error);
    }
  }

  function scheduleSave() {
    capture();
    clearTimeout(timer);
    timer = setTimeout(save, 200);
  }

  function flush() {
    capture();
    save();
  }

  capture();
  window.on('show', scheduleSave);
  window.on('move', scheduleSave);
  window.on('resize', scheduleSave);
  window.on('maximize', scheduleSave);
  window.on('unmaximize', scheduleSave);
  window.on('restore', scheduleSave);
  window.on('close', flush);
  window.on('query-session-end', flush);
  window.once('closed', () => clearTimeout(timer));
}
