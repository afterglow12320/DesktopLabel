'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { readFontInfo } = require('./fontfile');

const FONT_EXTS = new Set(['.ttf', '.otf']);
const MAX_FONT_BYTES = 120 * 1024 * 1024;

const fileCache = new Map();

function fileMeta(filePath) {
  const stat = fs.statSync(filePath);
  const key = `${filePath}\u0000${stat.size}\u0000${stat.mtimeMs}`;
  if (fileCache.has(key)) return fileCache.get(key);

  const buffer = fs.readFileSync(filePath);
  const hash = crypto.createHash('sha1').update(buffer).digest('hex');
  const info = readFontInfo(filePath);
  const meta = { hash, info };
  fileCache.set(key, meta);
  return meta;
}

function isSupportedFile(name) {
  return FONT_EXTS.has(path.extname(name).toLowerCase());
}

function familyForHash(hash) {
  return `DLF_${hash.slice(0, 12)}`;
}

function hasCjk(text) {
  return /[㐀-鿿豈-﫿]/.test(String(text || ''));
}

function fallbackName(filePath, info) {
  if (info) {
    const fullName = info.fullName || '';
    const family = info.family || '';
    // 有些字体的英文 Full Name 很“机器名”，中文 Family 反而更像用户认识的名字
    if (family && hasCjk(family) && fullName && !hasCjk(fullName)) return family;
    if (fullName) return fullName;
    if (family) return family;
  }
  return path.basename(filePath, path.extname(filePath));
}

function buildEntry(filePath, source, id, extra = {}) {
  const meta = fileMeta(filePath);
  const info = meta.info || {};
  return {
    id,
    source,
    family: familyForHash(meta.hash),
    name: extra.name || fallbackName(filePath, info),
    subfamily: info.subfamily || '',
    fileName: path.basename(filePath),
    originalName:
      extra.originalName !== undefined ? extra.originalName : path.basename(filePath),
    url: pathToFileURL(filePath).href,
    hash: meta.hash,
    addedAt: extra.addedAt || 0,
  };
}

function listPresetFonts(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }

  const entries = [];
  const seen = new Set();
  names
    .filter((name) => isSupportedFile(name))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    .forEach((name) => {
      const filePath = path.join(dir, name);
      try {
        if (!fs.statSync(filePath).isFile()) return;
        const entry = buildEntry(
          filePath,
          'preset',
          `preset-${path.basename(name, path.extname(name))}`
        );
        if (seen.has(entry.hash)) return;
        seen.add(entry.hash);
        entries.push(entry);
      } catch {
        /* ignore unreadable preset */
      }
    });
  return entries;
}

/**
 * 只保留真实存在的导入字体，并顺便清理失效/重复记录。
 */
function listImportedFonts(dir, importedRecords) {
  const entries = [];
  const validRecords = [];
  const seen = new Set();

  for (const record of Array.isArray(importedRecords) ? importedRecords : []) {
    if (!record || typeof record.fileName !== 'string') continue;
    if (path.basename(record.fileName) !== record.fileName) continue;
    if (!isSupportedFile(record.fileName)) continue;

    const filePath = path.join(dir, record.fileName);
    try {
      if (!fs.statSync(filePath).isFile()) continue;
      const entry = buildEntry(
        filePath,
        'imported',
        record.id || `import-${record.fileName}`,
        {
          name: record.name,
          addedAt: record.addedAt,
          originalName: record.originalName || '',
        }
      );
      if (seen.has(entry.hash)) continue;
      seen.add(entry.hash);
      entries.push(entry);
      validRecords.push({
        ...record,
        fileName: record.fileName,
        family: entry.family,
        hash: entry.hash,
        name: entry.name,
        originalName: record.originalName || '',
      });
    } catch {
      /* missing or unreadable file: drop this record */
    }
  }

  return { fonts: entries, records: validRecords };
}

/**
 * 导入用户选择的 .ttf / .otf 文件。
 * 会直接把记录 push 到 importedFonts，并返回结果摘要给 UI。
 */
function importFontFiles(paths, { userDir, importedFonts, existingFonts }) {
  const imported = [];
  const skipped = [];
  const errors = [];
  const seenHashes = new Set(
    (Array.isArray(existingFonts) ? existingFonts : [])
      .map((font) => font && font.hash)
      .filter(Boolean)
  );

  try {
    fs.mkdirSync(userDir, { recursive: true });
  } catch {
    return {
      imported,
      skipped,
      errors: [{ name: '', reason: '无法创建字体目录' }],
    };
  }

  for (const sourcePath of Array.isArray(paths) ? paths : []) {
    const baseName = path.basename(sourcePath);
    const ext = path.extname(sourcePath).toLowerCase();

    if (!FONT_EXTS.has(ext)) {
      errors.push({ name: baseName, reason: '仅支持 .ttf / .otf' });
      continue;
    }

    let buffer;
    try {
      const stat = fs.statSync(sourcePath);
      if (!stat.isFile()) throw new Error('不是文件');
      if (stat.size > MAX_FONT_BYTES) throw new Error('文件超过 120MB');
      buffer = fs.readFileSync(sourcePath);
    } catch (error) {
      errors.push({ name: baseName, reason: error.message || '读取失败' });
      continue;
    }

    const hash = crypto.createHash('sha1').update(buffer).digest('hex');
    if (seenHashes.has(hash)) {
      skipped.push({ name: baseName, reason: '已经存在相同字体' });
      continue;
    }

    const info = readFontInfo(sourcePath);
    if (!info) {
      errors.push({ name: baseName, reason: '无法识别的字体文件' });
      continue;
    }

    const id = crypto.randomUUID();
    const storedName = `${id}${ext}`;
    const destPath = path.join(userDir, storedName);
    try {
      fs.writeFileSync(destPath, buffer);
    } catch {
      errors.push({ name: baseName, reason: '保存字体文件失败' });
      continue;
    }

    const name = fallbackName(baseName, info);
    const entry = {
      id,
      fileName: storedName,
      originalName: baseName,
      name,
      family: familyForHash(hash),
      hash,
      addedAt: Date.now(),
    };
    importedFonts.push(entry);
    imported.push({ name, fileName: baseName });
    seenHashes.add(hash);
  }

  return { imported, skipped, errors };
}

module.exports = {
  listPresetFonts,
  listImportedFonts,
  importFontFiles,
  familyForHash,
};
