import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, dispose } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/player.js';
import { STAGES } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/story.js';

// Preload the real module so await boundaries are deterministic below. No scene
// is created: these fake-object tests verify requests and cancellation only,
// and make no browser, image-decoding, canvas-layout or WebGL QA claim.
await import('../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/scene.js');

const settle = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

class Target {
  listeners = new Map();
  attributes = new Map();
  dataset = {};
  style = {};
  children = [];
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(callback);
  }
  removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
  emit(type, properties = {}) {
    const event = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...properties };
    for (const callback of [...this.listeners.get(type) ?? []]) callback(event);
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  append(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
}

function environment(t) {
  const fonts = deferred();
  const document = new Target();
  document.hidden = false;
  document.fonts = { ready: fonts.promise };
  document.documentElement = {};
  const window = new Target();
  const motion = new Target();
  motion.matches = false;
  const host = new Target();
  const viewport = { getBoundingClientRect: () => ({ width: 960, height: 540 }) };
  const root = { isConnected: true, querySelector: selector => selector === '[data-cinematic-host]' ? host : viewport };
  const images = [];
  let intersection;
  let contextAttempts = 0;
  let animationRequests = 0;
  const warnings = [];
  class Observer { observe() { } disconnect() { } }
  class Intersection extends Observer { constructor(callback) { super(); intersection = callback; } }
  class Image {
    naturalWidth = 0;
    naturalHeight = 0;
    removed = [];
    constructor() { images.push(this); }
    set src(value) { this.source = value; }
    removeAttribute(name) { this.removed.push(name); if (name === 'src') this.source = undefined; }
    load() { this.naturalWidth = 768; this.naturalHeight = 512; this.onload?.(); }
  }
  document.createElement = name => {
    assert.equal(name, 'canvas');
    const canvas = new Target();
    canvas.getContext = () => { contextAttempts++; throw new Error('No rendering context is available in this request-only test.'); };
    return canvas;
  };
  window.IntersectionObserver = Intersection;
  const globals = {
    document, window, Image, ResizeObserver: Observer, MutationObserver: Observer, IntersectionObserver: Intersection,
    matchMedia: () => motion,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: () => { animationRequests++; return animationRequests; },
    cancelAnimationFrame: () => {},
  };
  const descriptors = new Map(Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  const previousWarn = console.warn;
  console.warn = (...values) => warnings.push(values);
  const id = Symbol('cinematic-player-test');
  t.after(async () => {
    dispose(id);
    fonts.resolve();
    await settle();
    console.warn = previousWarn;
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  mount(root, id);
  return {
    fonts, images, host, root,
    visible(value) { intersection([{ isIntersecting: value, intersectionRatio: value ? 1 : 0 }]); },
    hidden(value) { document.hidden = value; document.emit('visibilitychange'); },
    reduced(value) { motion.matches = value; motion.emit('change'); },
    pause() { host.emit('click', { button: 0 }); },
    dispose() { dispose(id); },
    assertNoRenderer() {
      assert.equal(contextAttempts, 0, 'initialization must stay blocked before a rendering context is requested');
      assert.equal(animationRequests, 0);
      assert.deepEqual(warnings, []);
    },
  };
}

const suspend = {
  pause: env => env.pause(),
  'hidden document': env => env.hidden(true),
  'offscreen viewport': env => env.visible(false),
  'reduced-motion preference': env => env.reduced(true),
  disposal: env => env.dispose(),
};

for (const [name, block] of Object.entries(suspend)) {
  test(`${name} while fonts are pending prevents image requests when fonts resolve`, async t => {
    const env = environment(t);
    env.visible(true);
    assert.equal(env.images.length, 0);
    block(env);
    env.fonts.resolve();
    await settle();
    assert.equal(env.images.length, 0);
    env.assertNoRenderer();
  });
}

for (const name of ['pause', 'hidden document', 'offscreen viewport', 'reduced-motion preference']) {
  test(`${name} while pictures are pending prevents renderer creation after they load`, async t => {
    const env = environment(t);
    env.visible(true);
    env.fonts.resolve();
    await settle();
    assert.equal(env.images.length, STAGES.length);
    suspend[name](env);
    env.images.forEach(image => image.load());
    await settle();
    assert.equal(env.images.length, STAGES.length);
    assert.equal(env.host.dataset.ready, 'false');
    env.assertNoRenderer();
  });
}

test('disposing during picture requests cancels them and ignores queued late loads', async t => {
  const env = environment(t);
  env.visible(true);
  env.fonts.resolve();
  await settle();
  assert.equal(env.images.length, STAGES.length);
  const lateLoads = env.images.map(image => image.onload);
  env.dispose();
  for (const [index, image] of env.images.entries()) {
    assert.deepEqual(image.removed, ['src']);
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
    image.naturalWidth = 768;
    image.naturalHeight = 512;
    lateLoads[index]();
  }
  await settle();
  assert.equal(env.host.children.length, 0);
  assert.equal(env.images.length, STAGES.length);
  env.assertNoRenderer();
});

test('re-entering while initialization is suspended reuses completed pictures without new requests', async t => {
  const env = environment(t);
  env.visible(true);
  env.fonts.resolve();
  await settle();
  assert.equal(env.images.length, STAGES.length);
  env.visible(false);
  env.images.forEach(image => image.load());
  await settle();
  for (let attempt = 0; attempt < 3; attempt++) {
    env.visible(true);
    // Resume crosses the already-resolved font await and accesses the cached
    // loader; hide before the image/import continuation can create a scene.
    queueMicrotask(() => env.visible(false));
    await settle();
    assert.equal(env.images.length, STAGES.length, 'each stage is requested once across initialization retries');
    env.assertNoRenderer();
  }
});
