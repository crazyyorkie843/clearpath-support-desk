// Gives the page a few safe desktop abilities: open links in the browser, pick a backup folder, write backup files.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  platform: 'linux',
  openExternal: url => ipcRenderer.invoke('open-external', url),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  writeFile: (dir, name, text) => ipcRenderer.invoke('write-file', dir, name, text)
});
