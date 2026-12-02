'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  dialog,
  Tray,
  Menu,
  globalShortcut,
  nativeImage,
  shell,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { listFonts } = require('./fonts');

const APP_NAME = '桌面标签';
const APP_ID = 'com.desktoplabel.app';
const HOTKEY_TOGGLE_LOCK = 'Control+Alt+L';
const HOTKEY_NEW_BOX = 'Control+Alt+N';
const AUTOSTART_ARG = '--autostart';

if (process.env.DESKTOPLABEL_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.DESKTOPLABEL_DATA_DIR));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.setAppUserModelId(APP_ID);

const PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'preload.js');
const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const ICON_PATH = path.join(__dirname, '..', '..', 'resources', 'icon.png');
const TRAY_ICON_PATH = path.join(__dirname, '..', '..', 'resources', 'tray.png');

const DEFAULT_STYLE = {
  fontFamily: 'Microsoft YaHei',
  fontSize: 24,
  bold: false,
  italic: false,
  underline: false,
  color: '#ffffff',
  textOpacity: 100,
  align: 'left',
  valign: 'top',
  lineHeight: 1.4,
  letterSpacing: 0,
  shadow: true,
  shadowStrength: 60,
  bgColor: '#101418',
  bgOpacity: 40,
  radius: 16,
  padding: 18,
  bgImage: '',
  bgImageOpacity: 100,
  bgImageFit: 'cover',
  bgImageZoom: 100,
  bgImageOffsetX: 0,
  bgImageOffsetY: 0,
  shape: 'rect',
};

let CONFIG_DIR = '';
let CONFIG_PATH = '';
let BG_DIR = '';

let state = {
  version: 1,
  boxes: [],
  settings: { autoLaunch: false, autoHideChrome: true },
};

let controlWin = null;
let tray = null;
let trayMenu = null;
let quitting = false;
let saveTimer = null;
let trayTimer = null;
let controlBroadcastTimer = null;
let resizeSession = null;

const boxWindows = new Map();
const hotkeyStatus = { toggleLock: false, newBox: false };

/* ---------------------------------- 工具 ---------------------------------- */

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeHex(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;
}

function normalizeStyle(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const s = { ...DEFAULT_STYLE, ...src };

  s.fontFamily =
    typeof s.fontFamily === 'string' && s.fontFamily.trim()
      ? s.fontFamily.replace(/[\r\n]/g, '').slice(0, 120)
      : DEFAULT_STYLE.fontFamily;
  s.fontSize = Math.round(clampNum(s.fontSize, 8, 400, DEFAULT_STYLE.fontSize));
  s.bold = !!s.bold;
  s.italic = !!s.italic;
  s.underline = !!s.underline;
  s.color = normalizeHex(s.color, DEFAULT_STYLE.color);
  s.textOpacity = Math.round(clampNum(s.textOpacity, 0, 100, DEFAULT_STYLE.textOpacity));
  s.align = ['left', 'center', 'right'].includes(s.align) ? s.align : 'left';
  s.valign = ['top', 'middle', 'bottom'].includes(s.valign) ? s.valign : 'top';
  s.lineHeight = Math.round(clampNum(s.lineHeight, 0.8, 3, DEFAULT_STYLE.lineHeight) * 100) / 100;
  s.letterSpacing = Math.round(clampNum(s.letterSpacing, -10, 50, DEFAULT_STYLE.letterSpacing) * 10) / 10;
  s.shadow = !!s.shadow;
  s.shadowStrength = Math.round(clampNum(s.shadowStrength, 0, 100, DEFAULT_STYLE.shadowStrength));
  s.bgColor = normalizeHex(s.bgColor, DEFAULT_STYLE.bgColor);
  s.bgOpacity = Math.round(clampNum(s.bgOpacity, 0, 100, DEFAULT_STYLE.bgOpacity));
  s.radius = Math.round(clampNum(s.radius, 0, 200, DEFAULT_STYLE.radius));
  s.padding = Math.round(clampNum(s.padding, 0, 200, DEFAULT_STYLE.padding));
  s.bgImage = typeof s.bgImage === 'string' ? s.bgImage.slice(0, 2000) : '';
  s.bgImageOpacity = Math.round(clampNum(s.bgImageOpacity, 0, 100, DEFAULT_STYLE.bgImageOpacity));
  s.bgImageFit = ['cover', 'contain', 'fill', 'tile'].includes(s.bgImageFit)
    ? s.bgImageFit
    : 'cover';
  s.bgImageZoom = Math.round(clampNum(s.bgImageZoom, 100, 300, DEFAULT_STYLE.bgImageZoom));
  s.bgImageOffsetX = Math.round(
    clampNum(s.bgImageOffsetX, -50, 50, DEFAULT_STYLE.bgImageOffsetX)
  );
  s.bgImageOffsetY = Math.round(
    clampNum(s.bgImageOffsetY, -50, 50, DEFAULT_STYLE.bgImageOffsetY)
  );
  s.shape = ['rect', 'ellipse', 'pill'].includes(s.shape) ? s.shape : 'rect';
  return s;
}

