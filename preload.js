const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winvirt', {
  info: () => ipcRenderer.invoke('app-info'),
  listMachines: () => ipcRenderer.invoke('list-machines'),
  chooseIso: () => ipcRenderer.invoke('choose-iso'),
  chooseQemu: () => ipcRenderer.invoke('choose-qemu'),
  createMachine: (data) => ipcRenderer.invoke('create-machine', data),
  startMachine: (id) => ipcRenderer.invoke('start-machine', id),
  stopMachine: (id) => ipcRenderer.invoke('stop-machine', id),
  openFolder: (id) => ipcRenderer.invoke('open-machine-folder', id)
});
