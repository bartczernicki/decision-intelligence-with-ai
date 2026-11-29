const frames = [
  { label: 'Profit frame', headline: '75% chance of profit' },
  { label: 'Loss frame', headline: '25% chance of loss' },
];

export function mount(host, d3) {
  const figure = d3.select(host);
  const controls = figure.append('div').attr('class', 'figure-controls')
    .attr('role', 'group').attr('aria-label', 'Investment framing');
  const buttons = controls.selectAll('button')
    .data(frames).join('button').attr('type', 'button').text(frame => frame.label);
  const headline = figure.append('p').attr('class', 'figure-readout').attr('role', 'status');
  const chart = figure.append('svg').attr('class', 'figure-chart')
    .attr('viewBox', '0 0 400 170').attr('role', 'img')
    .attr('aria-label', '100 squares: 75 solid for profit, 25 outlined with a dot for loss.');

  const squares = chart.append('g').attr('transform', 'translate(10 5)')
    .selectAll('g').data(d3.range(100)).join('g')
    .attr('transform', index => `translate(${index % 10 * 16}, ${Math.floor(index / 10) * 16})`);
  squares.append('rect').attr('width', 13).attr('height', 13).attr('rx', 2)
    .attr('class', index => index < 75 ? 'unit-profit' : 'unit-loss');
  squares.filter(index => index >= 75).append('circle')
    .attr('cx', 6.5).attr('cy', 6.5).attr('r', 2).attr('class', 'unit-loss-dot');

  const key = chart.append('g').attr('transform', 'translate(194 47)');
  key.append('rect').attr('width', 15).attr('height', 15).attr('rx', 2).attr('class', 'unit-profit');
  key.append('text').attr('x', 25).attr('y', 13).attr('font-size', 17).text('75% profit');
  key.append('rect').attr('y', 32).attr('width', 15).attr('height', 15).attr('rx', 2).attr('class', 'unit-loss');
  key.append('circle').attr('cx', 7.5).attr('cy', 39.5).attr('r', 2.3).attr('class', 'unit-loss-dot');
  key.append('text').attr('x', 25).attr('y', 45).attr('font-size', 17).text('25% loss');
  key.append('text').attr('y', 81).attr('font-size', 14).text('1 square per percentage point');

  function setFrame(selected) {
    buttons.attr('aria-pressed', frame => frame === selected ? 'true' : 'false');
    headline.text(selected.headline);
  }
  buttons.on('click', (_, frame) => setFrame(frame));
  setFrame(frames[0]);
}
