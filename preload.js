const { contextBridge, ipcRenderer } = require('electron');

// 只暴露最小接口：报告鼠标是否落在可交互区域、请求退出
contextBridge.exposeInMainWorld('petHost', {
  setInteractive: (on) => ipcRenderer.send('pet-interactive', !!on),
  quit: () => ipcRenderer.send('pet-quit')
});
