const values = Array.from({ length: 9 }, (_, index) => ({
  step: index + 1,
  value: 90 * 0.75 ** index,
}));

// Each cost falls in the range for a different number of worthwhile steps.
const costs = [10, 15, 20, 25, 30, 45, 60, 80];
const defaultCost = 30;

export function mount(host, d3) {
  const figure = d3.select(host);
  const controls = figure.append('label').attr('class', 'figure-controls');
  controls.append('span').text('Cost per research step');
  const range = controls.append('span').attr('class', 'figure-range');
  const slider = range.append('input').attr('type', 'range')
    .attr('aria-describedby', 'evidence-cost-selected')
    .attr('min', 0).attr('max', costs.length - 1).attr('step', 1)
    .property('value', costs.indexOf(defaultCost));
  const selectedCost = range.append('span').attr('id', 'evidence-cost-selected').attr('aria-hidden', 'true');
  const readout = figure.append('p').attr('class', 'figure-readout').attr('role', 'status');
  const chart = figure.append('svg').attr('class', 'figure-chart')
    .attr('viewBox', '0 0 400 213').attr('role', 'img');
  const steps = values.map(point => point.step);
  const x = d3.scaleLinear().domain([1, steps.length]).range([49, 374]);
  const y = d3.scaleLinear().domain([0, 100]).range([159, 24]);
  const yTicks = [0, 25, 50, 75, 100];

  chart.append('g').selectAll('line').data(yTicks).join('line')
    .attr('x1', x(1)).attr('x2', x(steps.length)).attr('y1', y).attr('y2', y)
    .attr('stroke', 'var(--line)');
  chart.append('g').attr('class', 'figure-axis').attr('transform', 'translate(0 159)')
    .call(d3.axisBottom(x).tickValues(steps).tickFormat(d3.format('d')).tickSizeOuter(0));
  chart.append('g').attr('class', 'figure-axis').attr('transform', 'translate(49 0)')
    .call(d3.axisLeft(y).tickValues(yTicks).tickSizeOuter(0));
  chart.append('text').attr('class', 'figure-axis-label').attr('x', 49).attr('y', 16)
    .text('Value or cost (points)');
  chart.append('text').attr('class', 'figure-axis-label').attr('x', 212).attr('y', 202)
    .attr('text-anchor', 'middle').text('Research step');

  chart.append('path').datum(values).attr('fill', 'none')
    .attr('stroke', 'var(--accent)').attr('stroke-width', 3)
    .attr('d', d3.line().x(point => x(point.step)).y(point => y(point.value)));
  const costLine = chart.append('line').attr('x1', x(1)).attr('x2', x(steps.length))
    .attr('stroke', 'var(--figure-series-b)').attr('stroke-width', 2)
    .attr('stroke-dasharray', '6 4');
  const points = chart.selectAll('circle').data(values).join('circle')
    .attr('cx', point => x(point.step)).attr('cy', point => y(point.value))
    .attr('r', 3.5).attr('stroke-width', 2).attr('stroke', 'var(--accent)');
  const stopMark = chart.append('path').attr('d', 'M0 -6L6 0L0 6L-6 0Z')
    .attr('fill', 'var(--figure-series-b)').attr('stroke', 'var(--panel)').attr('stroke-width', 1.5);

  figure.append('p').attr('class', 'figure-note')
    .text('The solid line shows each step’s value. The dashed line shows the cost per step. The diamond marks the first step to skip.');

  function update(cost) {
    const stop = values.find(point => point.value <= cost);
    const count = stop.step - 1;
    const quantity = count === 1 ? '1 research step' : `${count} research steps`;
    const summary = `Take ${quantity}. Skip step ${stop.step}, which is worth ${stop.value.toFixed(1)} points.`;
    const costText = `${cost} points`;
    slider.attr('aria-valuetext', costText);
    selectedCost.text(costText);
    readout.text(summary);
    chart.attr('aria-label', `Illustrative value of nine research steps at a cost of ${costText} per step. ${summary}`);
    costLine.attr('y1', y(cost)).attr('y2', y(cost));
    points.attr('fill', point => point.value > cost ? 'var(--accent)' : 'var(--panel)');
    stopMark.attr('transform', `translate(${x(stop.step)} ${y(stop.value)})`);
  }

  slider.on('input', event => update(costs[event.currentTarget.valueAsNumber]));
  update(defaultCost);
}
