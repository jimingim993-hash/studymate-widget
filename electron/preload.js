'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studymate', {
  isDesktop: true,
  platform: process.platform,

  /* 데이터 (userData/studymate-data.json) */
  load: () => ipcRenderer.invoke('data:load'),
  save: (json) => ipcRenderer.send('data:save', json),
  dataPath: () => ipcRenderer.invoke('app:dataPath'),

  /* 공부 리포트 PDF 저장 (v1.4.9) */
  exportPdf: (html, name) => ipcRenderer.invoke('report:pdf', String(html || ''), String(name || '')),

  /* 동기화 코드 (userData/sync-config.json) — 내장·웹 화면이 함께 쓴다 (v1.4.4) */
  loadSync: () => ipcRenderer.invoke('sync:load'),
  saveSync: (v) => ipcRenderer.send('sync:save', v),

  /* 창 제어 */
  setCollapsed: (v) => ipcRenderer.send('win:collapse', !!v),
  isCollapsed: () => ipcRenderer.invoke('win:isCollapsed'),
  onCollapsed: (cb) => ipcRenderer.on('collapsed', (_e, v) => cb(!!v)),
  /* 접은 상자 끌어 옮기기 · 창 이동 영역 다시 계산 (v1.4.23) */
  dragStart: () => ipcRenderer.send('win:dragStart'),
  dragEnd: () => ipcRenderer.send('win:dragEnd'),
  onRegionsRefresh: (cb) => ipcRenderer.on('regions-refresh', () => cb()),
  /* 접은 상자 모양 (v1.4.14) — right / left / top / bottom / float */
  getMiniDock: () => ipcRenderer.invoke('win:miniDock'),
  onMiniDock: (cb) => ipcRenderer.on('mini-dock', (_e, v) => cb(String(v || 'right'))),

  togglePin: () => ipcRenderer.invoke('win:togglePin'),
  isPinned: () => ipcRenderer.invoke('win:isPinned'),
  onPinChanged: (cb) => ipcRenderer.on('pin-changed', (_e, v) => cb(!!v)),

  /* 접었을 때 항상 위에 (v1.4.6) — null 이면 아직 안 고름 */
  getMiniOnTop: () => ipcRenderer.invoke('win:getMiniOnTop'),
  setMiniOnTop: (v) => ipcRenderer.invoke('win:setMiniOnTop', !!v),

  /* 컴퓨터 켜면 자동 실행 (v1.4.20) — 설정 화면과 트레이가 같은 값을 본다 */
  getAutoStart: () => ipcRenderer.invoke('app:getAutoStart'),
  setAutoStart: (v) => ipcRenderer.invoke('app:setAutoStart', !!v),
  onAutoStartChanged: (cb) => ipcRenderer.on('autostart-changed', (_e, v) => cb(!!v)),

  hideToTray: () => ipcRenderer.send('win:hide'),
  quit: () => ipcRenderer.send('app:quit')
});
