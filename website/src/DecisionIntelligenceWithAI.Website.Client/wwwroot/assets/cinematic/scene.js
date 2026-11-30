import * as THREE from './vendor/three-r187/three.module.js';
import { INTRO, STAGES, TIMELINE, DURATION } from './story.js';
import { renderComposite } from './composite.js';
import { containImage, layoutStageCard } from './layout.js';

// Scene state is sampled from story time. No camera or visual effect depends
// on the number of frames rendered, so a paused tab resumes without a jump.
const TWO_PI = Math.PI * 2;
const PANEL_WIDTH = 13.4;
const PANEL_HEIGHT = 10.05;
const TEXTURE_WIDTH = 1024;
const TEXTURE_HEIGHT = 768;
const INTRO_STEPS = 24;
const INTRO_WIDE = { width: 1440, height: 810 };
const INTRO_COMPACT = { width: 960, height: 1200 };
const OPENING_FLIGHT_SECONDS = 0.6;
const STATIONS = [
  [0, 0, 4],             // The opening question.
  [-18, 5, -7],          // A decision-making quotation.
  [-8, 13, -22],         // Framing.
  [12, 11, -34],         // Evidence.
  [27, -1, -25],         // Execution.
  [18, -13, -10],        // Communication.
  [-3, -13, -4],         // Assurance and feedback.
  [-20, -7, 6],          // AI as a supporting tool.
];

