const records = [
  ['Clothing', 'Low', 'Yes'],
  ['Clothing', 'Low', 'Yes'],
  ['Clothing', 'Medium', 'Yes'],
  ['Clothing', 'Medium', 'Yes'],
  ['Clothing', 'High', 'No'],
  ['Electronics', 'High', 'No'],
  ['Electronics', 'Medium', 'No'],
  ['Electronics', 'Low', 'Yes'],
  ['Home Goods', 'Low', 'No'],
  ['Home Goods', 'Medium', 'No'],
];

const predictors = ['Product Type', 'Price Range'];

export function mount(host, d3) {
  const figure = d3.select(host);
  const controls = figure.append('label').attr('class', 'figure-controls');
  controls.append('span').text('Predictor');
  const selector = controls.append('select');
  selector.selectAll('option').data(predictors).join('option')
    .attr('value', (_, index) => index).text(predictor => predictor);
  const readout = figure.append('p').attr('class', 'figure-readout').attr('role', 'status');
  figure.append('p').attr('class', 'figure-note')
    .text('In-sample means these are the same 10 records used to build the rule. Test it on new records before relying on it.');
  const chart = figure.append('svg').attr('class', 'figure-chart')
    .attr('viewBox', '0 0 400 124').attr('role', 'img');
  const details = figure.append('ul').attr('class', 'figure-note');
  const notes = figure.append('p').attr('class', 'figure-note');
  const categoryOrder = [
    ['Clothing', 'Electronics', 'Home Goods'],
    ['Low', 'Medium', 'High'],
  ];

  function update(column) {
    const groups = d3.group(records, record => record[column]);
    const rules = categoryOrder[column].map(category => {
      const outcomes = groups.get(category).map(record => record[2]);
      const yes = outcomes.filter(outcome => outcome === 'Yes').length;
      const no = outcomes.length - yes;
      const prediction = yes > no ? 'Yes' : 'No';
      return { category, outcomes, yes, no, prediction, errors: Math.min(yes, no) };
    });
    const errors = d3.sum(rules, rule => rule.errors);
    const correct = records.length - errors;
    readout.text(predictors[column] + ' · ' + errors + ' errors · ' + correct + '/10 in-sample accuracy');
    chart.attr('aria-label', 'Results by ' + predictors[column] + '. ' + errors + ' of 10 predictions are errors.');

    const rows = chart.selectAll('g.rule-row').data(rules, rule => rule.category).join('g')
      .attr('class', 'rule-row').attr('transform', (_, index) => 'translate(0 ' + (8 + index * 39) + ')');
    rows.selectAll('text.rule-category').data(rule => [rule.category]).join('text')
      .attr('class', 'rule-category').attr('x', 4).attr('y', 20).attr('font-size', 16).text(category => category);
    const marks = rows.selectAll('g.rule-record')
      .data(rule => rule.outcomes.map(outcome => outcome === rule.prediction)).join('g')
      .attr('class', 'rule-record').attr('transform', (_, index) => 'translate(' + (126 + index * 34) + ' 0)');
    marks.selectAll('rect').data(correct => [correct]).join('rect')
      .attr('width', 28).attr('height', 28).attr('rx', 3)
      .attr('fill', correct => correct ? 'var(--figure-series-a-soft)' : 'var(--figure-series-b-soft)')
      .attr('stroke', correct => correct ? 'var(--accent)' : 'var(--figure-series-b)');
    marks.selectAll('text').data(correct => [correct]).join('text')
      .attr('x', 14).attr('y', 20).attr('text-anchor', 'middle').attr('font-size', 16)
      .text(correct => correct ? '✓' : '×');
    rows.selectAll('text.rule-errors').data(rule => [rule.errors]).join('text')
      .attr('class', 'rule-errors').attr('x', 305).attr('y', 20).attr('font-size', 15)
      .text(count => count + (count === 1 ? ' error' : ' errors'));

    details.selectAll('li').data(rules).join('li').text(rule =>
      rule.category + ' → predict ' + rule.prediction + ' (' + rule.yes + ' Yes, ' + rule.no + ' No).');
    notes.text(column === 0
      ? '✓ Correct prediction. × Error. Product Type wins with the fewest errors.'
      : '✓ Correct prediction. × Error. Medium is tied (2 Yes, 2 No). This demo chooses No for a tie. Either prediction gives two errors in that group.');
  }

  selector.on('change', event => update(Number(event.currentTarget.value)));
  update(0);
}
