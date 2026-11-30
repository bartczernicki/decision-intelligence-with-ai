const sampleStep = 2.5;
const defaultPhrase = 'Probable';

// Relative curve heights read in image order from
// Images/DecisionIntelligenceFramework/DecisionExecution-QuantMethods-PerceptionsOfProbability.png.
// Sample positions run from 0% to 100% at 2.5-percentage-point intervals.
const distributions = new Map([
  ['Almost Certainly', [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    3, 4, 7, 9, 9, 6, 3, 0, 0, 0, 0, 4, 11, 19,
    28, 39, 57, 83, 96, 94, 72, 35, 12, 4, 0, 0, 0,
  ]],
  ['Highly Likely', [
    0, 0, 0, 0, 3, 6, 10, 11, 9, 6, 4, 3, 4, 7,
    9, 8, 5, 2, 0, 0, 3, 6, 10, 14, 19, 27, 41, 57,
    67, 69, 61, 46, 28, 14, 6, 2, 0, 0, 0, 0, 0,
  ]],
  ['Very Good Chance', [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 2, 6, 12, 17, 19, 21, 30, 44, 58, 66, 67, 59,
    44, 27, 14, 6, 3, 2, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['Probable', [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 5,
    11, 18, 23, 23, 23, 26, 36, 53, 71, 84, 90, 90, 83, 69,
    47, 29, 16, 9, 5, 3, 2, 0, 0, 0, 0, 0, 0,
  ]],
  ['Likely', [
    0, 0, 0, 0, 2, 4, 7, 9, 8, 6, 3, 2, 3, 5,
    10, 19, 30, 38, 41, 42, 47, 60, 73, 82, 85, 81, 71, 55,
    39, 30, 27, 24, 19, 12, 7, 4, 3, 2, 2, 0, 0,
  ]],
  ['We Believe', [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 7, 10,
    16, 28, 45, 72, 93, 101, 90, 61, 35, 29, 31, 36, 39, 38,
    32, 23, 15, 9, 7, 5, 3, 2, 0, 0, 0, 0, 0,
  ]],
  ['Probably', [
    0, 0, 0, 0, 2, 4, 8, 12, 13, 10, 7, 6, 8, 15,
    24, 33, 42, 57, 73, 82, 85, 80, 64, 45, 30, 21, 17, 18,
    21, 22, 18, 11, 5, 3, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['Better Than Even', [
    0, 0, 0, 0, 0, 0, 3, 7, 11, 15, 24, 31, 32, 32,
    42, 59, 75, 81, 78, 67, 49, 35, 24, 21, 20, 20, 19, 14,
    8, 4, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['About Even', [
    0, 2, 0, 2, 3, 5, 10, 17, 24, 29, 32, 33, 33, 43,
    59, 72, 76, 72, 61, 47, 34, 25, 21, 18, 15, 11, 7, 3,
    2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['We Doubt', [
    0, 0, 0, 0, 0, 0, 3, 7, 14, 24, 30, 32, 36, 45,
    58, 68, 73, 71, 61, 43, 30, 24, 25, 25, 23, 17, 11, 7,
    4, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['Improbable', [
    0, 0, 0, 0, 3, 9, 19, 30, 41, 52, 64, 74, 78, 77,
    69, 55, 40, 32, 30, 29, 27, 21, 12, 6, 3, 2, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['Unlikely (upper row)', [
    0, 0, 0, 4, 11, 22, 38, 54, 67, 74, 74, 65, 50, 36,
    26, 21, 18, 16, 11, 6, 4, 2, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['Probably Not (upper row)', [
    0, 0, 2, 7, 17, 36, 62, 81, 85, 72, 46, 26, 18, 16,
    16, 13, 8, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 2, 4, 5, 3, 2, 0, 0,
  ]],
  ['Unlikely (lower row)', [
    0, 0, 0, 4, 11, 24, 46, 65, 74, 74, 65, 48, 32, 23,
    19, 18, 16, 12, 8, 5, 3, 3, 2, 2, 3, 3, 2, 0,
    0, 0, 0, 2, 4, 6, 7, 5, 3, 0, 0, 0, 0,
  ]],
  ['Probably Not (lower row)', [
    0, 0, 2, 12, 37, 69, 86, 84, 71, 50, 34, 24, 20, 19,
    19, 19, 16, 12, 8, 5, 3, 2, 0, 2, 4, 6, 6, 4,
    2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]],
  ['Almost No Chance', [
    0, 0, 0, 8, 21, 42, 65, 78, 81, 74, 55, 32, 19, 15,
    16, 17, 13, 8, 4, 3, 2, 2, 2, 2, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 3, 4, 6, 5, 3, 0, 0,
  ]],
  ['Highly Unlikely', [
    0, 0, 0, 10, 31, 66, 83, 82, 66, 37, 18, 10, 8, 9,
    12, 13, 10, 5, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 3, 6, 9, 12, 12, 10, 7, 4, 3, 2, 0,
  ]],
  ['Chances Are Slight', [
    3, 6, 10, 20, 39, 63, 80, 81, 69, 50, 33, 24, 22, 23,
    25, 24, 20, 14, 9, 6, 5, 3, 3, 4, 5, 6, 8, 9,
    6, 3, 4, 7, 10, 11, 9, 5, 6, 9, 10, 7, 3,
  ]],
]);

function centralRange(heights) {
  // Integrate the piecewise linear trace in units of one sample step.
  const cumulative = [0];
  for (let index = 1; index < heights.length; index++) {
    cumulative.push(cumulative[index - 1] + (heights[index - 1] + heights[index]) / 2);
  }

  return [0.025, 0.975].map(percentile => {
    const target = percentile * cumulative.at(-1);
    const index = cumulative.findIndex(area => area >= target);
    const remaining = target - cumulative[index - 1];
    const left = heights[index - 1];
    const change = heights[index] - left;
    // Solve for the fraction of the segment with the target area.
    const fraction = 2 * remaining / (left + Math.sqrt(Math.max(0, left ** 2 + 2 * change * remaining)));
    return [(index - 1 + fraction) * sampleStep, left + fraction * change];
  });
}

export function mount(host, d3) {
  const phrases = [...distributions.keys()];
  const lastPhraseIndex = phrases.length - 1;
  const figure = d3.select(host);
  const controls = figure.append('div').attr('class', 'figure-controls probability-phrase-controls');
  const selectLabel = controls.append('label');
  selectLabel.append('span').text('Probability phrase');
  const selector = selectLabel.append('select');
  selector.selectAll('option').data(phrases).join('option')
    .attr('value', phrase => phrase).text(phrase => phrase);
  const sliderLabel = controls.append('label');
  sliderLabel.append('span').text('Step through phrases');
  const slider = sliderLabel.append('input').attr('type', 'range')
    .attr('min', 0).attr('max', lastPhraseIndex).attr('step', 1);
  figure.append('p').attr('class', 'figure-note')
    .text('Move the slider right to step from lower to higher probability phrases, or choose a specific phrase from the dropdown.');
  const readout = figure.append('p').attr('class', 'figure-readout').attr('role', 'status');

  const chart = figure.append('svg').attr('class', 'figure-chart')
    .attr('viewBox', '0 0 360 164').attr('role', 'img');
  const x = d3.scaleLinear().domain([0, 100]).range([24, 336]);
  const baseline = 118;
  const top = 18;
  const y = d3.scaleLinear().range([baseline, top]);
  const area = d3.area().x(([probability]) => x(probability))
    .y0(baseline).y1(([, height]) => y(height));
  const line = d3.line().x(([probability]) => x(probability)).y(([, height]) => y(height));

  const wholeCurve = chart.append('path').attr('fill', 'var(--panel-subtle)');
  const shadedRange = chart.append('path').attr('fill', 'var(--figure-series-a-soft)');
  const guides = chart.selectAll('line').data([0, 1]).join('line')
    .attr('y1', top).attr('y2', baseline)
    .attr('stroke', 'var(--accent)').attr('stroke-dasharray', '3 3');
  const outline = chart.append('path').attr('fill', 'none')
    .attr('stroke', 'var(--accent)').attr('stroke-width', 2);
  chart.append('g').attr('class', 'figure-axis').style('font-size', '16px')
    .attr('transform', 'translate(0 ' + baseline + ')')
    .call(d3.axisBottom(x).tickValues([0, 25, 50, 75, 100])
      .tickFormat(value => value + '%').tickSizeOuter(0));
  chart.append('text').attr('class', 'figure-axis-label')
    .attr('x', x(50)).attr('y', 157).attr('text-anchor', 'middle')
    .text('Perceived probability');

  function update(index) {
    const phrase = phrases[index];
    const heights = distributions.get(phrase);
    const points = heights.map((height, index) => [index * sampleStep, height]);
    const endpoints = centralRange(heights);
    const [lower, upper] = endpoints;
    const between = points.filter(([probability]) => probability > lower[0] && probability < upper[0]);
    const summary = 'Estimated 95% range · ' + endpoints.map(([value]) => Math.round(value) + '%').join('–');
    y.domain([0, d3.max(heights)]);

    selector.property('selectedIndex', index);
    slider.property('value', lastPhraseIndex - index).attr('aria-valuetext', phrase)
      .attr('aria-description', 'Current phrase is ' + phrase + '.');
    wholeCurve.attr('d', area(points));
    shadedRange.attr('d', area([lower, ...between, upper]));
    outline.attr('d', line(points));
    guides.data(endpoints).attr('x1', ([probability]) => x(probability))
      .attr('x2', ([probability]) => x(probability));
    readout.text(summary);
    chart.attr('aria-label', phrase + '. ' + summary + '. Distribution of perceived probability.');
  }

  selector.on('change', event => update(event.currentTarget.selectedIndex));
  slider.on('input', event => update(lastPhraseIndex - event.currentTarget.valueAsNumber));
  update(phrases.indexOf(defaultPhrase));
}