function clampBoxToDisplays(box) {
  const w = Math.round(clampNum(box.w, 120, 3000, 360));
  const h = Math.round(clampNum(box.h, 60, 3000, 140));
  let x = Math.round(Number.isFinite(box.x) ? box.x : 120);
  let y = Math.round(Number.isFinite(box.y) ? box.y : 120);

  const display = screen.getDisplayMatching({ x, y, width: w, height: h });
  const wa = display.workArea;
  const visible = 72;

  x = Math.round(clampNum(x, wa.x - w + visible, wa.x + wa.width - visible, wa.x));
  y = Math.round(clampNum(y, wa.y - h + visible, wa.y + wa.height - visible, wa.y));

  box.x = x;
  box.y = y;
  box.w = w;
  box.h = h;
  return box;
}

function normalizeBox(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  return clampBoxToDisplays({
    id: raw.id,
    text: typeof raw.text === 'string' ? raw.text.slice(0, 20000) : '',
    locked: !!raw.locked,
    alwaysOnTop: raw.alwaysOnTop === true,
    x: Number.isFinite(raw.x) ? raw.x : 120,
    y: Number.isFinite(raw.y) ? raw.y : 120,
    w: Number.isFinite(raw.w) ? raw.w : 360,
    h: Number.isFinite(raw.h) ? raw.h : 140,
    style: normalizeStyle(raw.style),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  });
}

function getBox(id) {
  return state.boxes.find((box) => box.id === id) || null;
}

function placeNewBox(box) {
  const wa = screen.getPrimaryDisplay().workArea;
  const index = state.boxes.length % 6;

  box.w = Math.min(box.w, Math.max(240, wa.width - 48));
  box.h = Math.min(box.h, Math.max(80, wa.height - 48));
  box.x = wa.x + wa.width - box.w - 72 - index * 32;
  box.y = wa.y + Math.round(wa.height * 0.26) + index * 32;
  clampBoxToDisplays(box);
}

/* ---------------------------------- 配置 ---------------------------------- */

function loadState() {
  let raw = null;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  } catch {
    raw = null;
  }

  if (!raw) return;
  raw = raw.replace(/^﻿/, '');

  try {
    const data = JSON.parse(raw);
    state.boxes = Array.isArray(data.boxes)
      ? data.boxes.map(normalizeBox).filter(Boolean)
      : [];
    if (data.settings && typeof data.settings === 'object') {
      state.settings = { ...state.settings, ...data.settings };
    }
    state.settings.autoLaunch = !!state.settings.autoLaunch;
    state.settings.autoHideChrome = state.settings.autoHideChrome !== false;
  } catch (error) {
    console.error('[config] 读取配置失败，使用默认配置：', error);
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(state, null, 2), 'utf8');
  } catch (error) {
    console.error('[config] 保存配置失败：', error);
  }
}

