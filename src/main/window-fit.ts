import { screen, type BrowserWindow } from 'electron';

/** Fit CSS content dimensions within the working area of the window's display. */
export function fitDashboardWindow(window: BrowserWindow, width: number, height?: number): number {
  const { workArea } = screen.getDisplayMatching(window.getBounds());
  if (window.isMaximized()) window.unmaximize();

  const bounds = window.getBounds();
  const [contentWidth, contentHeight] = window.getContentSize();
  const [minWidth, minHeight] = window.getMinimumSize();
  const zoom = window.webContents.getZoomFactor();
  const frameWidth = bounds.width - contentWidth;
  const frameHeight = bounds.height - contentHeight;
  const fitWidth = Math.min(workArea.width, Math.max(minWidth, Math.ceil(width * zoom) + frameWidth));
  const requestedHeight = height === undefined ? bounds.height : Math.ceil(height * zoom) + frameHeight;
  const fitHeight = Math.min(workArea.height, Math.max(minHeight, requestedHeight));

  window.setBounds({
    x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - fitWidth)),
    y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - fitHeight)),
    width: fitWidth,
    height: fitHeight,
  });
  return Math.round(window.getContentSize()[0] / zoom);
}
