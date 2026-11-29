import { frameAt, PlaybackClock, PlaybackIntent, STAGES } from './story.js';
import { bindActivation } from './activation.js';
import { createStageImageLoader } from './images.js';

// A component token allows disposal even after Blazor removes its DOM element.
const players = new Map();

// This module owns only the empty runtime host. Razor owns the poster,
// transcript and the rest of the reader; no reader nodes are moved or replaced.
export function mount(root, id) {
  if (!root?.isConnected) return;
  dispose(id);
  const host = root.querySelector('[data-cinematic-host]');
  const viewport = root.querySelector('.cinematic-viewport');
  if (!host || !viewport) return;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  host.setAttribute('role', 'button');
  host.setAttribute('tabindex', '0');
  host.setAttribute('aria-describedby', 'home-cinematic-instructions');
  host.dataset.ready = 'false';

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const clock = new PlaybackClock(performance.now(), false);
  const intent = new PlaybackIntent(motion.matches);
  const remove = [];
  let visible = !('IntersectionObserver' in window);
  let pageVisible = !document.hidden;
  let scene;
  let imageLoader;
  let pending;
  let raf = 0;
  let disposed = false;
  let failed = false;

  function listen(target, name, callback, options) {
    target.addEventListener(name, callback, options);
    remove.push(() => target.removeEventListener(name, callback, options));
  }

  function palette() {
    const css = getComputedStyle(document.documentElement);
    return Object.fromEntries(['paper', 'panel', 'ink', 'heading', 'muted', 'line', 'accent', 'serif', 'sans', 'mono']
      .map(name => [name, css.getPropertyValue('--' + name).trim()]));
  }

  function dimensions() {
    const box = viewport.getBoundingClientRect();
    const height = Math.max(1, box.height);
    canvas.style.height = height + 'px';
    return { width: Math.max(1, box.width), height, pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5) };
  }

  function updateInteractionState() {
    host.setAttribute('aria-label', failed ? 'Animation unavailable. A static description follows.' : intent.wantsPlayback ? 'Pause animation' : 'Play animation');
    host.setAttribute('aria-disabled', failed ? 'true' : 'false');
    host.dataset.playback = failed ? 'unavailable' : intent.wantsPlayback ? 'playing' : 'paused';
  }

  function paint(now = performance.now()) {
    const frame = frameAt(clock.read(now));
    scene?.render(frame);
  }

  function fail(error) {
    if (disposed || failed) return;
    failed = true;
    intent.pause();
    host.dataset.ready = 'false';
    sync();
    scene?.dispose();
    scene = undefined;
    imageLoader?.dispose();
    console.warn('The animated book tour is unavailable. Its static overview remains readable.', error);
  }

  function tick(now) {
    raf = 0;
    if (disposed) return;
    if (!root.isConnected) { dispose(id); return; }
    try { paint(now); }
    catch (error) { fail(error); return; }
    if (shouldRun()) raf = requestAnimationFrame(tick);
  }

  function shouldRun() {
    return !!scene && !disposed && !failed && intent.wantsPlayback && visible && pageVisible;
  }

  function canInitialize() {
    return !disposed && !failed && intent.wantsPlayback && visible && pageVisible;
  }

  function sync() {
    if (disposed) return;
    const running = shouldRun();
    clock.setRunning(running, performance.now());
    if (!running && raf) { cancelAnimationFrame(raf); raf = 0; }
    if (running && !raf) raf = requestAnimationFrame(tick);
    updateInteractionState();
    if (!scene && !pending && canInitialize()) load();
  }

  function load() {
    pending = (async () => {
      await document.fonts?.ready;
      if (disposed) return;
      if (!root.isConnected) { dispose(id); return; }
      if (!canInitialize()) return;
      imageLoader ??= createStageImageLoader(STAGES);
      const [{ createScene }, images] = await Promise.all([import('./scene.js'), imageLoader.ready]);
      if (disposed) return;
      if (!root.isConnected) { dispose(id); return; }
      if (!canInitialize()) return;
      scene = createScene(canvas, { ...dimensions(), palette: palette(), images });
      paint();
      host.dataset.ready = intent.motionBlocked ? 'false' : 'true';
    })().catch(fail).finally(() => {
      pending = undefined;
      sync();
    });
    updateInteractionState();
  }

  remove.push(bindActivation(host, () => {
    if (disposed || failed) return;
    intent.toggle();
    if (scene && intent.wantsPlayback) host.dataset.ready = 'true';
    sync();
  }));
  listen(document, 'visibilitychange', () => { pageVisible = !document.hidden; sync(); });
  listen(window, 'pagehide', () => { pageVisible = false; sync(); });
  listen(window, 'pageshow', () => { pageVisible = !document.hidden; sync(); });
  listen(motion, 'change', () => {
    intent.setReducedMotion(motion.matches);
    if (scene) host.dataset.ready = intent.motionBlocked ? 'false' : 'true';
    sync();
  });
  listen(canvas, 'webglcontextlost', event => {
    event.preventDefault();
    fail(new Error('WebGL context was lost.'));
  });

  const resize = () => {
    if (!scene || disposed || failed) return;
    const size = dimensions();
    try { scene.resize(size.width, size.height, size.pixelRatio); paint(); }
    catch (error) { fail(error); }
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(viewport);
  const themes = new MutationObserver(() => {
    if (!scene || disposed || failed) return;
    try { scene.setTheme(palette()); paint(); }
    catch (error) { fail(error); }
  });
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  let intersection;
  if ('IntersectionObserver' in window) {
    intersection = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting && entries[0].intersectionRatio >= 0.25;
      sync();
    }, { threshold: [0, 0.25] });
    intersection.observe(viewport);
  }
  listen(window, 'resize', resize);

  players.set(id, {
    dispose() {
      if (disposed) return;
      disposed = true;
      clock.dispose(performance.now());
      if (raf) cancelAnimationFrame(raf);
      remove.forEach(callback => callback());
      resizeObserver.disconnect();
      intersection?.disconnect();
      themes.disconnect();
      imageLoader?.dispose();
      scene?.dispose();
      host.replaceChildren();
      delete host.dataset.ready;
      delete host.dataset.playback;
      for (const attribute of ['role', 'tabindex', 'aria-describedby', 'aria-label', 'aria-disabled']) host.removeAttribute(attribute);
    },
  });
  paint();
  sync();
}

export function dispose(id) {
  players.get(id)?.dispose();
  players.delete(id);
}
