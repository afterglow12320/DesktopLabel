'use strict';

const { execFile } = require('node:child_process');

/**
 * 系统字体枚举（Windows）。
 * 通过 PowerShell 调用 GDI+ InstalledFontCollection，可以拿到所有
 * 已安装字体（包括用户自己安装的字体），不需要额外依赖。
 */
const COMMON = [
  'Microsoft YaHei',
  'Microsoft YaHei UI',
  'SimSun',
  'SimHei',
  'KaiTi',
  'FangSong',
  'DengXian',
  'Segoe UI',
  'Microsoft JhengHei',
  'Arial',
  'Arial Black',
  'Calibri',
  'Cambria',
  'Comic Sans MS',
  'Consolas',
  'Courier New',
  'Georgia',
  'Impact',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
];

const ZH_LABELS = {
  'Microsoft YaHei': '微软雅黑',
  'Microsoft YaHei UI': '微软雅黑 UI',
  'Microsoft JhengHei': '微軟正黑體',
  'SimSun': '宋体',
  'NSimSun': '新宋体',
  'SimHei': '黑体',
  'KaiTi': '楷体',
  'FangSong': '仿宋',
  'DengXian': '等线',
  'LiSu': '隶书',
  'YouYuan': '幼圆',
  'STXihei': '华文细黑',
  'STKaiti': '华文楷体',
  'STSong': '华文宋体',
  'STZhongsong': '华文中宋',
  'STFangsong': '华文仿宋',
  'STHupo': '华文琥珀',
  'STXingkai': '华文行楷',
  'STLiti': '华文隶书',
  'STCaiyun': '华文彩云',
  'FZShuTi': '方正舒体',
  'FZYaoTi': '方正姚体',
};

const ZH_BY_LOWER = new Map(
  Object.entries(ZH_LABELS).map(([en, zh]) => [en.toLowerCase(), zh])
);

let cache = null;

function psListFonts() {
  const script = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Drawing',
    '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }',
  ].join('; ');

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve([]);
          return;
        }
        const names = String(stdout)
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        resolve(names);
      }
    );
  });
}

async function listFonts() {
  if (cache) return cache;

  let names = await psListFonts();
  names = [...new Set(names)].filter((name) => !name.startsWith('@'));

  if (!names.length) {
    names = COMMON.slice();
  }

  const fonts = names.map((name) => ({
    name,
    zh: ZH_BY_LOWER.get(name.toLowerCase()) || '',
  }));

  fonts.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  cache = { fonts, common: COMMON };
  return cache;
}

module.exports = { listFonts, COMMON };
