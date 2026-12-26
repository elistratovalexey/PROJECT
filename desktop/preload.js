const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pm', {
  invoke: async (method, args) => {
    const r = await ipcRenderer.invoke('pm', { method, args });
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  on: (channel, cb) => ipcRenderer.on(channel, (e, data) => cb(data))
});
