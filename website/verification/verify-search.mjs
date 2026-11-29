// Executes the published Pagefind WASM search engine against local index files.
// This checks search data/results, independently of the browser modal UI.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const website = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(process.argv[2] || path.join(website, 'dist'));
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== 'file:') return fetchOriginal(input, options);
  return new Response(await fs.readFile(url), {
    headers: { 'Content-Type': url.pathname.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' },
  });
};

const modulePath = path.join(dist, 'pagefind', 'pagefind.js');
const moduleSource = await fs.readFile(modulePath);
const pagefind = await import(`data:text/javascript;base64,${moduleSource.toString('base64')}`);
const instance = pagefind.createInstance({
  basePath: pathToFileURL(path.dirname(modulePath) + path.sep).href,
  baseUrl: '/', language: 'en',
});
const results = [];
try {
  const { catalog } = JSON.parse(await fs.readFile(path.join(dist, 'content', 'index.json'), 'utf8'));
  for (const chapter of catalog.chapters) {
    const query = chapter.title;
    const response = await instance.search(query);
    const hits = await Promise.all(response.results.map(result => result.data()));
    const expected = '/chapters/' + chapter.file;
    assert(hits.some(hit => hit.url.split('#')[0] === expected), `Search does not return ${expected} for ${query}`);
    assert(!hits.some(hit => hit.url.includes('/1i-applying-')), 'Legacy redirect leaked into search');
    results.push({ query, expected, matches: hits.length, passed: true });
  }
  const laplace = await instance.search('"Laplace"');
  const hit = await laplace.results[0].data();
  assert.equal(hit.url, '/chapters/1c-gathering-intelligence.html');
  assert(hit.sub_results.some(result => result.url.includes('#Gathering-Perfect-Intelligence-')));
  results.push({ query: '"Laplace"', expected: hit.url, sectionResults: hit.sub_results.length, passed: true });
  const absent = await instance.search('"qxvzzpqw nonexistent phrase"');
  assert.equal(absent.results.length, 0);
  results.push({ query: '"qxvzzpqw nonexistent phrase"', matches: 0, passed: true });
  const report = { verification: 'Published Pagefind WASM engine; filesystem data, no browser UI', results };
  await fs.writeFile(path.join(website, 'verification', 'search-results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`Pagefind: ${results.length} checks passed, including all ${catalog.chapters.length} chapters, section results, and an empty result.`);
} finally {
  await instance.destroy();
  globalThis.fetch = fetchOriginal;
}
