'use strict';

const fs = require('node:fs');

/**
 * 读取 TTF / OTF / TTC 的 name 表，拿回字体家族名。
 * 只读取文件头部 + name 表，不解析字形，速度快、内存占用小。
 */
function isSfntVersion(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0x00 && buf[1] === 0x01 && buf[2] === 0x00 && buf[3] === 0x00) return true;
  const tag = buf.toString('ascii', 0, 4);
  return tag === 'OTTO' || tag === 'true' || tag === 'typ1';
}

function decodeNameString(platformID, bytes) {
  if (!bytes || bytes.length === 0) return '';
  let text = '';
  if (platformID === 3 || platformID === 0) {
    let value = bytes;
    if (value.length % 2 !== 0) value = value.subarray(0, value.length - 1);
    const swapped = Buffer.from(value);
    swapped.swap16();
    text = swapped.toString('utf16le');
  } else {
    // MacRoman / ISO 字体名，ASCII 部分足够用于显示
    text = bytes.toString('latin1');
  }
  return text.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim();
}

function languageScore(languageID, platformID) {
  let score = 0;
  if (languageID === 0x0804) score += 50; // zh-CN
  else if (languageID === 0x0404) score += 45; // zh-TW
  else if (languageID === 0x0c04) score += 40; // zh-HK
  else if (languageID === 0x1004) score += 35; // zh-SG
  else if (languageID === 0x0409) score += 25; // en-US
  if (platformID === 3) score += 20;
  if (platformID === 0) score += 15;
  return score;
}

function pickName(records, ids) {
  for (const id of ids) {
    const list = records.filter((record) => record.nameID === id && record.text);
    if (!list.length) continue;
    list.sort((a, b) => {
      return (
        languageScore(b.languageID, b.platformID) -
        languageScore(a.languageID, a.platformID)
      );
    });
    if (list[0].text) return list[0].text;
  }
  return '';
}

function readFontInfo(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(12);
    if (fs.readSync(fd, header, 0, 12, 0) < 12) return null;

    let base = 0;
    let numTables;
    if (header.toString('ascii', 0, 4) === 'ttcf') {
      const numFonts = header.readUInt32BE(8);
      if (!numFonts) return null;
      const offsetBuf = Buffer.alloc(4);
      fs.readSync(fd, offsetBuf, 0, 4, 12);
      base = offsetBuf.readUInt32BE(0);
      const sfntHeader = Buffer.alloc(12);
      if (fs.readSync(fd, sfntHeader, 0, 12, base) < 12) return null;
      if (!isSfntVersion(sfntHeader)) return null;
      numTables = sfntHeader.readUInt16BE(4);
    } else {
      if (!isSfntVersion(header)) return null;
      numTables = header.readUInt16BE(4);
    }

    if (!numTables || numTables > 1024) return null;

    const directory = Buffer.alloc(numTables * 16);
    if (fs.readSync(fd, directory, 0, directory.length, base + 12) < directory.length) {
      return null;
    }

    let nameOffset = -1;
    let nameLength = 0;
    for (let i = 0; i < numTables; i++) {
      const at = i * 16;
      const tag = directory.toString('ascii', at, at + 4);
      if (tag === 'name') {
        nameOffset = directory.readUInt32BE(at + 8);
        nameLength = directory.readUInt32BE(at + 12);
        break;
      }
    }
    if (nameOffset < 0 || nameLength <= 0 || nameLength > 16 * 1024 * 1024) {
      return null;
    }

    const nameTable = Buffer.alloc(nameLength);
    if (fs.readSync(fd, nameTable, 0, nameLength, nameOffset) < 10) return null;

    const count = nameTable.readUInt16BE(2);
    const stringOffset = nameTable.readUInt16BE(4);
    const records = [];

    for (let i = 0; i < count; i++) {
      const at = 6 + i * 12;
      if (at + 12 > nameTable.length) break;
      const platformID = nameTable.readUInt16BE(at);
      const encodingID = nameTable.readUInt16BE(at + 2);
      const languageID = nameTable.readUInt16BE(at + 4);
      const nameID = nameTable.readUInt16BE(at + 6);
      const length = nameTable.readUInt16BE(at + 8);
      const offset = nameTable.readUInt16BE(at + 10);
      const start = stringOffset + offset;
      if (start + length > nameTable.length) continue;
      const text = decodeNameString(platformID, nameTable.subarray(start, start + length));
      if (text) {
        records.push({ platformID, encodingID, languageID, nameID, text });
      }
    }

    const family = pickName(records, [16, 1]);
    const subfamily = pickName(records, [17, 2]);
    const fullName = pickName(records, [4]);
    const postscriptName = pickName(records, [6]);

    if (!family && !fullName) return null;
    return { family, subfamily, fullName, postscriptName };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

module.exports = { readFontInfo };
