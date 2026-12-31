const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gdtDesktop', {
  isDesktop: true,
  platform: process.platform,
  getWorkspaceInfo: () => ipcRenderer.invoke('gdt:get-workspace-info'),
  pickWorkspaceFolder: () => ipcRenderer.invoke('gdt:pick-workspace-folder'),
  saveExportFile: (defaultName, content) =>
    ipcRenderer.invoke('gdt:save-export-file', { defaultName, content }),
  openHandoffFolder: () => ipcRenderer.invoke('gdt:open-handoff-folder'),
  captureFeedbackPicture: (request) => ipcRenderer.invoke('gdt:capture-feedback', request),
  captureFeedbackAfter: (request) => ipcRenderer.invoke('gdt:capture-feedback-after', request),
});
