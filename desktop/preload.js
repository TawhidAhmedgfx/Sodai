// The only things the page may ask from the PC: its own update
const { contextBridge, ipcRenderer } = require('electron');
const ask = (n) => (o) => ipcRenderer.invoke('update:' + n, o);
contextBridge.exposeInMainWorld('sodaiPc', {
  info: ask('info'), ready: ask('ready'), fetch: ask('fetch'), open: ask('open'), install: ask('install'), allowInstall: async () => {},
  onProgress: (f) => { const h = (_e, p) => f(p); ipcRenderer.on('update:progress', h); return () => ipcRenderer.removeListener('update:progress', h); },
});