const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, Number(value) || 0));
const smooth = value => {
  const t = clamp(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const mix = (a, b, t) => a + (b - a) * t;

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function roundedPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function normalizedPalette(value = {}) {
  const pick = (key, fallback) => typeof value[key] === 'string' && value[key].trim() ? value[key].trim() : fallback;
  return {
    paper: pick('paper', '#f7f5ef'), panel: pick('panel', '#fbfaf6'),
    ink: pick('ink', '#36342f'), heading: pick('heading', '#2c2b27'),
    muted: pick('muted', '#6b685e'), line: pick('line', '#d7d3c8'),
    accent: pick('accent', '#3d6252'),
    serif: pick('serif', 'Georgia, "Times New Roman", serif'),
    sans: pick('sans', 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'),
    mono: pick('mono', 'ui-monospace, Menlo, Consolas, monospace'),
  };
}

function stageIndex(stage) {
  const identity = `${stage?.id || ''} ${stage?.title || ''}`.toLowerCase();
  if (/fram/.test(identity)) return 0;
  if (/gather|intelligence|evidence/.test(identity)) return 1;
  if (/execut/.test(identity)) return 2;
  if (/communicat/.test(identity)) return 3;
  if (/assur/.test(identity)) return 4;
  return Math.round(clamp(stage?.index, 0, 4));
}

export function createScene(canvas, { width, height, pixelRatio = 1, palette: initialPalette, images = new Map() } = {}) {
  const resources = new Set();
  const keep = resource => { resources.add(resource); return resource; };
  const layers = [];
  const cards = [];
  let renderer;
  let disposed = false;
  let palette = normalizedPalette(initialPalette);
  let compact = (Number(width) || canvas.clientWidth || 800) < 620;
  let themeRevision = 0;
  let lastFrame = { time: 0, introProgress: 0, loop: 0 };
  let quotation = { text: 'Better decisions begin with better questions.', author: '' };
  const stages = STAGES.map(stage => ({ ...stage }));
  const stageImages = new Map(images);
  const stageLayouts = [];
  let measurementContext;
  // Routes and scenery never share a depth pass with the reading surfaces.
  // A connector can therefore pass in front of another station in world space
  // without ever drawing across that station's projected panel interior.
  const backgroundScene = new THREE.Scene();
  const panelScene = new THREE.Scene();
  panelScene.background = null;
  panelScene.fog = null;
  const camera = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 180);
  const scratchPosition = new THREE.Vector3();
  const scratchTarget = new THREE.Vector3();
  const scratchHead = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const lineMaterials = [];

  function tint(a, b, amount) {
    return new THREE.Color(a).lerp(new THREE.Color(b), amount).getStyle();
  }

  function font(ctx, size, family = 'sans', weight = 400) {
    ctx.font = `${weight} ${size}px ${palette[family]}`;
    ctx.textBaseline = 'alphabetic';
  }

  function label(ctx, value, x, y, size = 26, color = palette.muted, options = {}) {
    font(ctx, size, options.family || 'sans', options.weight || 500);
    ctx.fillStyle = color;
    ctx.textAlign = options.align || 'left';
    ctx.fillText(String(value ?? ''), x, y);
  }

  // Wrapping uses measured glyph widths rather than a character-count estimate,
  // including for the existing site font stacks on Windows and macOS.
  function linesFor(ctx, value, maximumWidth) {
    const lines = [];
    for (const paragraph of String(value ?? '').split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(candidate).width > maximumWidth) {
          lines.push(line);
          line = word;
        } else line = candidate;
      }
      lines.push(line);
    }
    return lines;
  }

  function paragraph(ctx, value, x, y, maximumWidth, { size = 54, lineHeight = 68, family = 'sans', color = palette.ink, weight = 400, maxLines = 5, align = 'left' } = {}) {
    font(ctx, size, family, weight);
    const lines = linesFor(ctx, value, maximumWidth);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    const visible = lines.slice(0, maxLines);
    visible.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight));
    return y + visible.length * lineHeight;
  }

  function stroke(ctx, color = palette.line, width = 2) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  function base(ctx, kicker) {
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    roundedPath(ctx, 1, 1, width - 2, height - 2, 28);
    ctx.fillStyle = palette.panel;
    ctx.fill();
    stroke(ctx, palette.line, 1);
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(60, 54, 40, 4);
    if (!compact) label(ctx, kicker, 60, 104, 26, palette.accent, { weight: 600 });
  }

  function createSurface(textureWidth, textureHeight) {
    const surface = document.createElement('canvas');
    surface.width = textureWidth;
    surface.height = textureHeight;
    const ctx = surface.getContext('2d');
    if (!ctx) throw new Error('The cinematic needs a 2D canvas drawing context.');
    const texture = keep(new THREE.CanvasTexture(surface));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return { surface, ctx, texture };
  }

  function createLayer(worldWidth, worldHeight, painter, textureWidth = TEXTURE_WIDTH, textureHeight = TEXTURE_HEIGHT, { opaque = false } = {}) {
    const { surface, ctx, texture } = createSurface(textureWidth, textureHeight);
    const material = keep(new THREE.MeshBasicMaterial({
      map: texture, transparent: !opaque, depthWrite: opaque, depthTest: true,
      alphaTest: opaque ? 0.5 : 0, alphaToCoverage: opaque,
      fog: !opaque, toneMapped: false,
    }));
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(worldWidth, worldHeight)), material);
    const layer = { surface, ctx, texture, mesh, painter, worldWidth, worldHeight, key: null };
    layers.push(layer);
    return layer;
  }

  function paint(layer, key) {
    const nextKey = `${themeRevision}:${key}`;
    if (layer.key === nextKey) return;
    layer.painter(layer.ctx, key);
    layer.texture.needsUpdate = true;
    layer.key = nextKey;
  }

  function createCard(position, painter, index, layout = null) {
    const group = new THREE.Group();
    group.position.fromArray(position);
    // One unlit textured plane is the whole card. Its filled interior writes
    // depth normally; alpha-tested rounded corners remain outside its silhouette.
    const textureWidth = layout?.width || TEXTURE_WIDTH;
    const textureHeight = layout?.height || TEXTURE_HEIGHT;
    const worldHeight = layout ? PANEL_WIDTH * textureHeight / textureWidth : PANEL_HEIGHT;
    const face = createLayer(PANEL_WIDTH, worldHeight, painter, textureWidth, textureHeight, { opaque: true });
    group.add(face.mesh);
    group.name = `decision-cinematic-station-${index}`;
    panelScene.add(group);
    cards.push({ group, face });
    return face;
  }

  function paintQuestion(ctx, step) {
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    const wash = ctx.createLinearGradient(0, 0, width, height);
    wash.addColorStop(0, palette.panel);
    wash.addColorStop(1, tint(palette.panel, palette.accent, 0.075));
    roundedPath(ctx, 1, 1, width - 2, height - 2, compact ? 28 : 30);
    ctx.fillStyle = wash;
    ctx.fill();
    stroke(ctx, tint(palette.line, palette.accent, 0.12), 2);
    ctx.stroke();

    const textX = compact ? 78 : 92;
    label(ctx, INTRO.label, textX, compact ? 148 : 168, compact ? 48 : 32, palette.accent, { weight: 600 });
    INTRO.question.forEach((line, index) => {
      const color = index === INTRO.question.length - 1 ? palette.accent : palette.heading;
      label(ctx, line, textX, (compact ? 278 : 286) + index * (compact ? 102 : 99), compact ? 103 : 100,
        color, { family: 'serif', weight: 400 });
    });
    paragraph(ctx, INTRO.detail, textX, compact ? 602 : 588, compact ? 804 : 620, {
      size: compact ? 51 : 37, lineHeight: compact ? 67 : 49, color: palette.ink,
    });

    ctx.beginPath();
    ctx.moveTo(compact ? 78 : 816, compact ? 800 : 116);
    ctx.lineTo(compact ? 882 : 816, compact ? 800 : 694);
    stroke(ctx, tint(palette.line, palette.panel, 0.3), 2);
    ctx.stroke();
    paintDecisionRoute(ctx, smooth(step / INTRO_STEPS));
  }

  function paintDecisionRoute(ctx, progress) {
    const left = compact ? 166 : 900;
    const right = compact ? 742 : 1254;
    const middle = compact ? 988 : 405;
    const spread = compact ? 98 : 132;
    const merge = right - (compact ? 122 : 87);
    const routeColor = tint(palette.line, palette.accent, 0.44);

    ctx.beginPath();
    for (const offset of [-spread, 0, spread]) {
      ctx.moveTo(left, middle + offset);
      ctx.bezierCurveTo(left + (merge - left) * 0.58, middle + offset, left + (merge - left) * 0.58, middle, merge, middle);
    }
    ctx.lineTo(right, middle);
    stroke(ctx, routeColor, compact ? 4 : 3);
    ctx.stroke();

    const leadingEdge = mix(left, right, progress);
    ctx.beginPath();
    ctx.moveTo(left, middle);
    ctx.lineTo(leadingEdge, middle);
    stroke(ctx, palette.accent, compact ? 7 : 5);
    ctx.stroke();

    for (const offset of [-spread, 0, spread]) {
      ctx.beginPath();
      ctx.arc(left, middle + offset, compact ? 13 : 11, 0, TWO_PI);
      ctx.fillStyle = offset === 0 ? palette.accent : palette.panel;
      ctx.fill();
      stroke(ctx, offset === 0 ? palette.accent : routeColor, compact ? 4 : 3);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(right, middle, compact ? 62 : 58, 0, TWO_PI);
    stroke(ctx, tint(palette.line, palette.accent, 0.33), 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(right, middle, compact ? 38 : 34, 0, TWO_PI);
    ctx.fillStyle = palette.panel;
    ctx.fill();
    stroke(ctx, palette.accent, compact ? 4 : 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(right, middle, compact ? 15 : 14, 0, TWO_PI);
    ctx.fillStyle = tint(palette.line, palette.accent, 0.35 + 0.65 * progress);
    ctx.fill();
  }

  function paintQuote(ctx) {
    base(ctx, 'A MOMENT TO RECONSIDER');
    label(ctx, '“', 52, 260, 170, tint(palette.accent, palette.panel, 0.28), { family: 'serif' });
    const content = String(quotation.text || '').replace(/^[“"]|[”"]$/g, '');
    font(ctx, 65, 'serif');
    let quoteSize = compact ? 70 : 65;
    // Short quotations stay comfortably readable on a small 4:3 player.
    if (linesFor(ctx, content, 866).length > 4) quoteSize = compact ? 64 : 57;
    const bottom = paragraph(ctx, content, 78, 272, 866, { size: quoteSize, family: 'serif', lineHeight: quoteSize * 1.22, color: palette.heading, maxLines: 5 });
    if (quotation.author) label(ctx, `— ${quotation.author}`, 82, Math.min(compact ? 704 : 618, bottom + 30), compact ? 64 : 36, palette.accent, { family: 'serif' });
  }

  function stageImage(index) {
    const image = stageImages.get(stages[index].id);
    const width = Number(image?.naturalWidth || image?.width);
    const height = Number(image?.naturalHeight || image?.height);
    return image && image.complete !== false && width > 0 && height > 0 ? image : null;
  }

  function stageLayout(index) {
    return layoutStageCard({
      compact, title: stages[index].title, detail: stages[index].detail,
      hasImage: !!stageImage(index),
      measure(text, size, family) {
        font(measurementContext, size, family);
        return measurementContext.measureText(text).width;
      },
    });
  }

  function resizeCard(layer, { width, height }) {
    if (layer.surface.width !== width || layer.surface.height !== height) {
      const previousTexture = layer.texture;
      Object.assign(layer, createSurface(width, height));
      layer.mesh.material.map = layer.texture;
      layer.mesh.material.needsUpdate = true;
      resources.delete(previousTexture);
      previousTexture.dispose();
    }
    const worldHeight = PANEL_WIDTH * height / width;
    if (layer.worldWidth !== PANEL_WIDTH || layer.worldHeight !== worldHeight) {
      const previousGeometry = layer.mesh.geometry;
      layer.mesh.geometry = keep(new THREE.PlaneGeometry(PANEL_WIDTH, worldHeight));
      resources.delete(previousGeometry);
      previousGeometry.dispose();
      layer.worldWidth = PANEL_WIDTH;
      layer.worldHeight = worldHeight;
    }
    layer.key = null;
  }

  function updateStageLayout(index) {
    const layout = stageLayout(index);
    stageLayouts[index] = layout;
    const layer = cards[index + 2]?.face;
    if (layer) resizeCard(layer, layout);
    return layout;
  }

  function paintStageText(ctx, layout) {
    const draw = (block, family, color) => {
      font(ctx, block.size, family);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      block.lines.forEach((line, index) => ctx.fillText(line, layout.text.x, block.top + block.size + index * block.leading));
    };
    draw(layout.text.title, 'serif', palette.heading);
    draw(layout.text.detail, 'sans', palette.ink);
  }

  function paintStage(ctx, index) {
    let layout = stageLayouts[index];
    base(ctx, '');
    paintStageText(ctx, layout);
    const image = stageImage(index);
    if (!image || !layout.imageBox) return;
    const rect = containImage(Number(image.naturalWidth || image.width), Number(image.naturalHeight || image.height), layout.imageBox);
    if (!rect) return;
    try {
      // The entire source is drawn without a clipping path, transformation,
      // source crop, or image frame. CanvasTexture's normal UVs keep it upright.
      ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height);
    } catch (error) {
      // Optional images must never take down the tour. A decoded image can
      // still become unavailable; repaint the whole card as a text layout.
      stageImages.delete(stages[index].id);
      layout = stageLayout(index);
      stageLayouts[index] = layout;
      base(ctx, '');
      paintStageText(ctx, layout);
      console.warn('A tour illustration is unavailable; its complete text remains visible.', error);
    }
  }

  function paintAi(ctx) {
    base(ctx, 'PUT THE FRAMEWORK TO WORK');
    const end = paragraph(ctx, 'Apply the process with AI', 60, compact ? 175 : 206, 900, { size: 76, family: 'serif', lineHeight: 86, maxLines: 2, color: palette.heading });
    paragraph(ctx, 'Prompts · Frameworks · Agents', 60, Math.max(340, end + 24), 900, { size: compact ? 70 : 56, lineHeight: 84, maxLines: 2 });
    roundedPath(ctx, 60, 564, 904, compact ? 96 : 76, 14);
    ctx.fillStyle = tint(palette.panel, palette.accent, 0.09);
    ctx.fill();
    label(ctx, 'You bring the judgment.', 512, compact ? 631 : 617, compact ? 70 : 43, palette.accent, { family: 'serif', align: 'center' });
  }

  let connectorCurve;
  let activeConnectorGeometry;
  let activeConnectorMaterial;
  let connectorHead;
  let particles;
  let particleSeeds;
  let particleMaterial;
  let hubLayer;

  function cameraPose(time) {
    let from = 0;
    let to = 0;
    let amount = 0;
    const flights = [
      [TIMELINE.quoteStart, TIMELINE.quoteStart + OPENING_FLIGHT_SECONDS, 0, 1],
      ...STAGES.map((stage, index) => {
        const start = TIMELINE.stagesStart + index * TIMELINE.stageDuration;
        return [start, start + 0.58, index + 1, index + 2];
      }),
      [TIMELINE.aiStart, TIMELINE.aiStart + 0.65, STAGES.length + 1, STAGES.length + 2],
    ];
    for (const [start, end, previous, next] of flights) {
      if (time < start) break;
      from = previous;
      to = next;
      amount = smooth((time - start) / (end - start));
    }
    const centerA = STATIONS[from];
    const centerB = STATIONS[to];
    const theta = TWO_PI * time / DURATION;
    const fit = index => {
      const layer = cards[index].face;
      const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      return Math.max(layer.worldHeight / 2 / tangent, layer.worldWidth / 2 / (tangent * camera.aspect)) * 1.15;
    };
    const distance = mix(fit(from), fit(to), amount);
    const arc = Math.sin(Math.PI * amount);
    const driftX = Math.sin(theta) * 0.13;
    const driftY = (Math.cos(theta) - 1) * 0.055;
    scratchTarget.set(mix(centerA[0], centerB[0], amount), mix(centerA[1], centerB[1], amount), mix(centerA[2], centerB[2], amount));
    scratchPosition.copy(scratchTarget);
    scratchPosition.x += driftX + arc * (to % 2 ? 0.9 : -0.9);
    scratchPosition.y += driftY + arc * 0.65;
    scratchPosition.z += distance + arc * 2.4;
    scratchTarget.x += driftX * 0.15;
    scratchTarget.y += driftY * 0.15;
    if (time >= TIMELINE.overviewStart) {
      // Pull out of the AI close-up to show the five connected stages, then
      // travel from that same overview pose back to the exact opening pose.
      // Returning from the overview (rather than the AI station) avoids a cut
      // at the return beat, and periodic drift makes the duration's end exactly
      // match the opening pose, including after a portrait-stage layout change.
      const overviewTarget = new THREE.Vector3(7, 0, -18);
      const frameworkFit = Math.max(...STAGES.map((stage, index) => fit(index + 2)));
      const overviewPosition = new THREE.Vector3(7, 3, Math.max(62, frameworkFit * 4.1));
      if (time < TIMELINE.returnStart) {
        const pullBack = smooth((time - TIMELINE.overviewStart) / (TIMELINE.returnStart - TIMELINE.overviewStart));
        scratchPosition.lerp(overviewPosition, pullBack);
        scratchTarget.lerp(overviewTarget, pullBack);
      } else {
        const returning = smooth((time - TIMELINE.returnStart) / (DURATION - TIMELINE.returnStart));
        const openingPosition = new THREE.Vector3(STATIONS[0][0] + driftX, STATIONS[0][1] + driftY, STATIONS[0][2] + fit(0));
        const openingTarget = new THREE.Vector3(STATIONS[0][0] + driftX * 0.15, STATIONS[0][1] + driftY * 0.15, STATIONS[0][2]);
        scratchPosition.copy(overviewPosition).lerp(openingPosition, returning);
        scratchTarget.copy(overviewTarget).lerp(openingTarget, returning);
      }
    }
    return { from, to, amount };
  }

  function revealSurroundings(time) {
    const opacity = time < TIMELINE.returnStart
      ? smooth((time - TIMELINE.quoteStart) / OPENING_FLIGHT_SECONDS)
      : 1 - smooth((time - TIMELINE.returnStart) / (DURATION - TIMELINE.returnStart));
    backgroundScene.visible = opacity > 0.05;
    for (let index = 1; index < cards.length; index++) {
      const { group, face } = cards[index];
      group.visible = opacity > 0.001;
      if (!group.visible) continue;
      const material = face.mesh.material;
      const fading = opacity < 1;
      if (material.transparent !== fading) {
        // Only the transition uses blending. Reading scenes keep their
        // original opaque depth pass once the camera arrives.
        material.transparent = fading;
        material.depthWrite = !fading;
        material.alphaToCoverage = !fading;
        material.alphaTest = fading ? 0.001 : 0.5;
        material.needsUpdate = true;
      }
      material.opacity = opacity;
    }
  }

  function themeMaterials() {
    backgroundScene.fog = new THREE.FogExp2(palette.paper, 0.0105);
    renderer.setClearColor(palette.paper, 1);
    lineMaterials.forEach(material => material.color.set(palette.accent));
    if (particleMaterial) particleMaterial.color.set(palette.accent);
  }

  function resize(nextWidth, nextHeight, nextPixelRatio = 1) {
    if (disposed) return;
    const w = Math.max(1, Number(nextWidth) || 1);
    const h = Math.max(1, Number(nextHeight) || 1);
    if (compact !== (w < 620)) {
      compact = w < 620;
      themeRevision++;
      resizeCard(cards[0].face, compact ? INTRO_COMPACT : INTRO_WIDE);
      STAGES.forEach((stage, index) => updateStageLayout(index));
    }
    renderer.setPixelRatio(clamp(nextPixelRatio, 0.5, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render(lastFrame);
  }

  function render(frame) {
    if (disposed) return;
    if (renderer.getContext().isContextLost()) throw new Error('The cinematic graphics context was lost.');
    lastFrame = frame || lastFrame;
    const time = clamp(lastFrame.time, 0, DURATION);
    if (lastFrame.quote?.text) quotation = { text: String(lastFrame.quote.text), author: String(lastFrame.quote.author || '') };
    if (lastFrame.stage) {
      const index = stageIndex(lastFrame.stage);
      const previous = stages[index];
      stages[index] = { ...stages[index], ...lastFrame.stage };
      if (previous.title !== stages[index].title || previous.detail !== stages[index].detail) updateStageLayout(index);
    }
    paint(cards[0].face, Math.floor(clamp(lastFrame.introProgress) * INTRO_STEPS));
    paint(cards[1].face, `${lastFrame.loop}:${quotation.text}:${quotation.author}`);
    for (let index = 0; index < STAGES.length; index++) paint(cards[index + 2].face, `${stages[index].title}:${stages[index].detail}:${stageImage(index)?.src || 'text'}`);
    paint(cards[STAGES.length + 2].face, 'ai');
    paint(hubLayer, 'hub');

    const pose = cameraPose(time);
    camera.position.copy(scratchPosition);
    camera.lookAt(scratchTarget);
    camera.updateMatrixWorld();
    const phase = TWO_PI * time / DURATION;
    cards.forEach(({ group }, index) => {
      // Slow small periodic movement preserves a seamless loop and still frame
      // reproducibility while keeping the main reading plane almost face-on.
      group.rotation.y = Math.sin(phase + index * 0.41) * 0.012;
      group.rotation.x = Math.sin(phase * 2 + index * 0.27) * 0.006;
    });
    revealSurroundings(time);
    const pathProgress = clamp((time - TIMELINE.stagesStart) / (TIMELINE.aiStart - TIMELINE.stagesStart));
    const segmentCount = activeConnectorGeometry.index.count;
    activeConnectorGeometry.setDrawRange(0, Math.floor(segmentCount * pathProgress / 6) * 6);
    connectorHead.visible = time >= TIMELINE.stagesStart && time < TIMELINE.returnStart;
    connectorHead.position.copy(connectorCurve.getPointAt(pathProgress, scratchHead));
    activeConnectorMaterial.opacity = time >= TIMELINE.returnStart ? 1 - smooth((time - TIMELINE.returnStart) / (DURATION - TIMELINE.returnStart)) : 0.72;
    particleSeeds.forEach((seed, index) => {
      dummy.position.copy(seed.position);
      dummy.position.x += Math.sin(phase + seed.phase) * 0.22;
      dummy.position.y += Math.cos(phase + seed.phase) * 0.27;
      dummy.rotation.set(phase + seed.phase, phase * 2, seed.phase);
      dummy.scale.setScalar(seed.scale);
      dummy.updateMatrix();
      particles.setMatrixAt(index, dummy.matrix);
    });
    particles.instanceMatrix.needsUpdate = true;
    renderComposite(renderer, backgroundScene, panelScene, camera);
    return pose;
  }

  function setTheme(nextPalette) {
    if (disposed) return;
    palette = normalizedPalette(nextPalette);
    themeRevision++;
    STAGES.forEach((stage, index) => updateStageLayout(index));
    themeMaterials();
    render(lastFrame);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const resource of resources) resource.dispose?.();
    resources.clear();
    layers.length = 0;
    cards.length = 0;
    stageLayouts.length = 0;
    stageImages.clear();
    measurementContext = null;
    backgroundScene.clear();
    panelScene.clear();
    renderer?.renderLists.dispose();
    renderer?.dispose();
  }

  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'default' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    measurementContext = document.createElement('canvas').getContext('2d');
    if (!measurementContext) throw new Error('The tour needs a text measurement context.');
    createCard(STATIONS[0], paintQuestion, 0, compact ? INTRO_COMPACT : INTRO_WIDE);
    createCard(STATIONS[1], paintQuote, 1);
    for (let index = 0; index < STAGES.length; index++) {
      const layout = updateStageLayout(index);
      createCard(STATIONS[index + 2], ctx => paintStage(ctx, index), index + 2, layout);
    }
    createCard(STATIONS[STAGES.length + 2], paintAi, STAGES.length + 2);

    const stagePoints = STATIONS.slice(2, STAGES.length + 2).map(([x, y, z]) => new THREE.Vector3(x, y - 1, z - 0.8));
    connectorCurve = new THREE.CatmullRomCurve3(stagePoints, true, 'catmullrom', 0.25);
    const tube = keep(new THREE.TubeGeometry(connectorCurve, 240, 0.035, 6, true));
    const guideMaterial = keep(new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.16, depthWrite: false }));
    lineMaterials.push(guideMaterial);
    backgroundScene.add(new THREE.Mesh(tube, guideMaterial));
    activeConnectorGeometry = keep(tube.clone());
    activeConnectorMaterial = keep(new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.72, depthWrite: false }));
    lineMaterials.push(activeConnectorMaterial);
    backgroundScene.add(new THREE.Mesh(activeConnectorGeometry, activeConnectorMaterial));
    const headMaterial = keep(new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.8 }));
    lineMaterials.push(headMaterial);
    connectorHead = new THREE.Mesh(keep(new THREE.SphereGeometry(0.09, 12, 8)), headMaterial);
    backgroundScene.add(connectorHead);

    // A quiet central hub makes assurance's return to framing a closed learning
    // loop rather than implying that five unrelated cards are a linear recipe.
    const hub = new THREE.Group();
    hub.position.set(7, -0.5, -27);
    const hubMaterial = keep(new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.22, depthWrite: false }));
    lineMaterials.push(hubMaterial);
    hub.add(new THREE.Mesh(keep(new THREE.TorusGeometry(2.2, 0.045, 6, 64)), hubMaterial));
    hubLayer = createLayer(4.3, 2, ctx => {
      ctx.clearRect(0, 0, 640, 300);
      label(ctx, 'Decision', 320, 118, 68, palette.accent, { family: 'serif', align: 'center' });
      label(ctx, 'quality', 320, 202, 68, palette.accent, { family: 'serif', align: 'center' });
    }, 640, 300);
    hub.add(hubLayer.mesh);
    backgroundScene.add(hub);
    for (const point of stagePoints) {
      const curve = new THREE.QuadraticBezierCurve3(hub.position.clone(), new THREE.Vector3((point.x + hub.position.x) / 2, (point.y + hub.position.y) / 2 + 1, Math.min(point.z, hub.position.z) - 2), point.clone());
      const geometry = keep(new THREE.BufferGeometry().setFromPoints(curve.getPoints(36)));
      const material = keep(new THREE.LineBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.12 }));
      lineMaterials.push(material);
      backgroundScene.add(new THREE.Line(geometry, material));
    }

    const random = randomFrom(20261129);
    const particleGeometry = keep(new THREE.IcosahedronGeometry(1, 0));
    particleMaterial = keep(new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.19, depthWrite: false }));
    particles = keep(new THREE.InstancedMesh(particleGeometry, particleMaterial, 48));
    particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    particles.frustumCulled = false;
    particleSeeds = Array.from({ length: 48 }, () => {
      let position;
      // Only place particles behind the front surfaces and outside each card's
      // projected reading corridor; they should never drift across the words.
      for (let attempt = 0; attempt < 100; attempt++) {
        position = new THREE.Vector3((random() - 0.5) * 68, (random() - 0.5) * 47, -43 + random() * 44);
        const blocksCard = STATIONS.some(center => Math.abs(position.x - center[0]) < 8 && Math.abs(position.y - center[1]) < 6.2 && position.z > center[2] - 1 && position.z < center[2] + 18);
        if (!blocksCard) break;
      }
      return { position, scale: 0.045 + random() * 0.10, phase: random() * TWO_PI };
    });
    backgroundScene.add(particles);
    themeMaterials();
    resize(width || canvas.clientWidth || 800, height || canvas.clientHeight || 600, pixelRatio);
    return { render, resize, setTheme, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
