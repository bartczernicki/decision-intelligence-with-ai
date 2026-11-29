import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DURATION, TIMELINE, QUESTION, QUOTES, STAGES, frameAt, PlaybackClock, PlaybackIntent,
} from '../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/story.js';

const close = (actual, expected) => assert(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('system motion suspension resumes autoplay when the preference is turned off', () => {
  const intent = new PlaybackIntent();
  assert.equal(intent.wantsPlayback, true);
  intent.setReducedMotion(true);
  assert.equal(intent.motionBlocked, true);
  assert.equal(intent.wantsPlayback, false);
  intent.setReducedMotion(false);
  assert.equal(intent.wantsPlayback, true);
});

test('changing motion preferences never undoes an explicit user pause', () => {
  const intent = new PlaybackIntent();
  intent.pause();
  intent.setReducedMotion(true);
  intent.setReducedMotion(false);
  assert.equal(intent.wantsPlayback, false);
  intent.play();
  assert.equal(intent.wantsPlayback, true);
});

test('explicit Play permits reduced motion and a later preference change resets that override', () => {
  const intent = new PlaybackIntent(true);
  assert.equal(intent.wantsPlayback, false);
  intent.play();
  assert.equal(intent.wantsPlayback, true);
  assert.equal(intent.motionBlocked, false);
  intent.toggle();
  assert.equal(intent.wantsPlayback, false);
  intent.play();
  intent.setReducedMotion(false);
  assert.equal(intent.wantsPlayback, true);
  intent.setReducedMotion(true);
  assert.equal(intent.wantsPlayback, false);
});

test('the opening question types once per loop and then holds its exact wording', () => {
  assert.equal(DURATION, 30);
  assert.equal(QUESTION, 'What will I learn about Decision Intelligence?');
  assert.equal(frameAt(0).typedText, '');
  assert.equal(frameAt(0.25).typedText, '');
  assert.equal(frameAt(1.5).typedText, QUESTION.slice(0, Math.floor(QUESTION.length / 2)));
  assert.equal(frameAt(2.75).typedText, QUESTION);
  assert.equal(frameAt(2.999).typedText, QUESTION);
  assert.equal(frameAt(29.999).typedText, QUESTION);
  assert.equal(frameAt(30).typedText, '');
  assert.equal(frameAt(60).typedText, '');
});

test('one shared thirty-second timeline reserves four seconds for every learning stage', () => {
  assert.deepEqual(TIMELINE, {
    questionStart: 0, quoteStart: 3, stagesStart: 6.5, stageDuration: 4,
    aiStart: 26.5, overviewStart: 28.2, returnStart: 29, duration: 30,
    typingStart: 0.25, typingEnd: 2.75,
  });
  assert.equal(TIMELINE.duration, DURATION);
  assert.equal(TIMELINE.stagesStart + STAGES.length * TIMELINE.stageDuration, TIMELINE.aiStart);
});

test('phase boundaries select the intended learning stage without gaps or overlap', () => {
  const boundaries = [
    [0, 'question', null],
    [3, 'quote', null],
    [6.5, 'stage', 'framing'],
    [10.5, 'stage', 'gathering'],
    [14.5, 'stage', 'execution'],
    [18.5, 'stage', 'communication'],
    [22.5, 'stage', 'assurance'],
    [26.5, 'ai', null],
    [29, 'return', null],
    [30, 'question', null],
    [60, 'question', null],
  ];
  for (const [time, phase, stageId] of boundaries) {
    const frame = frameAt(time);
    assert.equal(frame.phase, phase, `phase at ${time}s`);
    assert.equal(frame.stage?.id ?? null, stageId, `stage at ${time}s`);
    assert.equal(frame.phaseProgress, 0, `new phase starts at zero at ${time}s`);
  }
  assert.equal(frameAt(6.499999).phase, 'quote');
  for (const [index, stage] of STAGES.entries()) {
    const start = TIMELINE.stagesStart + index * TIMELINE.stageDuration;
    assert.equal(frameAt(start + 3.999999).stage.id, stage.id, `${stage.id} receives its full reading interval`);
    close(frameAt(start + 2).phaseProgress, 0.5);
  }
  assert.equal(frameAt(26.499999).stage.id, 'assurance');
  assert.equal(frameAt(TIMELINE.overviewStart).phase, 'ai');
  assert.equal(frameAt(28.999999).phase, 'ai');
  assert.equal(frameAt(29.999999).phase, 'return');
});

test('the two verified quotes alternate on complete thirty-second loops', () => {
  assert.deepEqual(QUOTES, [
    { text: 'Your most important decision is how you make decisions.', author: 'Doug Hubbard' },
    { text: "We don't want to make decisions because the AI said so!", author: 'Bart Czernicki' },
  ]);
  assert.deepEqual(frameAt(3).quote, QUOTES[0]);
  assert.deepEqual(frameAt(33).quote, QUOTES[1]);
  assert.deepEqual(frameAt(63).quote, QUOTES[0]);
  assert.equal(frameAt(30).loop, 1);
  assert.equal(frameAt(60).loop, 2);
  close(frameAt(63.25).time, 3.25);
  close(frameAt(63.25).loopProgress, 3.25 / 30);
});

test('the five stages retain the book names and the exact approved descriptions', () => {
  assert.deepEqual(STAGES.map(stage => stage.title), [
    'Decision Framing', 'Gathering Intelligence', 'Decision Execution',
    'Decision Communication', 'Decision Assurance',
  ]);
  assert.deepEqual(STAGES.map(stage => stage.detail), [
    'Create decision reference points and uncover choices',
    'Acquire data, create information to understand the situation',
    'Arrive at a conclusion and proceed to action',
    'Articulate the decision reasoning and expected outcome',
    'Build justified confidence through evidence, review and feedback',
  ]);
  assert.deepEqual(STAGES.map(stage => stage.id), ['framing', 'gathering', 'execution', 'communication', 'assurance']);
  assert.deepEqual(STAGES.map(stage => stage.index), [0, 1, 2, 3, 4]);
  assert.equal(new Set(STAGES.map(stage => stage.id)).size, 5);
});

test('stage illustrations reference five existing optimized JPEGs with preserved aspect ratios', async () => {
  const publicRoot = new URL('../src/DecisionIntelligenceWithAI.Website.Client/wwwroot/', import.meta.url);
  let totalBytes = 0;
  const paths = new Set();
  for (const stage of STAGES) {
    assert.equal(stage.image.src, `/assets/cinematic/images/${stage.id}.jpg`);
    assert.equal(typeof stage.image.alt, 'string');
    assert(stage.image.alt.trim().length > 0, `${stage.id} has a readable alternative description`);
    paths.add(stage.image.src);
    const bytes = await readFile(new URL(stage.image.src.slice(1), publicRoot));
    assert(bytes.length > 0 && bytes.length < 200 * 1024, `${stage.id} must remain below 200 KiB`);
    assert.deepEqual(jpegDimensions(bytes), { width: 768, height: stage.id === 'communication' ? 768 : 512 }, stage.id);
    totalBytes += bytes.length;
  }
  assert.equal(paths.size, 5);
  assert(totalBytes < 1024 * 1024, 'the five cinematic images together must remain below 1 MiB');
});

function jpegDimensions(bytes) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8, 'image must have a JPEG SOI marker');
  let offset = 2;
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (offset < bytes.length) {
    assert.equal(bytes[offset++], 0xff, 'expected a JPEG segment marker');
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue;
    const length = bytes.readUInt16BE(offset);
    assert(length >= 2 && offset + length <= bytes.length, 'JPEG segment is complete');
    if (startOfFrame.has(marker))
      return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) };
    offset += length;
  }
  assert.fail('JPEG must contain a supported start-of-frame segment');
}

