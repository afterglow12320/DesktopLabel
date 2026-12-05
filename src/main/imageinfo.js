'use strict';

const fs = require('node:fs');

function readUInt24LE(buffer, offset) {
  return buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16);
}

function skipSubBlocks(buffer, offset) {
  let pos = offset;
  while (pos < buffer.length) {
    const size = buffer[pos++];
    if (size === 0) break;
    pos += size;
  }
  return pos;
}

function inspectGif(buffer) {
  const width = buffer.readUInt16LE(6);
  const height = buffer.readUInt16LE(8);
  const packed = buffer[10];
  let pos = 13;
  if (packed & 0x80) pos += 3 * (1 << ((packed & 0x07) + 1));

  let frames = 0;
  let durationMs = 0;
  let pendingDelay = 0;
  // 没有 NETSCAPE 扩展的 GIF 只播放一次，Sharp 也把它报告为 loop = 1。
  let loop = 1;

  while (pos < buffer.length) {
    const marker = buffer[pos++];
    if (marker === 0x3b) break;

    if (marker === 0x21) {
      if (pos >= buffer.length) break;
      const label = buffer[pos++];
      if (label === 0xf9 && pos + 6 <= buffer.length) {
        const size = buffer[pos];
        if (size === 4) {
          pendingDelay = buffer.readUInt16LE(pos + 2);
          pos += 6;
        } else {
          pos = skipSubBlocks(buffer, pos);
        }
      } else if (
        label === 0xff &&
        pos + 16 <= buffer.length &&
        buffer[pos] === 0x0b &&
        buffer.toString('ascii', pos + 1, pos + 12) === 'NETSCAPE2.0' &&
        buffer[pos + 12] === 0x03 &&
        buffer[pos + 13] === 0x01
      ) {
        // NETSCAPE 里存的是「额外重复次数」，Sharp / WebP 用「总播放次数」。
        // 0 仍然表示无限循环；没有扩展的 GIF 只播放一次。
        const repeats = buffer.readUInt16LE(pos + 14);
        loop = repeats === 0 ? 0 : repeats + 1;
        pos = skipSubBlocks(buffer, pos);
      } else {
        pos = skipSubBlocks(buffer, pos);
      }
      continue;
    }

    if (marker === 0x2c) {
      if (pos + 9 > buffer.length) break;
      const imagePacked = buffer[pos + 8];
      pos += 9;
      if (imagePacked & 0x80) {
        pos += 3 * (1 << ((imagePacked & 0x07) + 1));
      }
      if (pos >= buffer.length) break;
      pos += 1; // LZW minimum code size
      pos = skipSubBlocks(buffer, pos);
      frames += 1;
      durationMs += (pendingDelay || 10) * 10;
      pendingDelay = 0;
      continue;
    }

    break;
  }

  return {
    width,
    height,
    animated: frames > 1,
    frames: Math.max(1, frames),
    durationMs,
    loop,
  };
}

function inspectPng(buffer) {
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  let pos = 8;
  let animated = false;
  let frames = 1;
  let durationMs = 0;
  let loop = 0;

  while (pos + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    const data = pos + 8;

    if (type === 'acTL' && data + 8 <= buffer.length) {
      animated = true;
      frames = Math.max(1, buffer.readUInt32BE(data));
      loop = buffer.readUInt32BE(data + 4);
    } else if (type === 'fcTL' && data + 24 <= buffer.length) {
      const delayNum = buffer.readUInt16BE(data + 20);
      const delayDen = buffer.readUInt16BE(data + 22);
      durationMs += delayDen ? (delayNum / delayDen) * 1000 : delayNum * 10;
    } else if (type === 'IEND') {
      break;
    }

    pos = data + length + 4;
  }

  return {
    width,
    height,
    animated,
    frames: animated ? frames : 1,
    durationMs: animated ? durationMs : 0,
    loop,
  };
}

