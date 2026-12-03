import { join } from 'node:path';
import type { BrowserWindow, Rectangle } from 'electron';

const PER_MONITOR_AWARE_V2 = -4;
const KEEP_Z_ORDER_AND_FOCUS = 0x0004 | 0x0010;

function loadWin32() {
  if (process.platform !== 'win32') return;
  try {
    const koffi = require('koffi') as typeof import('koffi');
    const user32 = koffi.load(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'user32.dll'));
    const rect = koffi.struct({ left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' });
    return {
      getWindowRect: user32.func('__stdcall', 'GetWindowRect', 'int32_t', ['uintptr_t', koffi.out(koffi.pointer(rect))]),
      setWindowPos: user32.func('int32_t __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t after, int x, int y, int width, int height, uint flags)'),
      setDpiContext: user32.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t context)'),
    };
  } catch (error) {
    console.warn('Physical window coordinates are unavailable.', error);
  }
}

const win32 = loadWin32();

function withWindowPixels<T>(window: BrowserWindow, operation: (hwnd: bigint, api: NonNullable<typeof win32>) => T): T | undefined {
  if (!win32) return;
  const handle = window.getNativeWindowHandle();
  const hwnd = handle.length === 4 ? BigInt(handle.readUInt32LE()) : handle.readBigUInt64LE();
  const previous = win32.setDpiContext(PER_MONITOR_AWARE_V2);
  if (!previous) return;
  try {
    return operation(hwnd, win32);
  } finally {
    win32.setDpiContext(previous);
  }
}

export function readWindowPixels(window: BrowserWindow): Rectangle | undefined {
  return withWindowPixels(window, (hwnd, api) => {
    const rect = { left: 0, top: 0, right: 0, bottom: 0 };
    if (!api.getWindowRect(hwnd, rect)) return;
    return { x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top };
  });
}

export function setWindowPixels(window: BrowserWindow, { x, y, width, height }: Rectangle): boolean {
  return Boolean(withWindowPixels(window, (hwnd, api) => api.setWindowPos(hwnd, 0, x, y, width, height, KEEP_Z_ORDER_AND_FOCUS)));
}
