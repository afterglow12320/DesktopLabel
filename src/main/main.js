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
const { inspectImage } = require('./imageinfo');
const { optimizeAnimatedImage } = require('./convert');
const {
  listPresetFonts,
  listImportedFonts,
  importFontFiles,
} = require('./customfonts');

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

const DEFAULT_DATE_TEMPLATE = '今天是 {yyyy} 年 {M} 月 {d} 日，{weekday}';
const DEFAULT_CONTENT = {
  mode: 'static',
  dateTemplate: DEFAULT_DATE_TEMPLATE,
  schedule: [],
};
const WEEKDAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const DATE_TOKEN_RE = /\{(yyyy|yy|MM|M|dd|d|weekday|HH|H|mm|m|ss|s)\}/g;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const DEFAULT_STYLE = {
  fontFamily: 'Microsoft YaHei',
  fontSize: 24,
  bold: false,
  italic: false,
  underline: false,
  color: '#ffffff',
  textOpacity: 100,
  textFill: 'solid',
  gradientAngle: 90,
  gradientStart: '#ffffff',
  gradientEnd: '#000000',
  gradientMid: 50,
  gradientSoftness: 20,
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
  bgImageInfo: null,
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
let USER_FONT_DIR = '';
let PRESET_FONT_DIR = '';
let customFonts = [];

let state = {
  version: 1,
  boxes: [],
  presets: [],
  settings: { autoLaunch: false, autoHideChrome: true, importedFonts: [] },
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
  s.textFill = s.textFill === 'gradient' ? 'gradient' : 'solid';
  s.gradientAngle = Math.round(
    clampNum(s.gradientAngle, 0, 360, DEFAULT_STYLE.gradientAngle)
  );
  s.gradientStart = normalizeHex(s.gradientStart, DEFAULT_STYLE.gradientStart);
  s.gradientEnd = normalizeHex(s.gradientEnd, DEFAULT_STYLE.gradientEnd);
  s.gradientMid = Math.round(
    clampNum(s.gradientMid, 0, 100, DEFAULT_STYLE.gradientMid)
  );
  s.gradientSoftness = Math.round(
    clampNum(s.gradientSoftness, 0, 100, DEFAULT_STYLE.gradientSoftness)
  );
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
  if (s.bgImageInfo && typeof s.bgImageInfo === 'object') {
    const info = s.bgImageInfo;
    s.bgImageInfo = {
      format: typeof info.format === 'string' ? info.format.slice(0, 16) : '',
      width: Math.round(clampNum(info.width, 0, 20000, 0)),
      height: Math.round(clampNum(info.height, 0, 20000, 0)),
      bytes: Math.round(clampNum(info.bytes, 0, 200 * 1024 * 1024, 0)),
      frames: Math.round(clampNum(info.frames, 0, 10000, 1)),
      durationMs: Math.round(clampNum(info.durationMs, 0, 3600000, 0)),
      loop: Math.round(clampNum(info.loop, 0, 65535, 0)),
      animated: info.animated === true,
      convertedFrom:
        typeof info.convertedFrom === 'string' ? info.convertedFrom.slice(0, 16) : '',
      lossless: info.lossless === true,
    };
  } else {
    s.bgImageInfo = null;
  }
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

/* ------------------------------ 动态内容 ------------------------------- */

function pad2(value) {
  return String(value).padStart(2, '0');
}

function todayKey(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function renderDateTemplate(template, now = new Date()) {
  const map = {
    yyyy: String(now.getFullYear()),
    yy: String(now.getFullYear()).slice(-2),
    MM: pad2(now.getMonth() + 1),
    M: String(now.getMonth() + 1),
    dd: pad2(now.getDate()),
    d: String(now.getDate()),
    weekday: WEEKDAY_NAMES[now.getDay()],
    HH: pad2(now.getHours()),
    H: String(now.getHours()),
    mm: pad2(now.getMinutes()),
    m: String(now.getMinutes()),
    ss: pad2(now.getSeconds()),
    s: String(now.getSeconds()),
  };
  return String(template || '').replace(DATE_TOKEN_RE, (match, token) => {
    return Object.prototype.hasOwnProperty.call(map, token) ? map[token] : match;
  });
}

function normalizeScheduleRule(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let start = typeof raw.start === 'string' ? raw.start.trim() : '';
  let end = typeof raw.end === 'string' ? raw.end.trim() : '';
  if (!DATE_KEY_RE.test(start)) return null;
  if (end && !DATE_KEY_RE.test(end)) end = '';
  const annual = raw.annual === true;
  if (!end) end = start;
  if (!annual && end < start) {
    const swap = start;
    start = end;
    end = swap;
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : crypto.randomUUID(),
    start,
    end,
    annual,
    text: typeof raw.text === 'string' ? raw.text.slice(0, 20000) : '',
  };
}

function normalizeContent(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const mode = ['static', 'date', 'schedule'].includes(src.mode) ? src.mode : 'static';
  const dateTemplate =
    typeof src.dateTemplate === 'string'
      ? src.dateTemplate.slice(0, 1000)
      : DEFAULT_DATE_TEMPLATE;
  const schedule = Array.isArray(src.schedule)
    ? src.schedule.map(normalizeScheduleRule).filter(Boolean).slice(0, 50)
    : [];
  return { mode, dateTemplate, schedule };
}

function scheduleRuleMatches(rule, now = new Date()) {
  if (!rule || !rule.start) return false;
  if (!rule.annual) {
    const today = todayKey(now);
    return today >= rule.start && today <= (rule.end || rule.start);
  }
  const monthDay = todayKey(now).slice(5);
  const startMonthDay = rule.start.slice(5);
  const endMonthDay = (rule.end || rule.start).slice(5);
  if (startMonthDay <= endMonthDay) {
    return monthDay >= startMonthDay && monthDay <= endMonthDay;
  }
  // 跨年范围，例如 12-30 到 01-02
  return monthDay >= startMonthDay || monthDay <= endMonthDay;
}

function activeScheduleRule(box, now = new Date()) {
  const content = box && box.content;
  if (!content || content.mode !== 'schedule' || !Array.isArray(content.schedule)) return null;
  return content.schedule.find((rule) => scheduleRuleMatches(rule, now)) || null;
}

function effectiveText(box, now = new Date()) {
  if (!box) return '';
  const content = box.content;
  if (!content || content.mode === 'static') return box.text || '';
  if (content.mode === 'date') return renderDateTemplate(content.dateTemplate, now);
  const rule = activeScheduleRule(box, now);
  return renderDateTemplate(rule ? rule.text : box.text, now);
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
    visible: raw.visible !== false,
    alwaysOnTop: raw.alwaysOnTop === true,
    x: Number.isFinite(raw.x) ? raw.x : 120,
    y: Number.isFinite(raw.y) ? raw.y : 120,
    w: Number.isFinite(raw.w) ? raw.w : 360,
    h: Number.isFinite(raw.h) ? raw.h : 140,
    style: normalizeStyle(raw.style),
    content: normalizeContent(raw.content),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  });
}

function normalizePreset(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 40)
      : '预设文本框';
  return {
    id: raw.id,
    name,
    text: typeof raw.text === 'string' ? raw.text.slice(0, 20000) : '',
    w: Math.round(clampNum(raw.w, 120, 3000, 360)),
    h: Math.round(clampNum(raw.h, 60, 3000, 140)),
    style: normalizeStyle(raw.style),
    content: normalizeContent(raw.content),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
  };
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
    state.presets = Array.isArray(data.presets)
      ? data.presets.map(normalizePreset).filter(Boolean)
      : [];
    if (data.settings && typeof data.settings === 'object') {
      state.settings = { ...state.settings, ...data.settings };
    }
    state.settings.autoLaunch = !!state.settings.autoLaunch;
    state.settings.autoHideChrome = state.settings.autoHideChrome !== false;
    state.settings.importedFonts = Array.isArray(state.settings.importedFonts)
      ? state.settings.importedFonts.filter(
          (record) =>
            record && typeof record === 'object' && typeof record.fileName === 'string'
        )
      : [];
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

/* ---------------------------------- 字体 ---------------------------------- */

function refreshCustomFonts() {
  const presetFonts = listPresetFonts(PRESET_FONT_DIR);
  const result = listImportedFonts(USER_FONT_DIR, state.settings.importedFonts);

  const presetHashes = new Set(presetFonts.map((font) => font.hash));
  const importedFonts = result.fonts.filter((font) => !presetHashes.has(font.hash));
  const validHashes = new Set(importedFonts.map((font) => font.hash));
  const validRecords = result.records.filter((record) => validHashes.has(record.hash));

  if (validRecords.length !== state.settings.importedFonts.length) {
    state.settings.importedFonts = validRecords;
    scheduleSave();
  }

  customFonts = [...presetFonts, ...importedFonts];
  return customFonts;
}

/* ---------------------------------- 状态广播 ------------------------------- */

function snapshot() {
  const now = new Date();
  const boxes = state.boxes.map((box) => {
    const rule = activeScheduleRule(box, now);
    return {
      ...box,
      displayText: effectiveText(box, now),
      activeRuleId: rule ? rule.id : '',
    };
  });
  return {
    boxes,
    presets: state.presets,
    customFonts,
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

let lastContentSignature = '';
let contentTimer = null;

function contentSignature(now = new Date()) {
  return state.boxes
    .map((box) => `${box.id}\u0002${effectiveText(box, now)}`)
    .join('\u0001');
}

function startContentWatcher() {
  if (contentTimer) return;
  lastContentSignature = contentSignature();
  contentTimer = setInterval(() => {
    if (!state.boxes.some((box) => box.content && box.content.mode !== 'static')) return;
    const signature = contentSignature();
    if (signature === lastContentSignature) return;
    lastContentSignature = signature;
    broadcast();
  }, 1000);
}

function broadcast() {
  sendState(controlWin);
  for (const win of boxWindows.values()) sendState(win);
  scheduleTrayUpdate();
  lastContentSignature = contentSignature();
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
    if (box.locked || box.visible === false) continue;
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
    state.boxes.some((box) => !box.locked && box.visible !== false);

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
    const current = getBox(box.id);
    if (current && current.visible === false) {
      win.hide();
      return;
    }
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
    visible: true,
    alwaysOnTop: false,
    x: 0,
    y: 0,
    w: Number.isFinite(partial.w) ? partial.w : 360,
    h: Number.isFinite(partial.h) ? partial.h : 140,
    style,
    content: normalizeContent(partial.content),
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
  if (!win || win.isDestroyed() || !box || box.visible === false) return false;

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

    if (patch.content && typeof patch.content === 'object' && !Array.isArray(patch.content)) {
      box.content = normalizeContent({ ...box.content, ...patch.content });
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

    if (typeof patch.visible === 'boolean' && patch.visible !== box.visible) {
      box.visible = patch.visible;
      if (resizeSession && resizeSession.id === id) stopResizeSession();

      if (box.visible) {
        const win = boxWindows.get(id);
        if (win && !win.isDestroyed()) {
          if (win.isMinimized()) win.restore();
          win.showInactive();
          applyLock(box);
          applyTop(box);
          sendState(win);
        } else {
          createBoxWindow(box);
        }
      } else {
        const win = boxWindows.get(id);
        if (win && !win.isDestroyed()) win.hide();
      }
      ensureHoverWatcher();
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

  ipcMain.handle('preset:save', (_event, boxId) => {
    const box = getBox(boxId);
    if (!box) return null;

    const firstLine = (box.text || '')
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean);

    const preset = {
      id: crypto.randomUUID(),
      name: (firstLine || '空白预设').slice(0, 40),
      text: box.text,
      w: Math.round(box.w),
      h: Math.round(box.h),
      style: JSON.parse(JSON.stringify(box.style)),
      content: JSON.parse(JSON.stringify(box.content)),
      createdAt: Date.now(),
    };

    state.presets.unshift(preset);
    if (state.presets.length > 50) state.presets.length = 50;
    scheduleSave();
    broadcast();
    return preset;
  });

  ipcMain.handle('preset:create', (_event, presetId) => {
    const preset = state.presets.find((item) => item.id === presetId);
    if (!preset) return '';

    const content = normalizeContent(preset.content);
    content.schedule = content.schedule.map((rule) => ({
      ...rule,
      id: crypto.randomUUID(),
    }));

    const box = createBox({
      text: preset.text,
      w: preset.w,
      h: preset.h,
      style: JSON.parse(JSON.stringify(preset.style)),
      content,
    });
    return box.id;
  });

  ipcMain.handle('preset:delete', (_event, presetId) => {
    const index = state.presets.findIndex((item) => item.id === presetId);
    if (index === -1) return false;
    state.presets.splice(index, 1);
    scheduleSave();
    broadcast();
    return true;
  });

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

  ipcMain.handle('fonts:list', async () => {
    const data = await listFonts();
    return { ...data, customFonts };
  });

  ipcMain.handle('dialog:import-fonts', async () => {
    const options = {
      title: '导入字体',
      buttonLabel: '导入',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '字体文件', extensions: ['ttf', 'otf'] }],
    };
    const result = controlWin
      ? await dialog.showOpenDialog(controlWin, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths.length) return { canceled: true };

    const outcome = importFontFiles(result.filePaths, {
      userDir: USER_FONT_DIR,
      importedFonts: state.settings.importedFonts,
      existingFonts: customFonts,
    });

    if (outcome.imported.length) {
      refreshCustomFonts();
      scheduleSave();
      broadcast();
    }
    return { canceled: false, ...outcome };
  });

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
    if (result.canceled || !result.filePaths.length) return { canceled: true };

    const showDialog = (dialogOptions) =>
      controlWin && !controlWin.isDestroyed()
        ? dialog.showMessageBox(controlWin, dialogOptions)
        : dialog.showMessageBox(dialogOptions);

    const source = result.filePaths[0];
    let info = null;
    try {
      const stat = fs.statSync(source);
      if (stat.size > 50 * 1024 * 1024) {
        const message = '图片超过 50 MB，无法作为背景使用';
        await showDialog({
          type: 'error',
          title: '背景图片太大',
          message,
          detail: '请先压缩图片，或换一张更小的图片。',
          buttons: ['知道了'],
        });
        return { canceled: true, error: message };
      }
      info = inspectImage(source);
    } catch (error) {
      const message = '无法读取这张图片';
      await showDialog({
        type: 'error',
        title: '背景图片无法使用',
        message,
        detail: String(error && error.message ? error.message : error),
        buttons: ['知道了'],
      });
      return { canceled: true, error: message };
    }

    if (info.format === 'avif' && info.animated) {
      const message = '暂不支持动态 AVIF';
      await showDialog({
        type: 'error',
        title: '背景动图无法使用',
        message,
        detail: '请先把动图转成 WebP、GIF 或 APNG 再试。',
        buttons: ['知道了'],
      });
      return { canceled: true, error: message };
    }

    const structuralOver = [];
    if (info.animated) {
      if (info.width > 2048 || info.height > 2048) {
        structuralOver.push(`尺寸 ${info.width}×${info.height}（上限 2048×2048）`);
      }
      if (info.frames > 300) structuralOver.push(`${info.frames} 帧（上限 300 帧）`);
      if (info.durationMs > 30000) {
        structuralOver.push(`时长 ${(info.durationMs / 1000).toFixed(1)} 秒（上限 30 秒）`);
      }
    } else if (info.width > 8192 || info.height > 8192) {
      structuralOver.push(`尺寸 ${info.width}×${info.height}（上限 8192×8192）`);
    }

    if (structuralOver.length) {
      const message = '这张图片超过了背景上限';
      await showDialog({
        type: 'error',
        title: '背景图片太大',
        message,
        detail: `${structuralOver.join('\n')}\n\n请压缩或缩小尺寸后再试。`,
        buttons: ['知道了'],
      });
      return { canceled: true, error: message };
    }

    let chosenInfo = info;
    let optimizedPath = '';
    let conversion = null;

    // GIF / APNG 是天然无损的源，自动尝试转成更小的无损 WebP。
    // 只有帧信息、时长、像素全部校验一致，并且体积确实变小，才替换原文件。
    if (info.animated && (info.format === 'gif' || info.format === 'apng')) {
      const candidate = path.join(BG_DIR, `${crypto.randomUUID()}.webp`);
      try {
        const outcome = await optimizeAnimatedImage(source, info, candidate);
        if (outcome.ok) {
          optimizedPath = outcome.path;
          chosenInfo = {
            ...outcome.info,
            convertedFrom: info.format,
            lossless: true,
          };
          conversion = {
            from: info.format,
            to: 'webp',
            sourceBytes: outcome.sourceBytes,
            outputBytes: outcome.outputBytes,
            savedBytes: outcome.savedBytes,
          };
        }
      } catch (error) {
        console.warn('[image] 自动转换失败，保留原文件：', error);
      }
    }

    const cleanupOptimized = () => {
      if (!optimizedPath) return;
      try {
        fs.unlinkSync(optimizedPath);
      } catch {
        /* ignore */
      }
      optimizedPath = '';
    };

    const mb = (chosenInfo.bytes / 1024 / 1024).toFixed(1);
    const seconds = chosenInfo.durationMs
      ? (chosenInfo.durationMs / 1000).toFixed(1)
      : '';
    const over = [];
    const warnings = [];

    if (chosenInfo.animated) {
      if (chosenInfo.bytes > 30 * 1024 * 1024) over.push(`文件 ${mb} MB（上限 30 MB）`);
      if (chosenInfo.width > 2048 || chosenInfo.height > 2048) {
        over.push(`尺寸 ${chosenInfo.width}×${chosenInfo.height}（上限 2048×2048）`);
      }
      if (chosenInfo.frames > 300) over.push(`${chosenInfo.frames} 帧（上限 300 帧）`);
      if (chosenInfo.durationMs > 30000) {
        over.push(`时长 ${seconds} 秒（上限 30 秒）`);
      }

      if (chosenInfo.bytes > 8 * 1024 * 1024) {
        warnings.push(`文件 ${mb} MB（建议 8 MB 以内）`);
      }
      if (chosenInfo.width > 1280 || chosenInfo.height > 1280) {
        warnings.push(`尺寸 ${chosenInfo.width}×${chosenInfo.height}（建议 1280×1280 以内）`);
      }
      if (chosenInfo.frames > 120) {
        warnings.push(`${chosenInfo.frames} 帧（建议 120 帧以内）`);
      }
      if (chosenInfo.durationMs > 10000) {
        warnings.push(`时长 ${seconds} 秒（建议 10 秒以内）`);
      }
    } else if (chosenInfo.width > 8192 || chosenInfo.height > 8192) {
      over.push(`尺寸 ${chosenInfo.width}×${chosenInfo.height}（上限 8192×8192）`);
    }

    if (over.length) {
      cleanupOptimized();
      const message = '这张图片超过了背景上限';
      await showDialog({
        type: 'error',
        title: '背景图片太大',
        message,
        detail: `${over.join('\n')}\n\n请压缩、缩小尺寸或转成更小的 WebP 后再试。`,
        buttons: ['知道了'],
      });
      return { canceled: true, error: message };
    }

    if (warnings.length) {
      const choice = await showDialog({
        type: 'warning',
        title: '背景动图偏大',
        message: '这张动图可能会增加 CPU / GPU 占用',
        detail: `${warnings.join('\n')}\n\n建议控制在 8 MB、1280×1280、120 帧以内。`,
        buttons: ['仍然使用', '取消'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (choice.response !== 0) {
        cleanupOptimized();
        return { canceled: true };
      }
    }

    let url = '';
    if (optimizedPath) {
      url = pathToFileURL(optimizedPath).href;
    } else {
      let ext = (path.extname(source) || '').toLowerCase().replace(/[^.a-z0-9]/g, '');
      if (!ext) {
        ext =
          info.format === 'jpeg' ? '.jpg' : info.format === 'apng' ? '.png' : `.${info.format}`;
      }
      const dest = path.join(BG_DIR, `${crypto.randomUUID()}${ext}`);
      try {
        fs.mkdirSync(BG_DIR, { recursive: true });
        fs.copyFileSync(source, dest);
        url = pathToFileURL(dest).href;
      } catch (error) {
        console.warn('[image] 复制图片失败，直接引用原文件：', error);
        url = pathToFileURL(source).href;
      }
    }

    return {
      canceled: false,
      url,
      info: chosenInfo,
      warning: warnings.join('；'),
      conversion,
    };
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
  USER_FONT_DIR = path.join(CONFIG_DIR, 'fonts');
  PRESET_FONT_DIR = app.isPackaged
    ? path.join(process.resourcesPath, 'fonts', 'presets')
    : path.join(__dirname, '..', '..', 'resources', 'fonts', 'presets');
  try {
    fs.mkdirSync(BG_DIR, { recursive: true });
    fs.mkdirSync(USER_FONT_DIR, { recursive: true });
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
  refreshCustomFonts();

  registerIpc();

  const launchedAtLogin = process.argv.includes(AUTOSTART_ARG);

  if (!launchedAtLogin) createControlWindow();
  createTray();
  registerHotkeys();

  if (firstRun && state.boxes.length === 0) {
    createWelcomeBox();
  } else {
    for (const box of state.boxes) {
      if (box.visible !== false) createBoxWindow(box);
    }
  }

  app.on('second-instance', () => openControl());
  ensureHoverWatcher();
  startContentWatcher();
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
  if (contentTimer) {
    clearInterval(contentTimer);
    contentTimer = null;
  }
});

app.on('window-all-closed', () => {
  // 常驻托盘：不随窗口关闭退出
});

app.on('activate', () => openControl());
