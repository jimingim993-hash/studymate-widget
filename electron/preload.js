'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studymate', {
  isDesktop: true,
  platform: process.platform,

  /* 데이터 (userData/studymate-data.json) */
  load: () => ipcRenderer.invoke('data:load'),
  save: (json) => ipcRenderer.send('data:save', json),
  dataPath: () => ipcRenderer.invoke('app:dataPath'),

  /* 창 제어 */
  setCollapsed: (v) => ipcRenderer.send('win:collapse', !!v),
  isCollapsed: () => ipcRenderer.invoke('win:isCollapsed'),
  onCollapsed: (cb) => ipcRenderer.on('collapsed', (_e, v) => cb(!!v)),

  togglePin: () => ipcRenderer.invoke('win:togglePin'),
  isPinned: () => ipcRenderer.invoke('win:isPinned'),
  onPinChanged: (cb) => ipcRenderer.on('pin-changed', (_e, v) => cb(!!v)),

  hideToTray: () => ipcRenderer.send('win:hide'),
  quit: () => ipcRenderer.send('app:quit')
});
