const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sunoguard', {
  selectAudio: () => ipcRenderer.invoke('select-audio'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  selectOutputFolder: () => ipcRenderer.invoke('select-output-folder'),
  batchProcess: (paths, outputDir) => ipcRenderer.invoke('batch-process', paths, outputDir),
  scan: paths => ipcRenderer.invoke('scan', paths),
  repairMetadata: (file, album) => ipcRenderer.invoke('repair-metadata', file, album),
  convertMp3To320: file => ipcRenderer.invoke('convert-mp3-320', file),
  exportApproved: files => ipcRenderer.invoke('export-approved', files),
  saveReport: report => ipcRenderer.invoke('save-report', report)
});
