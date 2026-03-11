import { ipcMain } from 'electron';
import { bridge } from '../bridge';
import { v4 as uuidv4 } from 'uuid';

ipcMain.handle('recording:start', async () => {
  return bridge.sendCommand('rec-start-' + uuidv4(), 'START_RECORDING', {});
});

ipcMain.handle('recording:stop', async () => {
  return bridge.sendCommand('rec-stop-' + uuidv4(), 'STOP_RECORDING', {});
});