test('frame progress remains bounded and frame resolution is deterministic', () => {
  for (let step = 0; step <= 1200; step++) {
    const elapsed = step / 10;
    const frame = frameAt(elapsed);
    assert(frame.time >= 0 && frame.time < DURATION);
    assert(frame.phaseProgress >= 0 && frame.phaseProgress <= 1);
    assert(frame.loopProgress >= 0 && frame.loopProgress < 1);
    assert(QUESTION.startsWith(frame.typedText));
    assert.deepEqual(frame, frameAt(elapsed));
  }
  close(frameAt(4.75).phaseProgress, 0.5);
  close(frameAt(8.5).phaseProgress, 0.5);
  close(frameAt(27.75).phaseProgress, 0.5);
  close(frameAt(29.5).phaseProgress, 0.5);
});

test('negative, non-finite and non-number elapsed values clamp to the opening frame', () => {
  for (const input of [-10, -0.001, Number.NaN, Infinity, -Infinity, undefined, null, '3'])
    assert.deepEqual(frameAt(input), frameAt(0));
});

test('paused and offscreen time does not advance the playback story', () => {
  const clock = new PlaybackClock(500);
  close(clock.read(1500), 1);
  close(clock.read(3000), 2.5);
  close(clock.setRunning(false, 3500), 3);
  const pausedFrame = frameAt(clock.read(10000));
  assert.equal(pausedFrame.phase, 'quote');
  close(clock.setRunning(true, 12000), 3);
  close(clock.read(13500), 4.5);
  close(clock.setRunning(false, 13500), 4.5);
  close(clock.read(50000), 4.5);
  close(clock.setRunning(true, 60000), 4.5);
  close(clock.read(62000), 6.5);
  assert.equal(frameAt(clock.read(62000)).stage.id, 'framing');
});

test('repeated reads and running-state assignments never double-count time', () => {
  const clock = new PlaybackClock(0);
  close(clock.read(1000), 1);
  close(clock.read(1000), 1);
  close(clock.setRunning(true, 1000), 1);
  close(clock.setRunning(true, 2000), 2);
  close(clock.read(3000), 3);
});

test('restart resets the story while preserving running or paused state', () => {
  const playing = new PlaybackClock(0);
  close(playing.read(23000), 23);
  close(playing.restart(24000), 0);
  assert.equal(frameAt(playing.read(24000)).loop, 0);
  close(playing.read(25000), 1);

  const paused = new PlaybackClock(1000, false);
  close(paused.read(4000), 0);
  paused.setRunning(true, 4000);
  close(paused.setRunning(false, 7000), 3);
  close(paused.restart(9000), 0);
  close(paused.read(15000), 0);
  paused.setRunning(true, 17000);
  close(paused.read(18000), 1);
});

test('disposal freezes the last active time permanently and is idempotent', () => {
  const clock = new PlaybackClock(1000);
  close(clock.dispose(3500), 2.5);
  close(clock.read(9000), 2.5);
  close(clock.setRunning(true, 10000), 2.5);
  close(clock.restart(11000), 2.5);
  close(clock.dispose(12000), 2.5);
  close(clock.read(13000), 2.5);
});

test('backward or invalid timestamps cannot rewind time or manufacture a jump', () => {
  const clock = new PlaybackClock(-10);
  close(clock.read(1000), 1);
  close(clock.read(500), 1);
  close(clock.read(-1000), 1);
  close(clock.read(Number.NaN), 1);
  close(clock.read(Infinity), 1);
  close(clock.read('999999'), 1);
  close(clock.read(2000), 2);
  close(clock.setRunning(false, undefined), 2);
  close(clock.read(10000), 2);
  close(clock.setRunning(true, 5000), 2);
  close(clock.read(11000), 3);
});