function inspectWebp(buffer) {
  let width = 0;
  let height = 0;
  let animated = false;
  let frames = 0;
  let durationMs = 0;
  let loop = 0;
  let pos = 12;

  while (pos + 8 <= buffer.length) {
    const type = buffer.toString('ascii', pos, pos + 4);
    const size = buffer.readUInt32LE(pos + 4);
    const data = pos + 8;
    if (data + size > buffer.length) break;

    if (type === 'VP8X' && data + 10 <= buffer.length) {
      const flags = buffer[data];
      animated = (flags & 0x02) !== 0;
      width = 1 + readUInt24LE(buffer, data + 4);
      height = 1 + readUInt24LE(buffer, data + 7);
    } else if (type === 'VP8 ' && data + 10 <= buffer.length) {
      if (buffer[data + 3] === 0x9d && buffer[data + 4] === 0x01 && buffer[data + 5] === 0x2a) {
        width = buffer.readUInt16LE(data + 6) & 0x3fff;
        height = buffer.readUInt16LE(data + 8) & 0x3fff;
      }
    } else if (type === 'VP8L' && data + 5 <= buffer.length) {
      if (buffer[data] === 0x2f) {
        const b1 = buffer[data + 1];
        const b2 = buffer[data + 2];
        const b3 = buffer[data + 3];
        const b4 = buffer[data + 4];
        width = 1 + (b1 | ((b2 & 0x3f) << 8));
        height = 1 + ((b2 >> 6) | (b3 << 2) | ((b4 & 0x0f) << 10));
      }
    } else if (type === 'ANIM' && data + 6 <= buffer.length) {
      loop = buffer.readUInt16LE(data + 4);
    } else if (type === 'ANMF' && data + 15 <= buffer.length) {
      frames += 1;
      durationMs += readUInt24LE(buffer, data + 12);
    }

    pos = data + size + (size & 1);
  }

  return {
    width,
    height,
    animated: animated && frames > 0,
    frames: animated ? Math.max(1, frames) : 1,
    durationMs: animated ? durationMs : 0,
    loop,
  };
}

function inspectJpeg(buffer) {
  let pos = 2;
  while (pos + 9 < buffer.length) {
    if (buffer[pos] !== 0xff) {
      pos += 1;
      continue;
    }
    const marker = buffer[pos + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;

    const length = buffer.readUInt16BE(pos + 2);
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      return {
        width: buffer.readUInt16BE(pos + 7),
        height: buffer.readUInt16BE(pos + 5),
        animated: false,
        frames: 1,
        durationMs: 0,
      };
    }
    pos += 2 + length;
  }
  return { width: 0, height: 0, animated: false, frames: 1, durationMs: 0 };
}

function inspectBmp(buffer) {
  return {
    width: Math.abs(buffer.readInt32LE(18)),
    height: Math.abs(buffer.readInt32LE(22)),
    animated: false,
    frames: 1,
    durationMs: 0,
  };
}

function inspectAvif(buffer) {
  const majorBrand = buffer.toString('ascii', 8, 12);
  const ftypSize = Math.min(buffer.readUInt32BE(0), buffer.length);
  let animated = majorBrand === 'avis';

  for (let pos = 16; pos + 4 <= ftypSize; pos += 4) {
    if (buffer.toString('ascii', pos, pos + 4) === 'avis') {
      animated = true;
      break;
    }
  }

  let width = 0;
  let height = 0;
  const ispe = buffer.indexOf('ispe');
  if (ispe !== -1 && ispe + 16 <= buffer.length) {
    width = buffer.readUInt32BE(ispe + 8);
    height = buffer.readUInt32BE(ispe + 12);
  }

  return {
    width,
    height,
    animated,
    frames: animated ? 0 : 1,
    durationMs: 0,
  };
}

function inspectImage(filePath) {
  const stat = fs.statSync(filePath);
  const buffer = fs.readFileSync(filePath);
  let format = '';
  let result = null;

  if (
    buffer.length >= 6 &&
    (buffer.toString('ascii', 0, 6) === 'GIF87a' ||
      buffer.toString('ascii', 0, 6) === 'GIF89a')
  ) {
    format = 'gif';
    result = inspectGif(buffer);
  } else if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer.toString('ascii', 1, 4) === 'PNG'
  ) {
    format = 'png';
    result = inspectPng(buffer);
    if (result.animated) format = 'apng';
  } else if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    format = 'jpeg';
    result = inspectJpeg(buffer);
  } else if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    format = 'webp';
    result = inspectWebp(buffer);
  } else if (buffer.length >= 26 && buffer.toString('ascii', 0, 2) === 'BM') {
    format = 'bmp';
    result = inspectBmp(buffer);
  } else if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);
    const ftypSize = Math.min(buffer.readUInt32BE(0), buffer.length);
    let isAvif = brand === 'avif' || brand === 'avis';
    if (!isAvif) {
      for (let pos = 16; pos + 4 <= ftypSize; pos += 4) {
        const compatible = buffer.toString('ascii', pos, pos + 4);
        if (compatible === 'avif' || compatible === 'avis') {
          isAvif = true;
          break;
        }
      }
    }
    if (isAvif) {
      format = 'avif';
      result = inspectAvif(buffer);
    }
  }

  if (!format || !result) {
    throw new Error('不支持的图片格式，请使用 PNG / JPG / WebP / GIF / APNG / BMP / AVIF');
  }

  return {
    format,
    width: Math.max(0, Math.round(result.width || 0)),
    height: Math.max(0, Math.round(result.height || 0)),
    animated: !!result.animated,
    frames: Math.max(1, Math.round(result.frames || 1)),
    durationMs: Math.max(0, Math.round(result.durationMs || 0)),
    loop: Math.max(0, Math.round(result.loop || 0)),
    bytes: stat.size,
  };
}

module.exports = { inspectImage };