function syncBoundsFromWindow(id) {
  const win = boxWindows.get(id);
  const box = getBox(id);
  if (!win || win.isDestroyed() || !box) return;
  const b = win.getBounds();
  if (box.x === b.x && box.y === b.y && box.w === b.width && box.h === b.height) return;
  box.x = b.x;
  box.y = b.y;
  box.w = b.width;
  box.h = b.height;
  box.updatedAt = Date.now();
  scheduleSave();
  broadcastControlSoon();
}

function syncAllBounds() {
  for (const id of boxWindows.keys()) syncBoundsFromWindow(id);
}

/* ---------------------------------- 状态广播 ------------------------------- */

function snapshot() {
  return {
    boxes: state.boxes,
    settings: state.settings,
    appInfo: {
      name: APP_NAME,
      version: app.getVersion(),
      platform: process.platform,
      configDir: CONFIG_DIR,
      hotkeys: hotkeyStatus,
      hotkeyLabels: { toggleLock: 'Ctrl+Alt+L', newBox: 'Ctrl+Alt+N' },
    },
  };
}

function sendState(win) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('state', snapshot());
  }
}

function broadcast() {
  sendState(controlWin);
  for (const win of boxWindows.values()) sendState(win);
  scheduleTrayUpdate();
}

function broadcastControlSoon() {
  if (controlBroadcastTimer) return;
  controlBroadcastTimer = setTimeout(() => {
    controlBroadcastTimer = null;
    sendState(controlWin);
  }, 80);
}

/* -------------------------------- 悬停检测 -------------------------------- */

let hoverTimer = null;
const hoverStates = new Map();

function watchHover() {
  let point;
  try {
    point = screen.getCursorScreenPoint();
  } catch {
    return;
  }

  const active = new Set();
  for (const box of state.boxes) {
    if (box.locked) continue;
    const win = boxWindows.get(box.id);
    if (!win || win.isDestroyed()) continue;
    active.add(box.id);
    const b = win.getBounds();
    const inside =
      point.x >= b.x &&
      point.x < b.x + b.width &&
      point.y >= b.y &&
      point.y < b.y + b.height;
    if (hoverStates.get(box.id) !== inside) {
      hoverStates.set(box.id, inside);
      if (!win.webContents.isDestroyed()) win.webContents.send('hover', inside);
    }
  }

  for (const id of [...hoverStates.keys()]) {
    if (!active.has(id)) hoverStates.delete(id);
  }
}

function ensureHoverWatcher() {
  const needed =
    state.settings.autoHideChrome !== false &&
    state.boxes.some((box) => !box.locked);

  if (needed && !hoverTimer) {
    hoverTimer = setInterval(watchHover, 160);
  } else if (!needed && hoverTimer) {
    clearInterval(hoverTimer);
    hoverTimer = null;
    hoverStates.clear();
  }
}

/* ---------------------------------- 文本框窗口 ------------------------------ */

function applyLock(box) {
  const win = boxWindows.get(box.id);
  if (!win || win.isDestroyed()) return;
  if (box.locked) {
    win.setIgnoreMouseEvents(true);
    win.setFocusable(false);
    if (win.isFocused()) win.blur();
  } else {
    win.setFocusable(true);
    win.setIgnoreMouseEvents(false);
  }
}

function applyTop(box) {
  const win = boxWindows.get(box.id);
  if (!win || win.isDestroyed()) return;
  win.setAlwaysOnTop(!!box.alwaysOnTop, 'floating');
}

function attachDevShortcut(win) {
  if (app.isPackaged) return;
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });
}

