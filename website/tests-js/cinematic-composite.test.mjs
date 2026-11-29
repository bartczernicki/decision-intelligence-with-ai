import test from 'node:test';
import assert from 'node:assert/strict';
import { renderComposite } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/composite.js';

// This verifies the composition contract, not rasterized pixels or appearance.
// The separate browser review must check actual panel masking and antialiasing.
function fixture(autoClear = true) {
  const calls = [];
  const background = { name: 'routes and scenery' };
  const panels = { name: 'reading surfaces', background: null };
  const camera = { name: 'camera' };
  const renderer = {
    autoClear,
    clear(...flags) { calls.push(['clear', ...flags]); },
    clearDepth() { calls.push(['clearDepth']); },
    render(scene, suppliedCamera) {
      assert.equal(this.autoClear, false);
      assert.equal(suppliedCamera, camera);
      calls.push(['render', scene]);
    },
  };
  return { calls, renderer, background, panels, camera };
}

test('decorations render before a depth reset and the final panel pass', () => {
  const { calls, renderer, background, panels, camera } = fixture();
  renderComposite(renderer, background, panels, camera);
  assert.deepEqual(calls, [
    ['clear', true, true, true], ['render', background], ['clearDepth'], ['render', panels],
  ]);
  assert.equal(renderer.autoClear, true);
});

test('each new frame clears the preceding frame before composing both layers', () => {
  const { calls, renderer, background, panels, camera } = fixture(false);
  renderComposite(renderer, background, panels, camera);
  renderComposite(renderer, background, panels, camera);
  assert.equal(calls.length, 8);
  assert.equal(calls[0][0], 'clear');
  assert.equal(calls[4][0], 'clear');
  assert.equal(renderer.autoClear, false);
});

test('renderer automatic-clear state is restored when a scene render fails', () => {
  const { renderer, background, panels, camera } = fixture();
  renderer.render = () => { throw new Error('A graphics context failure'); };
  assert.throws(() => renderComposite(renderer, background, panels, camera), /graphics context failure/);
  assert.equal(renderer.autoClear, true);
});

test('an opaque scene background cannot erase the decorative pass', () => {
  const { calls, renderer, background, panels, camera } = fixture();
  panels.background = '#fff';
  assert.throws(() => renderComposite(renderer, background, panels, camera), /must have no background/);
  assert.deepEqual(calls, []);
  assert.equal(renderer.autoClear, true);
});
