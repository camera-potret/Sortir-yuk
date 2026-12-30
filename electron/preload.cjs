const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("photoFiles", {
  chooseFolder: () => ipcRenderer.invoke("photos:choose-folder"),
  chooseDestinationFolder: () => ipcRenderer.invoke("photos:choose-destination-folder"),
  list: (excludedFolders, excludedPaths) =>
    ipcRenderer.invoke("photos:list", excludedFolders, excludedPaths),
  read: (filePath) => ipcRenderer.invoke("photos:read", filePath),
  move: (filePath, category) => ipcRenderer.invoke("photos:move", filePath, category),
  delete: (filePath) => ipcRenderer.invoke("photos:delete", filePath),
  save: (filePath, dataUrl, mimeType) =>
    ipcRenderer.invoke("photos:save", filePath, dataUrl, mimeType),
});
