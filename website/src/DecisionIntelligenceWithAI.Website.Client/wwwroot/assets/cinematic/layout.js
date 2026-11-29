// Pure stage layout: measurements come from the drawing context, while image
// containment and text wrapping remain independently verifiable without WebGL.
export function wrapMeasuredText(value, maximumWidth, measure) {
  const lines = [];
  for (const paragraph of String(value ?? '').split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measure(candidate) <= maximumWidth) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
      // Long tokens are split rather than clipped; ordinary authored words stay
      // intact. Iterating code points also avoids splitting surrogate pairs.
      for (const character of word) {
        if (line && measure(line + character) > maximumWidth) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function containImage(sourceWidth, sourceHeight, box) {
  if (![sourceWidth, sourceHeight, box.width, box.height].every(value => Number.isFinite(value) && value > 0)) return null;
  const scale = Math.min(box.width / sourceWidth, box.height / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export function layoutStageCard({ compact, title, detail, hasImage, measure }) {
  const width = compact ? 1024 : 1440;
  const minimumHeight = compact ? 1280 : 1080;
  const padding = compact ? 72 : 80;
  const columnGap = 64;
  const titleSize = compact ? 80 : 82;
  const detailSize = 64;
  const titleLeading = Math.round(titleSize * 1.15);
  const detailLeading = 82;
  const textWidth = hasImage && !compact ? (width - padding * 2 - columnGap) / 2 : width - padding * 2;
  const titleLines = wrapMeasuredText(title, textWidth, text => measure(text, titleSize, 'serif'));
  const detailLines = wrapMeasuredText(detail, textWidth, text => measure(text, detailSize, 'sans'));
  const gap = compact ? 28 : 36;
  const textHeight = titleLines.length * titleLeading + gap + detailLines.length * detailLeading;
  let height = minimumHeight;
  let textTop;
  let imageBox = null;

  if (compact && hasImage) {
    textTop = 112;
    const imageTop = textTop + textHeight + 52;
    // Approved text fits the intended 4:5 card. Unusually large font metrics or
    // later longer copy gain height rather than silently losing authored words.
    height = Math.max(height, imageTop + 320 + padding);
    imageBox = { x: padding, y: imageTop, width: width - padding * 2, height: height - padding - imageTop };
  } else {
    height = Math.max(height, textHeight + padding * 2 + 40);
    textTop = (height - textHeight) / 2;
    if (hasImage) imageBox = { x: padding + textWidth + columnGap, y: padding, width: textWidth, height: height - padding * 2 };
  }

  return {
    width, height,
    text: {
      x: padding, width: textWidth, top: textTop, height: textHeight,
      title: { lines: titleLines, size: titleSize, leading: titleLeading, top: textTop },
      detail: { lines: detailLines, size: detailSize, leading: detailLeading, top: textTop + titleLines.length * titleLeading + gap },
    },
    imageBox,
  };
}
