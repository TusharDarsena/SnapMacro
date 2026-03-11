import { ipcMain } from 'electron';
import { bridge } from '../bridge';
import { v4 as uuidv4 } from 'uuid';

ipcMain.handle('compiler:compile', async (_event, events: unknown[]) => {
  return bridge.sendCommand('compile-' + uuidv4(), 'COMPILE', { events });
});
