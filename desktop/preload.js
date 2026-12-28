const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pm', {
  invoke: async (method, args) => {
    const payload = (method && typeof method === 'object') ? method : { method, args };
    const r = await ipcRenderer.invoke('pm', payload);
    if (!r || r.ok !== true) throw new Error((r && r.error) || 'Нет ответа от ядра приложения');
    return r.data;
  },
  on: (channel, cb) => ipcRenderer.on(channel, (e, data) => cb(data))
});