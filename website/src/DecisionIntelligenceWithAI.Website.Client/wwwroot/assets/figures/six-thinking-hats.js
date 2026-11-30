export function mount(host, d3) {
  const rows = host.parentElement.querySelectorAll('.six-thinking-hats-frames [data-hat]');
  const frames = Array.from(rows, row => ({
    hat: row.dataset.hat,
    name: row.querySelector('dt').textContent,
    question: row.querySelector('dd > strong').textContent,
    considerations: row.querySelector('dd > p').textContent,
  }));

  const figure = d3.select(host);
  const controls = figure.append('div').attr('class', 'figure-controls')
    .attr('role', 'group').attr('aria-label', 'Six Thinking Hats');
  const buttons = controls.selectAll('button').data(frames).join('button')
    .attr('type', 'button').attr('data-hat', frame => frame.hat).text(frame => frame.name);
  const readout = figure.append('div').attr('class', 'figure-readout').attr('role', 'status');
  const question = readout.append('p').append('strong');
  const considerations = readout.append('p');

  function setFrame(selected) {
    buttons.attr('aria-pressed', frame => String(frame === selected));
    question.text(selected.question);
    considerations.text(selected.considerations);
  }

  buttons.on('click', (_, frame) => setFrame(frame));
  setFrame(frames[0]);
}
