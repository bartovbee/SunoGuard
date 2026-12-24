const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

let win;
function enginePath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'engine', 'sunoguard-engine.exe')
    : path.join(__dirname, '..', 'engine', 'dist', 'sunoguard-engine.exe');
}
function createWindow() {
  win = new BrowserWindow({
    width: 1080, height: 760, minWidth: 900, minHeight: 650,
    title: 'SunoGuard by BartovBee',
    backgroundColor: '#10131b',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
}
ipcMain.handle('select-audio', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Pilih lagu atau album audio',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: ['mp3','wav','flac','m4a','ogg','opus','aiff','aif'] }]
  });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('select-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih folder album', properties: ['openDirectory'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('scan', async (_e, paths) => {
  const engine = enginePath();
  if (!fs.existsSync(engine)) return { error: 'Mesin pemeriksaan belum tersedia. Build aplikasi terlebih dahulu.' };
  const input = path.join(os.tmpdir(), 'sunoguard-' + Date.now() + '.json');
  fs.writeFileSync(input, JSON.stringify({ paths }), 'utf8');
  return await new Promise(resolve => {
    const child = spawn(engine, [input], { windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', d => out += d.toString());
    child.stderr.on('data', d => err += d.toString());
    child.on('close', code => {
      try { fs.unlinkSync(input); } catch (_) {}
      try { resolve(JSON.parse(out)); }
      catch (_) { resolve({ error: err || 'Hasil pemeriksaan tidak dapat dibaca (kode ' + code + ').' }); }
    });
    child.on('error', e => resolve({ error: e.message }));
  });
});
ipcMain.handle('save-report', async (_e, report) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Simpan laporan SunoGuard',
    defaultPath: 'SunoGuard-Report.json',
    filters: [{ name: 'JSON report', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, JSON.stringify(report, null, 2), 'utf8');
  return { success: true, path: r.filePath };
});
ipcMain.handle('open-link', (_e, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) shell.openExternal(url);
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
