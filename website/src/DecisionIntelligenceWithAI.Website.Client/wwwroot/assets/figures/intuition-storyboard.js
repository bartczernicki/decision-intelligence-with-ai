const steps = [
  {
    title: 'Observe the cues',
    detail: 'The main stairwell is blocked, people are trapped upstairs, and there is little time to act.',
  },
  {
    title: 'Recognize a pattern',
    detail: 'A similar incident comes to mind. Experience suggests the building may have another entrance.',
  },
  {
    title: 'Act on the pattern',
    detail: 'The firefighter leads the team around the building to look for an alternate entry point.',
  },
  {
    title: 'Know when to check',
    detail: 'When stakes are high and time or evidence allows, use a checklist or analysis to assess the options. Familiar cues are less reliable when conditions change.',
  },
];

export function mount(host, d3) {
  const figure = d3.select(host);
  const x = d3.scalePoint().domain(steps.map((_, index) => index)).range([32, 328]);
  const svg = figure.append('svg')
    .attr('class', 'figure-chart')
    .attr('viewBox', '0 0 360 66')
    .attr('aria-hidden', 'true');

  svg.append('line')
    .attr('x1', x(0)).attr('x2', x(steps.length - 1))
    .attr('y1', 33).attr('y2', 33)
    .attr('stroke', 'var(--line)').attr('stroke-width', 2);

  const markers = svg.selectAll('g').data(steps).join('g')
    .attr('transform', (_, index) => `translate(${x(index)},33)`);

  const circles = markers.append('circle')
    .attr('r', 15)
    .attr('stroke', 'var(--accent)');

  const numbers = markers.append('text')
    .attr('text-anchor', 'middle').attr('dy', '0.35em')
    .attr('font-size', 14)
    .attr('font-family', 'var(--sans)')
    .attr('font-weight', 650)
    .text((_, index) => index + 1);

  const controls = figure.append('div').attr('class', 'figure-controls')
    .attr('role', 'group').attr('aria-label', 'Storyboard steps');
  const previous = controls.append('button').attr('type', 'button').text('Previous step');
  const next = controls.append('button').attr('type', 'button').text('Next step');
  const readout = figure.append('div').attr('class', 'figure-readout').attr('role', 'status');
  const position = readout.append('p').attr('class', 'figure-note');
  const title = readout.append('p').append('strong');
  const details = readout.append('p');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let selected = 0;

  function show(index, animated = false) {
    selected = index;
    const active = step => step === steps[selected];
    circles.interrupt()
      .attr('fill', step => active(step) ? 'var(--accent)' : 'var(--panel)')
      .attr('stroke-width', step => active(step) ? 2 : 1);
    const markerSize = animated && !motion.matches ? circles.transition().duration(180) : circles;
    markerSize.attr('r', step => active(step) ? 20 : 15);
    numbers.style('fill', step => active(step) ? 'var(--button-text)' : 'var(--ink)');

    position.text(`Step ${selected + 1} of ${steps.length}`);
    title.text(steps[selected].title);
    details.text(steps[selected].detail);
    previous.attr('aria-disabled', selected === 0);
    next.attr('aria-disabled', selected === steps.length - 1);
  }

  previous.on('click', () => {
    if (selected > 0) show(selected - 1, true);
  });

  next.on('click', () => {
    if (selected < steps.length - 1) show(selected + 1, true);
  });

  show(0);
}