function createBoxWindow(box) {
  if (boxWindows.has(box.id)) return boxWindows.get(box.id);

  const win = new BrowserWindow({
    x: box.x,
    y: box.y,
    width: box.w,
    height: box.h,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: !box.locked,
    alwaysOnTop: !!box.alwaysOnTop,
    show: false,
    title: APP_NAME,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);
  if (box.alwaysOnTop) win.setAlwaysOnTop(true, 'floating');

  win.loadFile(path.join(RENDERER_DIR, 'box', 'index.html'), {
    hash: box.id,
  });

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    win.showInactive();
    applyLock(box);
    sendState(win);
  });

  win.on('move', () => syncBoundsFromWindow(box.id));
  win.on('moved', () => syncBoundsFromWindow(box.id));
  win.on('resize', () => syncBoundsFromWindow(box.id));
  win.on('blur', () => {
    if (resizeSession && resizeSession.id === box.id) stopResizeSession();
  });

  win.on('closed', () => {
    if (resizeSession && resizeSession.id === box.id) stopResizeSession();
    boxWindows.delete(box.id);
  });

  win.webContents.on('did-finish-load', () => {
    sendState(win);
    try {
      const point = screen.getCursorScreenPoint();
      const bounds = win.getBounds();
      const inside =
        point.x >= bounds.x &&
        point.x < bounds.x + bounds.width &&
        point.y >= bounds.y &&
        point.y < bounds.y + bounds.height;
      hoverStates.set(box.id, inside);
      win.webContents.send('hover', inside);
    } catch {
      /* ignore */
    }
  });
  attachDevShortcut(win);

  boxWindows.set(box.id, win);
  return win;
}

