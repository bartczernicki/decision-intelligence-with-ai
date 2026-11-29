const audiences = [
  {
    id: 'executive',
    label: 'Executives',
    shortLabel: 'Executives',
    emphasis: 'Business impact, risk, and review timing',
    message: 'We’re delaying the launch by four weeks because reliability testing uncovered critical issues. This reduces the risk of releasing an unreliable product. The next review will assess readiness and business impact.',
  },
  {
    id: 'manager',
    label: 'Managers',
    shortLabel: 'Managers',
    emphasis: 'Owners, dependencies, and handoffs',
    message: 'Move the launch schedule back four weeks while we address critical issues from reliability testing. Assign owners to the recovery actions and confirm dependencies and handoffs in the revised plan.',
  },
  {
    id: 'affected',
    label: 'Affected stakeholders',
    shortLabel: 'Stakeholders',
    emphasis: 'What changes, support, and updated expectations',
    message: 'The launch will be four weeks later than planned while we address critical issues found in reliability testing. We recognize this affects your plans. We’ll explain the updated timing and how to get support.',
  },
];

export function mount(host, d3) {
  const figure = d3.select(host);
  const controls = figure.append('div').attr('class', 'figure-controls');
  const label = controls.append('label').text('Audience ');
  const select = label.append('select');
  select.selectAll('option').data(audiences).join('option')
    .attr('value', audience => audience.id)
    .text(audience => audience.label);

  const x = d3.scalePoint().domain(audiences.map(audience => audience.id)).range([61, 307]);
  const svg = figure.append('svg')
    .attr('class', 'figure-chart')
    .attr('viewBox', '0 0 368 112')
    .attr('aria-hidden', 'true');

  svg.append('rect')
    .attr('x', 64).attr('y', 6).attr('width', 240).attr('height', 34).attr('rx', 4)
    .attr('fill', 'var(--figure-series-a-soft)').attr('stroke', 'var(--accent)');

  svg.append('text')
    .attr('x', 184).attr('y', 28).attr('text-anchor', 'middle')
    .attr('class', 'figure-axis-label')
    .text('Launch delayed four weeks');

  const branches = svg.selectAll('path').data(audiences).join('path')
    .attr('d', audience => `M184 40V56H${x(audience.id)}V68`)
    .attr('fill', 'none');

  const nodes = svg.selectAll('g').data(audiences).join('g')
    .attr('transform', audience => `translate(${x(audience.id)},68)`);

  const boxes = nodes.append('rect')
    .attr('x', -53).attr('width', 106).attr('height', 36).attr('rx', 4);
  const captions = nodes.append('text')
    .attr('x', 0).attr('y', 23).attr('text-anchor', 'middle')
    .attr('font-size', 14)
    .text(audience => audience.shortLabel);

  const readout = figure.append('div').attr('class', 'figure-readout').attr('role', 'status');
  const emphasis = readout.append('p').append('strong');
  const example = readout.append('p');

  function show(choice) {
    const selected = audiences.find(audience => audience.id === choice);
    const active = audience => audience === selected;
    branches
      .attr('stroke', audience => active(audience) ? 'var(--accent)' : 'var(--line)')
      .attr('stroke-width', audience => active(audience) ? 2.5 : 1);
    branches.filter(active).raise();

    boxes
      .attr('stroke', audience => active(audience) ? 'var(--accent)' : 'var(--line)')
      .attr('stroke-width', audience => active(audience) ? 2 : 1)
      .attr('fill', audience => active(audience) ? 'var(--figure-series-a-soft)' : 'var(--panel)');
    captions.attr('font-weight', audience => active(audience) ? 700 : 400);
    emphasis.text(selected.emphasis);
    example.text(selected.message);
  }

  select.on('change', event => show(event.currentTarget.value));
  show(audiences[0].id);
}
