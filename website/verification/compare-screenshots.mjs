// Read-only PNG comparison. No dependencies; writes metrics, never images.
// Pixel equality is supplementary evidence and does not establish that the
// intended URL/state was captured. Review the capture provenance and images.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await fs.readFile(path.join(directory, 'screenshot-manifest.json'), 'utf8'));
const root = path.join(directory, 'screenshots');
const round = number => Math.round(number * 1e6) / 1e6;

function decodePng(buffer) {
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  let width, height, colorType, bitDepth, interlace;
  const chunks = [];
  for (let offset = 8; offset < buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    }
    if (type === 'IDAT') chunks.push(data);
    offset += length + 12;
  }
  assert.equal(bitDepth, 8, 'Only 8-bit screenshots are supported');
  assert.equal(interlace, 0, 'Interlaced PNG not supported');
  assert([2, 6].includes(colorType), 'Only RGB/RGBA PNG screenshots are supported');
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(chunks));
  assert.equal(raw.length, (stride + 1) * height);
  const pixels = new Uint8Array(stride * height);
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const input = y * (stride + 1);
    const filter = raw[input];
    assert(filter <= 4, 'Invalid PNG filter');
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[row + x - channels] : 0;
      const above = y > 0 ? pixels[row + x - stride] : 0;
      const upperLeft = y > 0 && x >= channels ? pixels[row + x - stride - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = above;
      else if (filter === 3) predictor = Math.floor((left + above) / 2);
      else if (filter === 4) predictor = paeth(left, above, upperLeft);
      pixels[row + x] = (raw[input + 1 + x] + predictor) & 255;
    }
  }
  return { width, height, channels, pixels };
}

function metrics(a, b, box, dpr) {
  const [x0, y0, x1, y1] = box;
  let sum = 0, squared = 0, exact = 0, changed8 = 0, changed32 = 0;
  let minX = x1, minY = y1, maxX = -1, maxY = -1;
  const rowCounts = new Uint32Array(a.height);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const ai = (y * a.width + x) * a.channels;
    const bi = (y * b.width + x) * b.channels;
    let maximum = 0;
    for (let channel = 0; channel < 3; channel++) {
      const difference = Math.abs(a.pixels[ai + channel] - b.pixels[bi + channel]);
      maximum = Math.max(maximum, difference); sum += difference; squared += difference * difference;
    }
    if (maximum === 0) exact++;
    if (maximum > 8) {
      changed8++; rowCounts[y]++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    if (maximum > 32) changed32++;
  }
  const count = (x1 - x0) * (y1 - y0);
  const ranges = [];
  for (let y = y0; y < y1; y++) {
    if (rowCounts[y] < Math.max(2, (x1 - x0) * 0.002)) continue;
    const last = ranges.at(-1);
    if (last && y <= last[1] + dpr * 3) last[1] = y;
    else ranges.push([y, y]);
  }
  return {
    rgbMeanAbsoluteError: round(sum / (count * 3)),
    rgbRootMeanSquareError: round(Math.sqrt(squared / (count * 3))),
    exactPixelPercent: round(exact / count * 100),
    changedOver8Percent: round(changed8 / count * 100),
    changedOver32Percent: round(changed32 / count * 100),
    changedOver8BoundingBoxCss: changed8 ? [minX / dpr, minY / dpr, (maxX + 1) / dpr, (maxY + 1) / dpr] : null,
    changedRowRangesCss: ranges.map(([start, end]) => [start / dpr, (end + 1) / dpr]),
  };
}