function createBox(partial = {}) {
  const style = normalizeStyle(partial.style);
  const box = {
    id: crypto.randomUUID(),
    text: typeof partial.text === 'string' ? partial.text : '双击编辑文字',
    locked: false,
    alwaysOnTop: false,
    x: 0,
    y: 0,
    w: Number.isFinite(partial.w) ? partial.w : 360,
    h: Number.isFinite(partial.h) ? partial.h : 140,
    style,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  placeNewBox(box);
  state.boxes.push(box);
  createBoxWindow(box);
  ensureHoverWatcher();
  scheduleSave();
  broadcast();
  return box;
}

function deleteBox(id) {
  const index = state.boxes.findIndex((box) => box.id === id);
  if (index === -1) return false;

  if (resizeSession && resizeSession.id === id) stopResizeSession();

  const win = boxWindows.get(id);
  boxWindows.delete(id);
  state.boxes.splice(index, 1);
  if (win && !win.isDestroyed()) win.destroy();

  ensureHoverWatcher();
  scheduleSave();
  broadcast();
  return true;
}

function setAllLocked(locked) {
  if (resizeSession) stopResizeSession();
  let changed = false;
  for (const box of state.boxes) {
    if (box.locked !== locked) {
      box.locked = locked;
      applyLock(box);
      changed = true;
    }
  }
  if (changed) {
    ensureHoverWatcher();
    scheduleSave();
    broadcast();
  }
}

function toggleAllLocks() {
  const anyUnlocked = state.boxes.some((box) => !box.locked);
  setAllLocked(anyUnlocked);
}

function flashBox(id) {
  const win = boxWindows.get(id);
  const box = getBox(id);
  if (!win || win.isDestroyed() || !box) return false;

  if (!box.alwaysOnTop) {
    win.setAlwaysOnTop(true, 'floating');
    setTimeout(() => {
      if (!box.alwaysOnTop) applyTop(box);
    }, 3000);
  }

  win.moveTop();
  win.webContents.send('flash');
  return true;
}

/* ---------------------------------- 调整大小 ------------------------------- */

function stopResizeSession() {
  if (!resizeSession) return;
  clearInterval(resizeSession.timer);
  resizeSession = null;
  scheduleSave();
  broadcast();
}

function startResizeSession(id) {
  const box = getBox(id);
  const win = boxWindows.get(id);
  if (!box || !win || win.isDestroyed()) return false;

  stopResizeSession();

  const point = screen.getCursorScreenPoint();
  const session = {
    id,
    startX: point.x,
    startY: point.y,
    startW: box.w,
    startH: box.h,
    startedAt: Date.now(),
    timer: null,
  };

  session.timer = setInterval(() => {
    if (resizeSession !== session) return;
    const target = getBox(session.id);
    const targetWin = boxWindows.get(session.id);
    if (!target || !targetWin || targetWin.isDestroyed() || Date.now() - session.startedAt > 60000) {
      stopResizeSession();
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    const nextW = Math.round(clampNum(session.startW + (cursor.x - session.startX), 120, 3000, target.w));
    const nextH = Math.round(clampNum(session.startH + (cursor.y - session.startY), 60, 3000, target.h));

    if (nextW !== target.w || nextH !== target.h) {
      target.w = nextW;
      target.h = nextH;
      target.updatedAt = Date.now();
      targetWin.setBounds({ x: target.x, y: target.y, width: target.w, height: target.h });
      broadcastControlSoon();
    }
  }, 16);

  resizeSession = session;
  return true;
}

/* ---------------------------------- 控制面板 ------------------------------- */

function createControlWindow(pendingSelectId = '') {
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1040, Math.max(760, wa.width - 80));
  const height = Math.min(700, Math.max(520, wa.height - 80));

  controlWin = new BrowserWindow({
    width,
    height,
    minWidth: 760,
    minHeight: 520,
    frame: false,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: false,
    title: APP_NAME,
    icon: ICON_PATH,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  controlWin.center();
  controlWin.loadFile(path.join(RENDERER_DIR, 'control', 'index.html'));

  controlWin.once('ready-to-show', () => {
    if (!controlWin || controlWin.isDestroyed()) return;
    controlWin.show();
  });

  controlWin.webContents.once('did-finish-load', () => {
    sendState(controlWin);
    if (pendingSelectId) controlWin.webContents.send('select-box', pendingSelectId);
  });

  controlWin.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    controlWin.hide();
  });

  controlWin.on('closed', () => {
    controlWin = null;
  });

  attachDevShortcut(controlWin);
}

function openControl(boxId = '') {
  if (controlWin && !controlWin.isDestroyed()) {
    if (controlWin.isMinimized()) controlWin.restore();
    controlWin.show();
    controlWin.focus();
    if (boxId) controlWin.webContents.send('select-box', boxId);
    return;
  }
  createControlWindow(boxId);
}

/* ---------------------------------- 托盘 ---------------------------------- */

function buildTrayMenu() {
  const hasLocked = state.boxes.some((box) => box.locked);
  const hasUnlocked = state.boxes.some((box) => !box.locked);

  trayMenu = Menu.buildFromTemplate([
    { label: '打开控制面板', click: () => openControl() },
    { label: '新建文本框', click: () => createBox() },
    { type: 'separator' },
    { label: '全部锁定（鼠标穿透）', enabled: hasUnlocked, click: () => setAllLocked(true) },
    { label: '全部解锁', enabled: hasLocked, click: () => setAllLocked(false) },
    { type: 'separator' },
    { label: '打开数据目录', click: () => shell.openPath(CONFIG_DIR) },
    { type: 'separator' },
    { label: '退出', click: () => quitApp() },
  ]);
}

function updateTrayMenu() {
  buildTrayMenu();
}

function scheduleTrayUpdate() {
  clearTimeout(trayTimer);
  trayTimer = setTimeout(updateTrayMenu, 250);
}

function createTray() {
  if (tray) return;
  let icon = nativeImage.createFromPath(TRAY_ICON_PATH);
  if (icon.isEmpty()) icon = nativeImage.createFromPath(ICON_PATH);
  if (icon.isEmpty()) icon = nativeImage.createEmpty();
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip(APP_NAME);
  buildTrayMenu();
  tray.on('click', () => openControl());
  tray.on('right-click', () => {
    if (!trayMenu) buildTrayMenu();
    tray.popUpContextMenu(trayMenu);
  });
}

/* ---------------------------------- 开机自启 ------------------------------- */

function currentAutoLaunch() {
  try {
    return !!app.getLoginItemSettings().openAtLogin;
  } catch {
    return state.settings.autoLaunch;
  }
}

function applyAutoLaunch(enabled) {
  try {
    const settings = { openAtLogin: !!enabled };
    if (app.isPackaged) {
      settings.args = [AUTOSTART_ARG];
    } else {
      settings.path = process.execPath;
      settings.args = [app.getAppPath(), AUTOSTART_ARG];
    }
    app.setLoginItemSettings(settings);
  } catch (error) {
    console.warn('[autolaunch] 设置开机自启失败：', error);
  }
}

/* ---------------------------------- 快捷键 -------------------------------- */

function registerHotkeys() {
  try {
    hotkeyStatus.toggleLock = globalShortcut.register(HOTKEY_TOGGLE_LOCK, toggleAllLocks);
  } catch {
    hotkeyStatus.toggleLock = false;
  }
  try {
    hotkeyStatus.newBox = globalShortcut.register(HOTKEY_NEW_BOX, () => createBox());
  } catch {
    hotkeyStatus.newBox = false;
  }
}

/* ---------------------------------- 退出 ---------------------------------- */

function quitApp() {
  quitting = true;
  if (resizeSession) stopResizeSession();
  syncAllBounds();
  saveNow();
  app.quit();
}

/* ---------------------------------- IPC ---------------------------------- */

function registerIpc() {
  ipcMain.handle('state:get', () => snapshot());

  ipcMain.handle('box:create', () => createBox().id);

  ipcMain.handle('box:delete', (_event, id) => deleteBox(id));

  ipcMain.handle('box:update', (_event, id, patch) => {
    const box = getBox(id);
    if (!box || !patch || typeof patch !== 'object') return false;

    if (typeof patch.text === 'string') {
      box.text = patch.text.slice(0, 20000);
    }

    if (patch.resetStyle === true) {
      box.style = { ...DEFAULT_STYLE };
    }

    if (patch.style && typeof patch.style === 'object') {
      box.style = normalizeStyle({ ...box.style, ...patch.style });
      const maxPan = Math.max(0, (box.style.bgImageZoom - 100) / 2);
      box.style.bgImageOffsetX = Math.max(
        -maxPan,
        Math.min(maxPan, box.style.bgImageOffsetX)
      );
      box.style.bgImageOffsetY = Math.max(
        -maxPan,
        Math.min(maxPan, box.style.bgImageOffsetY)
      );
    }

    if (typeof patch.locked === 'boolean' && patch.locked !== box.locked) {
      box.locked = patch.locked;
      if (box.locked && resizeSession && resizeSession.id === id) stopResizeSession();
      applyLock(box);
      ensureHoverWatcher();
    }

    if (typeof patch.alwaysOnTop === 'boolean' && patch.alwaysOnTop !== box.alwaysOnTop) {
      box.alwaysOnTop = patch.alwaysOnTop;
      applyTop(box);
    }

    box.updatedAt = Date.now();
    scheduleSave();
    broadcast();
    return true;
  });

  ipcMain.handle('box:set-bounds', (_event, id, bounds) => {
    const box = getBox(id);
    if (!box || !bounds || typeof bounds !== 'object') return false;

    if (resizeSession && resizeSession.id === id) stopResizeSession();

    const next = {
      x: Number.isFinite(bounds.x) ? bounds.x : box.x,
      y: Number.isFinite(bounds.y) ? bounds.y : box.y,
      w: Number.isFinite(bounds.w) ? bounds.w : box.w,
      h: Number.isFinite(bounds.h) ? bounds.h : box.h,
    };
    clampBoxToDisplays(next);
    Object.assign(box, next);

    const win = boxWindows.get(id);
    if (win && !win.isDestroyed()) {
      win.setBounds({ x: box.x, y: box.y, width: box.w, height: box.h });
    }

    box.updatedAt = Date.now();
    scheduleSave();
    sendState(controlWin);
    return true;
  });

  ipcMain.handle('box:resize-start', (_event, id) => startResizeSession(id));
  ipcMain.handle('box:resize-stop', () => {
    stopResizeSession();
    return true;
  });

  ipcMain.handle('box:flash', (_event, id) => flashBox(id));

  ipcMain.handle('control:open', (_event, boxId) => {
    openControl(typeof boxId === 'string' ? boxId : '');
    return true;
  });

  ipcMain.handle('control:hide', () => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.hide();
    return true;
  });

  ipcMain.handle('control:minimize', () => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.minimize();
    return true;
  });

  ipcMain.handle('fonts:list', () => listFonts());

  ipcMain.handle('dialog:pick-image', async () => {
    const options = {
      title: '选择背景图片',
      properties: ['openFile'],
      filters: [
        { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] },
      ],
    };
    const result = controlWin
      ? await dialog.showOpenDialog(controlWin, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths.length) return '';

    const source = result.filePaths[0];
    const ext = (path.extname(source) || '.img').toLowerCase().replace(/[^.a-z0-9]/g, '');
    const dest = path.join(BG_DIR, `${crypto.randomUUID()}${ext}`);
    try {
      fs.mkdirSync(BG_DIR, { recursive: true });
      fs.copyFileSync(source, dest);
      return pathToFileURL(dest).href;
    } catch (error) {
      console.warn('[image] 复制图片失败，直接引用原文件：', error);
      return pathToFileURL(source).href;
    }
  });

  ipcMain.handle('app:set-auto-launch', (_event, enabled) => {
    state.settings.autoLaunch = !!enabled;
    applyAutoLaunch(!!enabled);
    scheduleSave();
    broadcast();
    return true;
  });

  ipcMain.handle('app:set-auto-hide-chrome', (_event, enabled) => {
    state.settings.autoHideChrome = !!enabled;
    scheduleSave();
    broadcast();
    ensureHoverWatcher();
    return true;
  });

  ipcMain.handle('app:open-config-dir', () => shell.openPath(CONFIG_DIR));

  ipcMain.handle('app:quit', () => {
    quitApp();
    return true;
  });
}

