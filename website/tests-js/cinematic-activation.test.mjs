import test from 'node:test';
import assert from 'node:assert/strict';
import { bindActivation } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/activation.js';

class Surface extends EventTarget {
  attributes = new Map();
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
}

const input = (type, fields = {}) => Object.assign(new Event(type, { cancelable: true }), fields);
const setup = () => {
  const target = new Surface();
  const received = [];
  return { target, received, cleanup: bindActivation(target, event => received.push(event)) };
};

test('left mouse clicks and tap-compatible clicks each activate once', () => {
  const { target, received } = setup();
  const mouse = input('click', { button: 0, detail: 1 });
  const tap = input('click', { button: 0, pointerType: 'touch', detail: 1 });
  target.dispatchEvent(mouse);
  target.dispatchEvent(tap);
  target.dispatchEvent(input('touchstart'));
  target.dispatchEvent(input('touchend'));
  assert.deepEqual(received, [mouse, tap]);
  assert.equal(mouse.defaultPrevented, false);
  assert.equal(tap.defaultPrevented, false);
});

test('programmatic click events without a mouse button field remain supported', () => {
  const { target, received } = setup();
  const click = input('click');
  target.dispatchEvent(click);
  assert.deepEqual(received, [click]);
});

test('Enter and Space activate once on keydown and prevent the default action', () => {
  const { target, received } = setup();
  for (const key of ['Enter', ' ']) {
    const down = input('keydown', { key, repeat: false });
    target.dispatchEvent(down);
    target.dispatchEvent(input('keypress', { key }));
    target.dispatchEvent(input('keyup', { key }));
    assert.equal(down.defaultPrevented, true);
  }
  assert.equal(received.length, 2);
  assert.deepEqual(received.map(event => event.key), ['Enter', ' ']);
});

test('held Enter and Space do not repeat activation', () => {
  const { target, received } = setup();
  for (const key of ['Enter', ' ']) {
    target.dispatchEvent(input('keydown', { key, repeat: false }));
    for (let count = 0; count < 3; count++) {
      const repeated = input('keydown', { key, repeat: true });
      target.dispatchEvent(repeated);
      assert.equal(repeated.defaultPrevented, true, 'A held Space key must not scroll the page');
    }
  }
  assert.equal(received.length, 2);
});

test('Ctrl, Meta and Alt combinations are ignored for both pointer and keyboard input', () => {
  const { target, received } = setup();
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    target.dispatchEvent(input('click', { button: 0, [modifier]: true }));
    for (const key of ['Enter', ' ']) {
      const event = input('keydown', { key, [modifier]: true });
      target.dispatchEvent(event);
      assert.equal(event.defaultPrevented, false);
    }
  }
  assert.equal(received.length, 0);
});

test('middle and right clicks do not activate the surface', () => {
  const { target, received } = setup();
  for (const button of [-1, 1, 2, 3]) target.dispatchEvent(input('click', { button }));
  assert.equal(received.length, 0);
});

test('other keys are left alone, including chapter navigation and focus traversal', () => {
  const { target, received } = setup();
  for (const key of ['ArrowLeft', 'ArrowRight', 'Tab', 'Escape', 'a']) {
    const event = input('keydown', { key });
    target.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  }
  assert.equal(received.length, 0);
});

test('disabled state is checked at each activation and can be cleared', () => {
  const { target, received } = setup();
  target.setAttribute('aria-disabled', 'true');
  const disabledKey = input('keydown', { key: ' ' });
  target.dispatchEvent(input('click', { button: 0 }));
  target.dispatchEvent(disabledKey);
  assert.equal(received.length, 0);
  assert.equal(disabledKey.defaultPrevented, false);
  target.setAttribute('aria-disabled', 'false');
  target.dispatchEvent(input('click', { button: 0 }));
  assert.equal(received.length, 1);
});

test('already prevented events do not activate the surface', () => {
  const { target, received } = setup();
  for (const event of [input('click', { button: 0 }), input('keydown', { key: 'Enter' })]) {
    event.preventDefault();
    target.dispatchEvent(event);
  }
  assert.equal(received.length, 0);
});

test('activation stays local to the bound target and cleanup removes both listeners', () => {
  const { target, received, cleanup } = setup();
  const other = new Surface();
  other.dispatchEvent(input('keydown', { key: 'Enter' }));
  assert.equal(received.length, 0);
  target.dispatchEvent(input('click', { button: 0 }));
  assert.equal(received.length, 1);
  cleanup();
  cleanup();
  const key = input('keydown', { key: ' ' });
  target.dispatchEvent(input('click', { button: 0 }));
  target.dispatchEvent(key);
  assert.equal(received.length, 1);
  assert.equal(key.defaultPrevented, false);
});
