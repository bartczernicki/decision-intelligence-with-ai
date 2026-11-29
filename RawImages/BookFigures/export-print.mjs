import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Run with Node.js and Chrome. Set CHROME_PATH if Chrome is installed elsewhere.
const source = fileURLToPath(new URL('../../Images/BookFigures/', import.meta.url));
const output = fileURLToPath(new URL('Print/', import.meta.url));
const figureWidth = 4.5;
const color = {
  '--panel': '#fff',
  '--ink': '#36342f',
  '--heading': '#2c2b27',
  '--muted': '#6b685e',
  '--line': '#d7d3c8',
  '--accent': '#3d6252',
  '--figure-series-a-soft': '#e1e9df',
  '--figure-series-b': '#8b4a32',
  '--figure-series-b-soft': '#f0e1d6',
};
const grayscale = {
  '--panel': '#fff',
  '--ink': '#222',
  '--heading': '#111',
  '--muted': '#555',
  '--line': '#aaa',
  '--accent': '#303030',
  '--figure-series-a-soft': '#ededed',
  '--figure-series-b': '#666',
  '--figure-series-b-soft': '#e0e0e0',
};

const figures = (await readdir(source)).filter(name => name.endsWith('.svg')).sort();
if (!figures.length) throw new Error('No SVG figure masters found.');
const workspace = await mkdtemp(join(tmpdir(), 'di-print-figures-'));
const chromePath = process.env.CHROME_PATH ?? (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : 'google-chrome');
const chrome = spawn(chromePath, [
  '--headless', '--remote-debugging-pipe', '--no-first-run', '--disable-background-networking',
  '--disable-extensions', '--use-mock-keychain', '--user-data-dir=' + join(workspace, 'profile'), 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const closed = new Promise(resolve => chrome.once('close', resolve));
const pending = new Map();
let failure;
let buffered = '';
let sequence = 0;

function fail(error) {
  failure = error;
  for (const request of pending.values()) request.finish(error);
}

chrome.on('error', fail);
chrome.on('exit', (code, signal) => fail(new Error('Chrome closed: ' + (signal ?? code))));
chrome.stdio[3].on('error', fail);
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  buffered += chunk;
  let end;
  while ((end = buffered.indexOf('\0')) !== -1) {
    const message = JSON.parse(buffered.slice(0, end));
    buffered = buffered.slice(end + 1);
    const error = message.error && new Error(message.error.message);
    pending.get(message.id)?.finish(error, message.result);
  }
});

function command(method, params = {}, sessionId) {
  if (failure) return Promise.reject(failure);
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => pending.get(id)?.finish(new Error(method + ' timed out')), 20_000);
    pending.set(id, {
      finish(error, result) {
        clearTimeout(timeout);
        pending.delete(id);
        if (error) reject(error);
        else resolve(result);
      },
    });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}

try {
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => command(method, params, sessionId);
  const { frameTree } = await page('Page.getFrameTree');
  for (const [variant, palette] of Object.entries({ color, grayscale })) {
    const stage = join(workspace, variant);
    await mkdir(stage);
    const tokens = Object.entries({ ...palette, '--serif': 'Georgia', '--sans': 'Arial' })
      .map(([key, value]) => `${key}: ${value} !important;`).join('\n');
    for (const name of figures) {
      const svg = await readFile(join(source, name), 'utf8');
      const viewBox = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
      if (!viewBox) throw new Error(name + ' requires a zero-origin viewBox.');
      const width = Number(viewBox[1]);
      const height = Number(viewBox[2]);
      if (!width || !height) throw new Error(name + ' has an empty viewBox.');
      const paperHeight = figureWidth * height / width;
      const html = `<!doctype html><meta charset="utf-8"><style>
        @page { size: ${figureWidth}in ${paperHeight}in; margin: 0; }
        html, body { margin: 0; overflow: hidden; }
        body > svg { display: block; width: ${figureWidth}in; height: ${paperHeight}in;
          color-scheme: light; print-color-adjust: exact; ${tokens} }
        </style>${svg}`;
      await page('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
      const check = await page('Runtime.evaluate', {
        awaitPromise: true,
        returnByValue: true,
        expression: `document.fonts.ready.then(() => {
          const labels = [...document.querySelectorAll('svg text, svg tspan')];
          const figure = document.querySelector('svg').getBoundingClientRect();
          const tooSmall = labels.filter(label => {
            const matrix = label.getScreenCTM();
            const pointSize = parseFloat(getComputedStyle(label).fontSize) * Math.hypot(matrix.c, matrix.d) * 0.75;
            return pointSize < 8.99;
          }).map(label => label.textContent);
          const clipped = labels.filter(label => {
            const box = label.getBoundingClientRect();
            return box.left < figure.left - 0.5 || box.right > figure.right + 0.5
              || box.top < figure.top - 0.5 || box.bottom > figure.bottom + 0.5;
          }).map(label => label.textContent);
          return { tooSmall, clipped };
        })`,
      });
      if (check.exceptionDetails) throw new Error('Could not verify type size for ' + name);
      const { tooSmall, clipped } = check.result.value;
      if (tooSmall.length || clipped.length) {
        throw new Error(name + ' has labels smaller than 9 pt or outside the figure: ' + [...tooSmall, ...clipped].join(', '));
      }
      const { data } = await page('Page.printToPDF', {
        paperWidth: figureWidth,
        paperHeight,
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
        marginTop: 0,
        marginRight: 0,
        marginBottom: 0,
        marginLeft: 0,
      });
      await writeFile(join(stage, name.replace(/\.svg$/, '.pdf')), Buffer.from(data, 'base64'));
    }
  }

  for (const variant of ['color', 'grayscale']) {
    const destination = join(output, variant);
    await mkdir(destination, { recursive: true });
    for (const name of await readdir(join(workspace, variant))) {
      await copyFile(join(workspace, variant, name), join(destination, name));
    }
  }
  console.log(`Exported ${figures.length * 2} vector PDFs at ${figureWidth} inches wide to ${output}`);
} finally {
  chrome.kill();
  await closed;
  await rm(workspace, { recursive: true, force: true });
}
