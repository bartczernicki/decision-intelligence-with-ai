import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/story.js';
import { containImage, layoutStageCard, wrapMeasuredText } from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/layout.js';

// Deliberately conservative synthetic metrics exercise layout arithmetic, not
// a claim about the actual browser's font rendering or resulting pixels.
const measure = (text, size) => [...text].reduce((sum, character) => sum + size * (character === ' ' ? 0.3 : /[MW]/.test(character) ? 0.82 : 0.55), 0);
const normalized = value => value.replace(/\s+/g, ' ').trim();

for (const compact of [false, true]) {
  test(`all approved stages retain full text and contained image space in ${compact ? 'mobile' : 'desktop'} layout`, () => {
    for (const stage of STAGES) {
      const layout = layoutStageCard({ compact, title: stage.title, detail: stage.detail, hasImage: true, measure });
      assert.equal(layout.width / layout.height, compact ? 4 / 5 : 4 / 3);
      assert.equal(normalized(layout.text.title.lines.join(' ')), normalized(stage.title));
      assert.equal(normalized(layout.text.detail.lines.join(' ')), normalized(stage.detail));
      assert.ok(layout.text.detail.size >= 64);
      assert.ok(layout.text.title.size >= 76);
      assert.ok(layout.text.top >= 0);
      assert.ok(layout.text.top + layout.text.height <= layout.height);
      assert.ok(layout.imageBox.width > 0 && layout.imageBox.height > 0);
      assert.ok(layout.imageBox.x >= 0 && layout.imageBox.y >= 0);
      assert.ok(layout.imageBox.x + layout.imageBox.width <= layout.width);
      assert.ok(layout.imageBox.y + layout.imageBox.height <= layout.height);
      if (compact) assert.ok(layout.imageBox.y >= layout.text.top + layout.text.height);
      else assert.ok(layout.imageBox.x >= layout.text.x + layout.text.width);
      for (const block of [layout.text.title, layout.text.detail]) {
        for (const line of block.lines) assert.ok(measure(line, block.size) <= layout.text.width);
      }
    }
  });
}

test('missing optional illustrations give the authored text the full card width', () => {
  for (const compact of [false, true]) {
    const stage = STAGES[1];
    const layout = layoutStageCard({ compact, title: stage.title, detail: stage.detail, hasImage: false, measure });
    assert.equal(layout.imageBox, null);
    assert.ok(layout.text.width >= layout.width * 0.84);
    assert.equal(normalized(layout.text.detail.lines.join(' ')), normalized(stage.detail));
  }
});

test('containment preserves the complete image aspect and stays inside its box', () => {
  const box = { x: 40, y: 80, width: 600, height: 450 };
  for (const [sourceWidth, sourceHeight] of [[1600, 900], [900, 1600], [400, 400], [3000, 200]]) {
    const rect = containImage(sourceWidth, sourceHeight, box);
    assert.ok(Math.abs(rect.width / rect.height - sourceWidth / sourceHeight) < 1e-10);
    assert.ok(rect.x >= box.x && rect.y >= box.y);
    assert.ok(rect.x + rect.width <= box.x + box.width + 1e-10);
    assert.ok(rect.y + rect.height <= box.y + box.height + 1e-10);
    assert.ok(Math.abs(rect.width - box.width) < 1e-10 || Math.abs(rect.height - box.height) < 1e-10);
  }
  assert.equal(containImage(0, 900, box), null);
});

test('long tokens and unexpected longer copy are retained instead of truncated', () => {
  const token = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const wrapped = wrapMeasuredText(token, 50, value => value.length * 10);
  assert.equal(wrapped.join(''), token);
  assert.ok(wrapped.every(line => line.length <= 5));
  const detail = 'Additional evidence, context, and careful review. '.repeat(30);
  const layout = layoutStageCard({ compact: true, title: 'Decision Assurance', detail, hasImage: true, measure });
  assert.equal(normalized(layout.text.detail.lines.join(' ')), normalized(detail));
  assert.ok(layout.text.top + layout.text.height < layout.imageBox.y);
  assert.ok(layout.imageBox.height >= 320);
  assert.ok(layout.height > 1280);
});
