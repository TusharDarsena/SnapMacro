import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { bridge } from './bridge';

let win: BrowserWindow | null = null;

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: '#0d0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: 'hiddenInset',
    show: false,
  });

  const isDev = process.env['NODE_ENV'] !== 'production';
  if (isDev) {
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  win.once('ready-to-show', () => {
    win?.show();
  });
}

app.whenReady().then(() => {
  // Register all IPC handlers
  require('./ipc/storage');
  require('./ipc/recorder');
  require('./ipc/compiler');
  require('./ipc/executor');

  // Start Python engine
  bridge.start();

  bridge.on('engine-event', (msg: Record<string, unknown>) => {
    const event = msg.event as string;
    const data = msg.data;
    if (win) {
      win.webContents.send('engine-event', { event, data });
      // Also send named events
      if (event === 'EXECUTION_PROGRESS') win.webContents.send('execution-progress', data);
      if (event === 'EXECUTION_STEP_COMPLETE') win.webContents.send('execution-step-complete', data);
      if (event === 'RECORDED_EVENT') win.webContents.send('recorded-event', data);
      if (event === 'ENGINE_READY') win.webContents.send('engine-ready', data);
      if (event === 'EXECUTION_PAUSED') win.webContents.send('execution-paused', data);
    }
  });

  bridge.on('engine-error', (info: Record<string, unknown>) => {
    console.error('[Main] Engine crashed:', info);
    win?.webContents.send('engine-crashed', info);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  bridge.stop();
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('macro:export', async (_event, macro: unknown) => {
  const { filePath } = await dialog.showSaveDialog({
    defaultPath: `${(macro as any).name}.snapmacro`,
    filters: [{ name: 'SnapMacro', extensions: ['snapmacro', 'json'] }],
  });
  if (filePath) {
    fs.writeFileSync(filePath, JSON.stringify(macro, null, 2), 'utf8');
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle('macro:import', async () => {
  const { filePaths } = await dialog.showOpenDialog({
    filters: [{ name: 'SnapMacro', extensions: ['snapmacro', 'json'] }],
    properties: ['openFile'],
  });
  if (!filePaths[0]) return null;
  const macro = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
  if (!macro.id || !macro.name || !Array.isArray(macro.steps))
    throw new Error('Invalid macro file');
  return macro;
});

// Export win reference for IPC handlers
export function getWin(): BrowserWindow | null {
  return win;
}

// IPC: ping engine
ipcMain.handle('engine:ping', async () => {
  return bridge.sendCommand('ping-' + Date.now(), 'PING', {});
});
