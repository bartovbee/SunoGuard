const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sunoguard', {
  selectAudio: () => ipcRenderer.invoke('select-audio'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  scan: paths => ipcRenderer.invoke('scan', paths),
  saveReport: report => ipcRenderer.invoke('save-report', report),
  openLink: url => ipcRenderer.invoke('open-link', url)
});