/* ---------------------------------- 启动 ---------------------------------- */

function createWelcomeBox() {
  createBox({
    text: '桌面标签\n拖动可以移动位置\n右上角铅笔编辑 · 齿轮设置',
    w: 360,
    h: 160,
    style: {
      ...DEFAULT_STYLE,
      fontSize: 20,
      bgOpacity: 46,
      radius: 18,
      padding: 22,
      lineHeight: 1.5,
    },
  });
}

function init() {
  CONFIG_DIR = app.getPath('userData');
  CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
  BG_DIR = path.join(CONFIG_DIR, 'backgrounds');
  try {
    fs.mkdirSync(BG_DIR, { recursive: true });
  } catch {
    /* ignore */
  }

  Menu.setApplicationMenu(null);

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
  });

  const firstRun = !fs.existsSync(CONFIG_PATH);
  loadState();
  state.settings.autoLaunch = currentAutoLaunch();
  if (state.settings.autoLaunch) applyAutoLaunch(true);

  registerIpc();

  const launchedAtLogin = process.argv.includes(AUTOSTART_ARG);

  if (!launchedAtLogin) createControlWindow();
  createTray();
  registerHotkeys();

  if (firstRun && state.boxes.length === 0) {
    createWelcomeBox();
  } else {
    for (const box of state.boxes) createBoxWindow(box);
  }

  app.on('second-instance', () => openControl());
  ensureHoverWatcher();
}

app.whenReady().then(init);

app.on('before-quit', () => {
  quitting = true;
  syncAllBounds();
  saveNow();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (hoverTimer) {
    clearInterval(hoverTimer);
    hoverTimer = null;
  }
});

app.on('window-all-closed', () => {
  // 常驻托盘：不随窗口关闭退出
});

app.on('activate', () => openControl());