function estimateShift(a, b, box) {
  const [x0, y0, x1, y1] = box;
  const score = dy => {
    let sum = 0, count = 0;
    for (let y = Math.max(y0, y0 - dy); y < Math.min(y1, y1 - dy); y += 8)
      for (let x = x0; x < x1; x += 8) {
        const ai = (y * a.width + x) * a.channels;
        const bi = ((y + dy) * b.width + x) * b.channels;
        for (let channel = 0; channel < 3; channel++) { sum += Math.abs(a.pixels[ai + channel] - b.pixels[bi + channel]); count++; }
      }
    return sum / count;
  };
  let best = { offsetDevicePixels: 0, sampledRgbMae: score(0) };
  const unaligned = best.sampledRgbMae;
  for (let dy = -80; dy <= 80; dy += 2) {
    const sampledRgbMae = score(dy);
    if (sampledRgbMae < best.sampledRgbMae) best = { offsetDevicePixels: dy, sampledRgbMae };
  }
  const center = best.offsetDevicePixels;
  for (let dy = Math.max(-80, center - 1); dy <= Math.min(80, center + 1); dy++) {
    const sampledRgbMae = score(dy);
    if (sampledRgbMae < best.sampledRgbMae) best = { offsetDevicePixels: dy, sampledRgbMae };
  }
  return { ...best, sampledRgbMae: round(best.sampledRgbMae), unalignedSampledRgbMae: round(unaligned), searchDevicePixelLimit: 80 };
}

const pairs = [];
for (const baseline of manifest.captures.filter(capture => capture.site === 'baseline')) {
  const replacement = manifest.captures.find(capture => capture.site === 'replacement' &&
    ['page', 'width', 'height', 'theme'].every(key => capture[key] === baseline[key]));
  assert(replacement, `Missing comparison for ${baseline.file}`);
  const [before, after] = await Promise.all([fs.readFile(path.join(root, baseline.file)), fs.readFile(path.join(root, replacement.file))]);
  const [a, b] = [decodePng(before), decodePng(after)];
  assert.equal(a.width, b.width); assert.equal(a.height, b.height);
  assert.equal(a.width, baseline.width * baseline.dpr); assert.equal(a.height, baseline.height * baseline.dpr);
  const full = [0, 0, a.width, a.height];
  const main = [baseline.width > 900 ? 292 * baseline.dpr : 0, 8, a.width - 12, a.height];
  const byteIdentical = before.equals(after);
  const result = { page: baseline.page, width: baseline.width, height: baseline.height, theme: baseline.theme,
    baseline: baseline.file, replacement: replacement.file, byteIdentical,
    baselineSha256: crypto.createHash('sha256').update(before).digest('hex'),
    replacementSha256: crypto.createHash('sha256').update(after).digest('hex'),
    fullImage: metrics(a, b, full, baseline.dpr), mainContent: metrics(a, b, main, baseline.dpr) };
  if (baseline.width > 900) result.fixedSidebar = metrics(a, b, [0, 0, 292 * baseline.dpr, a.height], baseline.dpr);
  if (!byteIdentical) result.verticalAlignment = estimateShift(a, b, main);
  pairs.push(result);
}
const result = {
  method: 'Decoded RGB pixels at identical viewport dimensions; thresholds use maximum channel difference (0–255). No image altered. Vertical alignment is a sampled ±80-device-pixel diagnostic, not a corrected image or pass criterion.',
  caveat: 'Metrics cannot prove intended route/scroll/state provenance. Byte-identical PNGs require capture provenance and human review; equality alone is not a blanket parity pass. Every metric is tied to the recorded PNG SHA-256 values.',
  pairCount: pairs.length,
  byteIdenticalPairCount: pairs.filter(pair => pair.byteIdentical).length,
  pairs,
};
await fs.writeFile(path.join(directory, 'screenshot-metrics.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ pairCount: result.pairCount, byteIdenticalPairCount: result.byteIdenticalPairCount,
  different: pairs.filter(pair => !pair.byteIdentical).map(pair => ({ page: pair.page, width: pair.width, theme: pair.theme,
    mainMae: pair.mainContent.rgbMeanAbsoluteError, mainChanged8: pair.mainContent.changedOver8Percent,
    sidebarMae: pair.fixedSidebar?.rgbMeanAbsoluteError, verticalAlignment: pair.verticalAlignment })) }, null, 2));
