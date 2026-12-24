const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sunoguard', {
  selectAudio: () => ipcRenderer.invoke('select-audio'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  scan: paths => ipcRenderer.invoke('scan', paths),
  repairMetadata: (file, album) => ipcRenderer.invoke('repair-metadata', file, album),
  exportApproved: files => ipcRenderer.invoke('export-approved', files),
  saveReport: report => ipcRenderer.invoke('save-report', report)
});
