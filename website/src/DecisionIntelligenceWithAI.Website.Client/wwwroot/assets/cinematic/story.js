// Pure storyboard data and timing. The player owns visibility, rendering and UI.
export const TIMELINE = Object.freeze({
  questionStart: 0,
  quoteStart: 3,
  stagesStart: 6.5,
  stageDuration: 4,
  aiStart: 26.5,
  overviewStart: 28.2,
  returnStart: 29,
  duration: 30,
  introRevealDuration: 1.4,
});
export const DURATION = TIMELINE.duration;
export const INTRO = Object.freeze({
  label: '30-second tour',
  question: Object.freeze(['What makes a', 'decision worth', 'trusting?']),
  detail: 'A practical framework for tough choices with evidence and AI.',
});

// Exact local appendix quotations: 10b, hubbard-process-quote and bart-ai-quote.
// Bart's quotation is the complete final sentence of the longer local quote.
export const QUOTES = Object.freeze([
  Object.freeze({
    text: 'Your most important decision is how you make decisions.',
    author: 'Doug Hubbard',
  }),
  Object.freeze({
    text: "We don't want to make decisions because the AI said so!",
    author: 'Bart Czernicki',
  }),
]);

export const STAGES = Object.freeze([
  {
    id: 'framing', title: 'Decision Framing',
    detail: 'Create decision reference points and uncover choices',
    image: { src: '/assets/cinematic/images/framing.jpg', alt: 'Two castaways call for a boat and land, showing how perspective changes a decision.' },
  },
  {
    id: 'gathering', title: 'Gathering Intelligence',
    detail: 'Acquire data, create information to understand the situation',
    image: { src: '/assets/cinematic/images/gathering.jpg', alt: 'Uncertainty falls as more data and intelligence are gathered.' },
  },
  {
    id: 'execution', title: 'Decision Execution',
    detail: 'Arrive at a conclusion and proceed to action',
    image: { src: '/assets/cinematic/images/execution.jpg', alt: 'Three illustrations compare intuition, decision rules, and quantitative methods.' },
  },
  {
    id: 'communication', title: 'Decision Communication',
    detail: 'Articulate the decision reasoning and expected outcome',
    image: { src: '/assets/cinematic/images/communication.jpg', alt: 'A Minto pyramid organizes a main message above supporting points, arguments, and evidence.' },
  },
  {
    id: 'assurance', title: 'Decision Assurance',
    detail: 'Build justified confidence through evidence, review and feedback',
    image: { src: '/assets/cinematic/images/assurance.jpg', alt: 'A sailor adjusts a sail labeled Evidence, Review, and Feedback while heading toward a goal.' },
  },
].map((stage, index) => Object.freeze({ ...stage, image: Object.freeze(stage.image), index })));

const clamp01 = value => Math.max(0, Math.min(1, value));
const validTime = value => typeof value === 'number' && Number.isFinite(value);

/**
 * Resolve a deterministic frame from elapsed active playback time in seconds.
 * Invalid and negative inputs resolve to the opening frame. The route draws
 * in under the opening question and resets while the camera is still distant.
 */
export function frameAt(elapsedSeconds) {
  const elapsed = validTime(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  const loop = Math.floor(elapsed / DURATION);
  const time = elapsed % DURATION;
  let phase;
  let phaseProgress;
  let stage = null;

  if (time < TIMELINE.quoteStart) {
    phase = 'question';
    phaseProgress = time / TIMELINE.quoteStart;
  } else if (time < TIMELINE.stagesStart) {
    phase = 'quote';
    phaseProgress = (time - TIMELINE.quoteStart) / (TIMELINE.stagesStart - TIMELINE.quoteStart);
  } else if (time < TIMELINE.aiStart) {
    phase = 'stage';
    const stageIndex = Math.min(STAGES.length - 1, Math.floor((time - TIMELINE.stagesStart) / TIMELINE.stageDuration));
    stage = STAGES[stageIndex];
    phaseProgress = (time - TIMELINE.stagesStart - stageIndex * TIMELINE.stageDuration) / TIMELINE.stageDuration;
  } else if (time < TIMELINE.returnStart) {
    phase = 'ai';
    phaseProgress = (time - TIMELINE.aiStart) / (TIMELINE.returnStart - TIMELINE.aiStart);
  } else {
    phase = 'return';
    phaseProgress = (time - TIMELINE.returnStart) / (DURATION - TIMELINE.returnStart);
  }

  return {
    time,
    loop,
    phase,
    phaseProgress: clamp01(phaseProgress),
    introProgress: time >= TIMELINE.returnStart ? 0 : clamp01(time / TIMELINE.introRevealDuration),
    quote: QUOTES[loop % QUOTES.length],
    stage,
    loopProgress: time / DURATION,
  };
}

/**
 * Accumulates active playback time from a monotonic millisecond timestamp.
 * Construct with the player's current performance.now(). Hidden/offscreen and
 * manual pauses share setRunning(false); the player decides when to resume.
 */
export class PlaybackClock {
  #elapsed = 0;
  #lastNow;
  #running;
  #disposed = false;

  constructor(nowMs = 0, running = true) {
    this.#lastNow = validTime(nowMs) ? Math.max(0, nowMs) : 0;
    this.#running = Boolean(running);
  }

  read(nowMs) {
    if (this.#disposed) return this.#elapsed;
    const now = validTime(nowMs) ? Math.max(this.#lastNow, nowMs) : this.#lastNow;
    if (this.#running) this.#elapsed += (now - this.#lastNow) / 1000;
    this.#lastNow = now;
    return this.#elapsed;
  }

  setRunning(running, nowMs) {
    this.read(nowMs);
    if (!this.#disposed) this.#running = Boolean(running);
    return this.#elapsed;
  }

  restart(nowMs) {
    if (this.#disposed) return this.#elapsed;
    this.read(nowMs);
    this.#elapsed = 0;
    return this.#elapsed;
  }

  dispose(nowMs) {
    this.read(nowMs);
    this.#running = false;
    this.#disposed = true;
    return this.#elapsed;
  }
}

// A system motion preference is not a user pressing Pause. Keep them separate
// so changing the preference back can resume autoplay without undoing Pause.
export class PlaybackIntent {
  #paused = false;
  #reduced;
  #override = false;

  constructor(reducedMotion = false) { this.#reduced = Boolean(reducedMotion); }
  get motionBlocked() { return this.#reduced && !this.#override; }
  get wantsPlayback() { return !this.#paused && !this.motionBlocked; }
  pause() { this.#paused = true; }
  play() { this.#paused = false; this.#override = this.#reduced; }
  toggle() { if (this.wantsPlayback) this.pause(); else this.play(); }
  setReducedMotion(value) {
    const reduced = Boolean(value);
    if (reduced === this.#reduced) return;
    this.#reduced = reduced;
    this.#override = false;
  }
}
