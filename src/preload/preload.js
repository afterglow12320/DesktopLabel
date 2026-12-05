'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, ...args) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('api', {
  // 状态
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (callback) => subscribe('state', callback),
  onSelectBox: (callback) => subscribe('select-box', callback),
  onFlash: (callback) => subscribe('flash', callback),
  onHover: (callback) => subscribe('hover', callback),

  // 文本框
  createBox: () => ipcRenderer.invoke('box:create'),
  deleteBox: (id) => ipcRenderer.invoke('box:delete', id),
  updateBox: (id, patch) => ipcRenderer.invoke('box:update', id, patch),
  setBounds: (id, bounds) => ipcRenderer.invoke('box:set-bounds', id, bounds),
  resizeStart: (id) => ipcRenderer.invoke('box:resize-start', id),
  resizeStop: (id) => ipcRenderer.invoke('box:resize-stop', id),
  flashBox: (id) => ipcRenderer.invoke('box:flash', id),

  // 预设文本框
  savePreset: (boxId) => ipcRenderer.invoke('preset:save', boxId),
  createFromPreset: (presetId) => ipcRenderer.invoke('preset:create', presetId),
  deletePreset: (presetId) => ipcRenderer.invoke('preset:delete', presetId),

  // 控制面板
  openControl: (id) => ipcRenderer.invoke('control:open', id || ''),
  hideControl: () => ipcRenderer.invoke('control:hide'),
  minimizeControl: () => ipcRenderer.invoke('control:minimize'),

  // 应用
  quit: () => ipcRenderer.invoke('app:quit'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('app:set-auto-launch', enabled),
  setAutoHideChrome: (enabled) => ipcRenderer.invoke('app:set-auto-hide-chrome', enabled),
  openConfigDir: () => ipcRenderer.invoke('app:open-config-dir'),

  // 字体 / 图片
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  importFonts: () => ipcRenderer.invoke('dialog:import-fonts'),
  pickImage: () => ipcRenderer.invoke('dialog:pick-image'),
});
