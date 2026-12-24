const { app, BrowserWindow, ipcMain, dialog } = require('electron');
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
    width: 1120, height: 820, minWidth: 900, minHeight: 650,
    title: 'SunoGuard by BartovBee', backgroundColor: '#10131b', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
}
function runEngine(config) {
  const engine = enginePath();
  if (!fs.existsSync(engine)) return Promise.resolve({ error: 'Mesin pemeriksaan belum tersedia. Build aplikasi terlebih dahulu.' });
  const input = path.join(os.tmpdir(), 'sunoguard-' + Date.now() + '-' + Math.random().toString(16).slice(2) + '.json');
  fs.writeFileSync(input, JSON.stringify(config), 'utf8');
  return new Promise(resolve => {
    const child = spawn(engine, [input], { windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', d => out += d.toString());
    child.stderr.on('data', d => err += d.toString());
    child.on('close', code => {
      try { fs.unlinkSync(input); } catch (_) {}
      try { resolve(JSON.parse(out)); }
      catch (_) { resolve({ error: err || 'Hasil mesin tidak dapat dibaca (kode ' + code + ').' }); }
    });
    child.on('error', e => resolve({ error: e.message }));
  });
}
ipcMain.handle('select-audio', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih lagu atau album audio', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Audio', extensions: ['mp3','wav','flac','m4a','ogg','opus','aiff','aif'] }] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('select-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih folder album', properties: ['openDirectory'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('scan', (_e, paths) => runEngine({ mode: 'scan', paths }));
ipcMain.handle('select-output-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih satu folder untuk semua hasil SunoGuard', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('batch-process', async (_e, paths, outputDir) => runEngine({ mode: 'batch_repair', paths, output_dir: outputDir, artist: 'Senja Nada', album: 'Album Terbaik Senja Nada' }));
ipcMain.handle('convert-mp3-320', async (_e, file) => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih folder hasil MP3 320 kbps (file asli tetap aman)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  return runEngine({ mode: 'convert_320', file, output_dir: r.filePaths[0] });
});
ipcMain.handle('repair-metadata', async (_e, file, album) => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih folder hasil perbaikan (file asli tetap aman)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  return runEngine({ mode: 'repair', file, output_dir: r.filePaths[0], artist: 'Senja Nada', album });
});
ipcMain.handle('export-approved', async (_e, files) => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih folder untuk MP3 READY', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const target = path.join(r.filePaths[0], 'SunoGuard Approved MP3');
  fs.mkdirSync(target, { recursive: true });
  let copied = 0, skipped = 0;
  for (const source of files) {
    try {
      if (path.extname(source).toLowerCase() !== '.mp3') { skipped++; continue; }
      let dest = path.join(target, path.basename(source));
      if (fs.existsSync(dest)) dest = path.join(target, path.parse(source).name + ' (copy)' + path.extname(source));
      fs.copyFileSync(source, dest); copied++;
    } catch (_) { skipped++; }
  }
  return { success: true, copied, skipped, folder: target };
});
ipcMain.handle('save-report', async (_e, report) => {
  const r = await dialog.showSaveDialog(win, { title: 'Simpan laporan SunoGuard', defaultPath: 'SunoGuard-Report.json', filters: [{ name: 'JSON report', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, JSON.stringify(report, null, 2), 'utf8');
  return { success: true, path: r.filePath };
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
