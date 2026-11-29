const loss = 100;
const offers = [
  { profit: 100, color: 'var(--accent)', symbol: 'symbolCircle' },
  { profit: 60, color: 'var(--figure-series-b)', symbol: 'symbolDiamond', dash: '6 4' },
];

function dollars(value) {
  const cents = Math.round(Math.abs(value) * 100);
  if (cents === 0) return '$0';
  const sign = value < 0 ? '−' : '+';
  return sign + '$' + (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

function expectedValue(probability, offer) {
  return (probability * (offer.profit + loss) - 100 * loss) / 100;
}

export function mount(host, d3) {
  const figure = d3.select(host);
  const controls = figure.append('label').attr('class', 'figure-controls');
  controls.append('span').text('Win probability');
  const slider = controls.append('input').attr('type', 'range')
    .attr('min', 0).attr('max', 100).attr('step', 0.5).property('value', 60);
  const readout = figure.append('p').attr('class', 'figure-readout').attr('role', 'status');
  const chart = figure.append('svg').attr('class', 'figure-chart')
    .attr('viewBox', '0 0 400 219').attr('role', 'img');
  const x = d3.scaleLinear().domain([0, 100]).range([60, 315]);
  const y = d3.scaleLinear().domain([-loss, 100]).range([159, 24]);
  const yTicks = [-100, -50, 0, 50, 100];

  chart.append('g').selectAll('line').data(yTicks).join('line')
    .attr('x1', x(0)).attr('x2', x(100)).attr('y1', y).attr('y2', y)
    .attr('stroke', value => value === 0 ? 'var(--muted)' : 'var(--line)')
    .attr('stroke-dasharray', value => value === 0 ? '4 3' : null);
  chart.append('g').attr('class', 'figure-axis').attr('transform', 'translate(0 159)')
    .call(d3.axisBottom(x).tickValues([0, 25, 50, 75, 100]).tickFormat(value => value + '%').tickSizeOuter(0));
  chart.append('g').attr('class', 'figure-axis').attr('transform', 'translate(60 0)')
    .call(d3.axisLeft(y).tickValues(yTicks).tickFormat(dollars).tickSizeOuter(0));
  chart.append('text').attr('class', 'figure-axis-label').attr('x', 60).attr('y', 16)
    .text('Expected value per wager');
  chart.append('text').attr('class', 'figure-axis-label')
    .attr('x', x(50)).attr('y', 203).attr('text-anchor', 'middle')
    .text('Win probability');
  const guide = chart.append('line').attr('y1', y(100)).attr('y2', y(-loss))
    .attr('stroke', 'var(--muted)').attr('stroke-dasharray', '2 4');
  const series = chart.selectAll('g.offer').data(offers).join('g').attr('class', 'offer');
  series.append('line')
    .attr('x1', x(0)).attr('x2', x(100)).attr('y1', y(-loss))
    .attr('y2', offer => y(offer.profit)).attr('stroke', offer => offer.color)
    .attr('stroke-width', 3).attr('stroke-dasharray', offer => offer.dash ?? null);
  series.append('text').attr('class', 'figure-annotation').attr('x', x(100) + 7)
    .attr('y', offer => y(offer.profit) + 4)
    .text(offer => '$' + offer.profit + ' profit');

  const breakEven = offer => 100 * loss / (offer.profit + loss);
  const symbol = offer => d3.symbol().type(d3[offer.symbol]).size(38)();
  series.append('path').attr('d', symbol)
    .attr('transform', offer => `translate(${x(breakEven(offer))},${y(0)})`)
    .attr('fill', 'var(--panel)').attr('stroke', offer => offer.color).attr('stroke-width', 1.5);
  series.append('text').attr('class', 'figure-annotation')
    .attr('x', (offer, index) => x(breakEven(offer)) + (index === 0 ? -6 : 6))
    .attr('y', (_, index) => y(0) + (index === 0 ? -9 : 16))
    .attr('text-anchor', (_, index) => index === 0 ? 'end' : 'start')
    .text(offer => breakEven(offer) + '%');
  const markers = chart.selectAll('path.current-value').data(offers).join('path')
    .attr('class', 'current-value').attr('d', symbol)
    .attr('fill', offer => offer.color).attr('stroke', 'var(--panel)').attr('stroke-width', 1.5);
  const thresholds = offers.map(offer => breakEven(offer) + '% for $' + offer.profit + ' win profit');
  const breakEvenNote = 'Break-even: ' + thresholds.join(' · ') + '.';
  figure.append('p').attr('class', 'figure-note').text(breakEvenNote + ' A loss costs $100 on either offer.');

  function update(probability) {
    const results = offers.map(offer => dollars(expectedValue(probability, offer)) + ' with a $' + offer.profit + ' win profit');
    const summary = 'Expected value at ' + probability + '%: ' + results.join(' · ') + '.';
    slider.attr('aria-valuetext', probability + ' percent');
    readout.text(summary);
    chart.attr('aria-label', summary + ' ' + breakEvenNote);
    guide.attr('x1', x(probability)).attr('x2', x(probability));
    markers.attr('transform', offer => `translate(${x(probability)},${y(expectedValue(probability, offer))})`);
  }

  slider.on('input', event => update(Number(event.currentTarget.value)));
  update(60);
}
