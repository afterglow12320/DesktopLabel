'use strict';

const fs = require('node:fs');
const { inspectImage } = require('./imageinfo');

// 只有总像素数在这个范围内的动图才会自动转换。
// 这样解码帧和逐像素校验都不会占用过多内存，也能保证每次替换都做过无损校验。
const MAX_CONVERT_PIXELS = 16 * 1024 * 1024;

function loadSharp() {
  // 懒加载：不在应用启动时加载原生模块
  return require('sharp');
}

function loadUPNG() {
  return require('upng-js');
}

function totalPixels(info) {
  return Math.max(0, info.width) * Math.max(0, info.height) * Math.max(1, info.frames || 1);
}

function safeUnlink(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

function durationClose(first, second) {
  const a = Number(first) || 0;
  const b = Number(second) || 0;
  if (a === 0 && b === 0) return true;
  return Math.abs(a - b) <= Math.max(120, a * 0.05);
}

function metadataMatches(source, output) {
  return (
    output.format === 'webp' &&
    output.animated === true &&
    output.width === source.width &&
    output.height === source.height &&
    output.frames === source.frames &&
    output.loop === source.loop
  );
}

async function convertGif(source, outputPath, info, sharp) {
  const meta = await sharp(source, { animated: true }).metadata();
  if (!meta.pages || meta.pages < 2) throw new Error('不是动图');
  if (
    meta.width !== info.width ||
    meta.pageHeight !== info.height ||
    meta.pages !== info.frames
  ) {
    throw new Error('GIF 帧信息不一致');
  }
  if (Number.isFinite(meta.loop) && meta.loop !== info.loop) {
    throw new Error('GIF 循环次数不一致');
  }

  const pipeline = sharp(source, { animated: true });
  if (typeof pipeline.timeout === 'function') {
    pipeline.timeout({ seconds: 60 });
  }

  const options = { lossless: true, effort: 4 };
  if (Array.isArray(meta.delay) && meta.delay.length === meta.pages) {
    options.delay = meta.delay;
  }
  if (Number.isFinite(meta.loop)) options.loop = meta.loop;

  await pipeline.webp(options).toFile(outputPath);
  return { meta, rawFrames: null };
}

async function convertApng(source, outputPath, info, sharp, UPNG) {
  const decoded = UPNG.decode(fs.readFileSync(source));
  if (
    decoded.width !== info.width ||
    decoded.height !== info.height ||
    decoded.frames.length !== info.frames
  ) {
    throw new Error('APNG 帧信息不一致');
  }

  const rawFrames = UPNG.toRGBA8(decoded);
  if (!rawFrames.length) throw new Error('APNG 没有可读取的帧');

  const delays = decoded.frames.map((frame) =>
    Number.isFinite(frame.delay) ? Math.max(0, Math.round(frame.delay)) : 100
  );
  const pngFrames = rawFrames.map((buffer) =>
    Buffer.from(UPNG.encode([buffer], decoded.width, decoded.height, 0))
  );

  await sharp(pngFrames, { join: { animated: true } })
    .webp({
      lossless: true,
      effort: 4,
      delay: delays,
      loop: Number.isFinite(info.loop) ? info.loop : 0,
    })
    .toFile(outputPath);

  return { meta: null, rawFrames };
}

async function verifyPixels(source, outputPath, rawFrames, sharp) {
  const expected = rawFrames
    ? Buffer.concat(rawFrames.map((buffer) => Buffer.from(buffer)))
    : await sharp(source, { animated: true }).ensureAlpha().raw().toBuffer();
  const actual = await sharp(outputPath, { animated: true })
    .ensureAlpha()
    .raw()
    .toBuffer();
  return expected.length === actual.length && expected.equals(actual);
}

async function optimizeAnimatedImage(source, info, outputPath) {
  if (!info || !info.animated || !['gif', 'apng'].includes(info.format)) {
    return { ok: false, reason: 'unsupported' };
  }
  if (totalPixels(info) > MAX_CONVERT_PIXELS) {
    return { ok: false, reason: 'too-large' };
  }

  safeUnlink(outputPath);

  try {
    const sharp = loadSharp();
    let rawFrames = null;

    if (info.format === 'gif') {
      const result = await convertGif(source, outputPath, info, sharp);
      rawFrames = result.rawFrames;
    } else {
      const UPNG = loadUPNG();
      const result = await convertApng(source, outputPath, info, sharp, UPNG);
      rawFrames = result.rawFrames;
    }

    if (!fs.existsSync(outputPath)) throw new Error('转换没有生成文件');
    const outputInfo = inspectImage(outputPath);
    if (!metadataMatches(info, outputInfo)) throw new Error('转换后帧信息不一致');
    if (!durationClose(info.durationMs, outputInfo.durationMs)) {
      throw new Error('转换后时长不一致');
    }
    if (outputInfo.bytes >= info.bytes) {
      safeUnlink(outputPath);
      return {
        ok: false,
        reason: 'not-smaller',
        outputBytes: outputInfo.bytes,
        sourceBytes: info.bytes,
      };
    }

    const pixelsSame = await verifyPixels(source, outputPath, rawFrames, sharp);
    if (!pixelsSame) throw new Error('转换后像素不一致');

    return {
      ok: true,
      path: outputPath,
      info: outputInfo,
      sourceFormat: info.format,
      sourceBytes: info.bytes,
      outputBytes: outputInfo.bytes,
      savedBytes: info.bytes - outputInfo.bytes,
      lossless: true,
      verified: true,
    };
  } catch (error) {
    safeUnlink(outputPath);
    return {
      ok: false,
      reason: 'failed',
      error: String(error && error.message ? error.message : error),
    };
  }
}

module.exports = { optimizeAnimatedImage, MAX_CONVERT_PIXELS };
