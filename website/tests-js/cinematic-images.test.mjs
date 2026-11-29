import test from 'node:test';
import assert from 'node:assert/strict';
import { createStageImageLoader } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/images.js';
import { STAGES } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/story.js';

// These are loader contract tests with injected objects, not browser decoding
// or WebGL checks. The real JPEG files are checked in home-cinematic.test.mjs.
class FakeImage {
  naturalWidth = 0;
  naturalHeight = 0;
  onload = null;
  onerror = null;
  assignedSources = [];
  removedAttributes = [];

  constructor({ throwOnSource = false } = {}) { this.throwOnSource = throwOnSource; }
  set src(value) {
    this.assignedSources.push(value);
    if (this.throwOnSource) throw new Error('The image source could not be assigned.');
    this.source = value;
  }
  get src() { return this.source; }
  removeAttribute(name) {
    this.removedAttributes.push(name);
    if (name === 'src') this.source = undefined;
  }
  load(width = 768, height = 512) {
    this.naturalWidth = width;
    this.naturalHeight = height;
    this.onload?.();
  }
  error() { this.onerror?.(); }
}

function setup(t, stages = STAGES, options = {}) {
  const images = [];
  const loader = createStageImageLoader(stages, {
    createImage: () => {
      const image = new FakeImage();
      images.push(image);
      return image;
    },
    ...options,
  });
  t.after(() => loader.dispose());
  return { loader, images };
}

test('successful images resolve under their stage IDs with one request per stage', async t => {
  const { loader, images } = setup(t);
  assert.equal(images.length, STAGES.length);
  for (const [index, image] of images.entries()) {
    assert.equal(image.decoding, 'async');
    assert.deepEqual(image.assignedSources, [STAGES[index].image.src]);
    image.load(768, STAGES[index].id === 'communication' ? 768 : 512);
  }
  const ready = await loader.ready;
  assert(ready instanceof Map);
  assert.deepEqual([...ready.keys()], STAGES.map(stage => stage.id));
  assert.deepEqual([...ready.values()], images);
  assert.equal(await loader.ready, ready);
  assert.equal(images.length, STAGES.length, 'reading readiness twice never starts another request');
  for (const image of images) {
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
    assert.equal(image.assignedSources.length, 1);
  }
});

test('partial failures retain successful pictures while missing pictures can use text fallback', async t => {
  const stages = STAGES.slice(0, 3);
  const { loader, images } = setup(t, stages);
  images[0].load();
  images[1].error();
  images[2].load();
  const ready = await loader.ready;
  assert.deepEqual([...ready.keys()], [stages[0].id, stages[2].id]);
  assert.equal(ready.has(stages[1].id), false);
});

test('all request failures resolve an empty image map instead of rejecting the tour', async t => {
  const { loader, images } = setup(t);
  images.forEach(image => image.error());
  assert.equal((await loader.ready).size, 0);
});

test('load events without valid natural dimensions do not publish unusable images', async t => {
  const { loader, images } = setup(t);
  const dimensions = [[0, 512], [768, 0], [-1, 512], [768, -1], [Number.NaN, 512]];
  images.forEach((image, index) => image.load(...dimensions[index]));
  assert.equal((await loader.ready).size, 0);
});

test('slow images time out into fallback and detach their source and handlers', async t => {
  const { loader, images } = setup(t, STAGES, { timeoutMs: 5 });
  const lateLoads = images.map(image => image.onload);
  const ready = await loader.ready;
  assert.equal(ready.size, 0);
  images.forEach((image, index) => {
    assert.deepEqual(image.removedAttributes, ['src']);
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
    image.naturalWidth = 768;
    image.naturalHeight = 512;
    lateLoads[index]();
  });
  assert.equal(ready.size, 0, 'already queued load callbacks cannot undo a timeout');
});

test('disposal while requests are pending resolves readiness and ignores late completion', async t => {
  const { loader, images } = setup(t);
  const lateLoads = images.map(image => image.onload);
  const lateErrors = images.map(image => image.onerror);
  images[0].load();
  loader.dispose();
  loader.dispose();
  const ready = await loader.ready;
  assert.equal(ready.size, 0, 'disposal releases successful as well as pending images');
  images.forEach((image, index) => {
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
    assert.deepEqual(image.removedAttributes, index === 0 ? [] : ['src']);
    image.naturalWidth = 768;
    image.naturalHeight = 512;
    lateLoads[index]();
    lateErrors[index]();
    assert.equal(image.assignedSources.length, 1);
  });
  assert.equal(ready.size, 0);
});

test('a throwing src setter settles its request and permits fallback', async t => {
  const images = [];
  const { loader } = setup(t, STAGES, {
    createImage: () => {
      const image = new FakeImage({ throwOnSource: true });
      images.push(image);
      return image;
    },
  });
  assert.equal((await loader.ready).size, 0);
  for (const image of images) {
    assert.equal(image.assignedSources.length, 1);
    assert.deepEqual(image.removedAttributes, ['src']);
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
  }
});

test('a failed image factory is attempted once per stage and never rejects readiness', async t => {
  let attempts = 0;
  const { loader } = setup(t, STAGES, {
    createImage: () => { attempts++; throw new Error('Images are unavailable.'); },
  });
  assert.equal((await loader.ready).size, 0);
  assert.equal(attempts, STAGES.length);
  await loader.ready;
  loader.dispose();
  assert.equal(attempts, STAGES.length);
});

test('an empty stage list creates no requests and resolves immediately', async t => {
  let attempts = 0;
  const { loader } = setup(t, [], { createImage: () => { attempts++; return new FakeImage(); } });
  assert.equal((await loader.ready).size, 0);
  assert.equal(attempts, 0);
});
