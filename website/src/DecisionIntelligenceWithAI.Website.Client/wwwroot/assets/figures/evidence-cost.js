const values = Array.from({ length: 9 }, (_, pieces) => ({
  pieces,
  value: 90 * 0.75 ** pieces,
}));

export function mount(host, d3) {
  const figure = d3.select(host);
  const controls = figure.append('label').attr('class', 'figure-controls');
  controls.append('span').text('Cost per piece of evidence');
  const slider = controls.append('input').attr('type', 'range')
    .attr('min', 10).attr('max', 80).attr('step', 1).property('value', 30);
  const readout = figure.append('p').attr('class', 'figure-readout').attr('role', 'status');
  const chart = figure.append('svg').attr('class', 'figure-chart')
    .attr('viewBox', '0 0 400 213').attr('role', 'img');
  const x = d3.scaleLinear().domain([0, 8]).range([49, 374]);
  const y = d3.scaleLinear().domain([0, 100]).range([159, 24]);
  const yTicks = [0, 25, 50, 75, 100];

  chart.append('g').selectAll('line').data(yTicks).join('line')
    .attr('x1', x(0)).attr('x2', x(8)).attr('y1', y).attr('y2', y)
    .attr('stroke', 'var(--line)');
  chart.append('g').attr('class', 'figure-axis').attr('transform', 'translate(0 159)')
    .call(d3.axisBottom(x).tickValues([0, 2, 4, 6, 8]).tickSizeOuter(0));
  chart.append('g').attr('class', 'figure-axis').attr('transform', 'translate(49 0)')
    .call(d3.axisLeft(y).tickValues(yTicks).tickSizeOuter(0));
  chart.append('text').attr('class', 'figure-axis-label').attr('x', 49).attr('y', 16)
    .text('Value or cost (points)');
  chart.append('text').attr('class', 'figure-axis-label').attr('x', 212).attr('y', 202)
    .attr('text-anchor', 'middle').text('Pieces already gathered');

  chart.append('path').datum(values).attr('fill', 'none')
    .attr('stroke', 'var(--accent)').attr('stroke-width', 3)
    .attr('d', d3.line().x(point => x(point.pieces)).y(point => y(point.value)));
  const costLine = chart.append('line').attr('x1', x(0)).attr('x2', x(8))
    .attr('stroke', 'var(--figure-series-b)').attr('stroke-width', 2)
    .attr('stroke-dasharray', '6 4');
  const points = chart.selectAll('circle').data(values).join('circle')
    .attr('cx', point => x(point.pieces)).attr('cy', point => y(point.value))
    .attr('r', 3.5).attr('stroke-width', 2).attr('stroke', 'var(--accent)');
  const stopMark = chart.append('path').attr('d', 'M0 -6L6 0L0 6L-6 0Z')
    .attr('fill', 'var(--figure-series-b)').attr('stroke', 'var(--panel)').attr('stroke-width', 1.5);

  figure.append('p').attr('class', 'figure-note')
    .text('Solid line: value of the next piece. Dashed line: cost per piece. Diamond: first piece to skip.');

  function update(cost) {
    const stop = values.find(point => point.value <= cost);
    const quantity = stop.pieces === 1 ? '1 piece' : stop.pieces + ' pieces';
    const summary = 'At ' + cost + ' points per piece, gather ' + quantity + '.';
    const detail = ' The next piece is worth about ' + stop.value.toFixed(1) + ' points.';
    slider.attr('aria-valuetext', cost + ' points');
    readout.text(summary + detail);
    chart.attr('aria-label', 'Illustrative diminishing returns. ' + summary + detail);
    costLine.attr('y1', y(cost)).attr('y2', y(cost));
    points.attr('fill', point => point.value > cost ? 'var(--accent)' : 'var(--panel)');
    stopMark.attr('transform', 'translate(' + x(stop.pieces) + ' ' + y(stop.value) + ')');
  }

  slider.on('input', event => update(Number(event.currentTarget.value)));
  update(30);
}
