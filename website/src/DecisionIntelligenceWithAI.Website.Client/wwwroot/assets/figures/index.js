const renderers = {
  framing: () => import('./framing.js'),
  'six-thinking-hats': () => import('./six-thinking-hats.js'),
  'evidence-cost': () => import('./evidence-cost.js'),
  'intuition-storyboard': () => import('./intuition-storyboard.js'),
  'oner-returns': () => import('./oner-returns.js'),
  'perceptions-of-probability': () => import('./perceptions-of-probability.js'),
  'expected-value': () => import('./expected-value.js'),
  'stakeholder-messages': () => import('./stakeholder-messages.js'),
};

export async function mountFigures(figures) {
  const targets = figures.filter(figure => Object.hasOwn(renderers, figure.dataset.bookFigure));
  if (!targets.length) return;

  let d3;
  try {
    ({ default: d3 } = await import('./vendor/d3-7.9.2.mjs'));
  } catch (error) {
    console.warn('Book figures could not load D3.', error);
    return;
  }

  await Promise.all(targets.map(async figure => {
    const host = figure.querySelector('.book-figure-interactive');
    if (!host || !host.hidden) return;
    try {
      const { mount } = await renderers[figure.dataset.bookFigure]();
      if (!figure.isConnected || !host.hidden) return;
      mount(host, d3);
      host.hidden = false;
      figure.dataset.figureReady = 'true';
    } catch (error) {
      host.replaceChildren();
      console.warn(`Book figure ${figure.dataset.bookFigure} could not start.`, error);
    }
  }));
}
