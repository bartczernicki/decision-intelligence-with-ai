// Creates a local verification artifact. It is not included in the book output.
// All metadata is embedded so opening screenshots/index.html needs no server.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const screenshotDirectory = path.join(directory, 'screenshots');
const manifest = JSON.parse(await fs.readFile(path.join(directory, 'screenshot-manifest.json'), 'utf8'));
let metrics = { pairs: [] };
try { metrics = JSON.parse(await fs.readFile(path.join(directory, 'screenshot-metrics.json'), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const pairs = [];
for (const baseline of manifest.captures.filter(capture => capture.site === 'baseline')) {
  const replacement = manifest.captures.find(capture => capture.site === 'replacement' &&
    ['page', 'width', 'height', 'theme'].every(key => capture[key] === baseline[key]));
  if (!replacement) throw new Error('Missing replacement capture for ' + baseline.file);
  const metric = metrics.pairs.find(pair => pair.baseline === baseline.file && pair.replacement === replacement.file);
  const [before, after] = await Promise.all([baseline.file, replacement.file].map(async file =>
    crypto.createHash('sha256').update(await fs.readFile(path.join(screenshotDirectory, file))).digest('hex')));
  pairs.push({ baseline, replacement, metric, baselineSha256: before, replacementSha256: after,
    metricsCurrent: Boolean(metric && metric.baselineSha256 === before && metric.replacementSha256 === after) });
}
const data = JSON.stringify({ manifest, pairs }).replaceAll('<', '\\u003c');
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Decision Intelligence website screenshot comparisons</title>
  <style>
    :root { color-scheme:light; font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; color:#182128; background:#eef1f4; }
    * { box-sizing:border-box; }
    body { margin:0; font-size:16px; line-height:1.5; }
    header { background:#fff; border-bottom:1px solid #c7d0d7; padding:24px; }
    h1 { font-size:24px; margin:0 0 8px; font-weight:650; }
    header p { max-width:100ch; margin:0; color:#44515d; }
    .toolbar { display:flex; flex-wrap:wrap; gap:16px; padding:18px 24px; align-items:end; }
    label { display:grid; gap:4px; font-size:14px; color:#394753; }
    select,button { font:inherit; color:#182128; border:1px solid #9aa9b5; background:#fff; padding:8px 12px; border-radius:5px; min-height:44px; }
    button { cursor:pointer; }
    button:hover { background:#e3eaf0; }
    button:focus-visible,select:focus-visible,a:focus-visible { outline:3px solid #2669a0; outline-offset:2px; }
    .check { display:flex; align-items:center; gap:8px; min-height:44px; }
    .check input { width:18px; height:18px; }
    .navigation { display:flex; align-items:center; gap:10px; margin-left:auto; }
    #position { color:#44515d; min-width:55px; text-align:center; font-size:14px; }
    #summary { margin:0 24px 16px; background:#fff; border:1px solid #c7d0d7; border-radius:6px; padding:12px 16px; }
    #summary p { margin:0; }
    #summary p+p { margin-top:4px; }
    .muted { color:#52616d; font-size:14px; }
    .warning { color:#7c3b0c; font-weight:600; }
    .comparison { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:16px; margin:0 24px 24px; }
    figure { margin:0; background:#fff; border:1px solid #b9c5ce; border-radius:6px; overflow:hidden; min-width:0; }
    figcaption { padding:12px 16px; display:grid; gap:2px; border-bottom:1px solid #c7d0d7; }
    figcaption strong { font-size:18px; }
    figcaption a { color:#185b8c; overflow-wrap:anywhere; }
    .capture { overflow:auto; max-height:calc(100vh - 345px); min-height:240px; background:#d5dce2; }
    .capture img { display:block; width:100%; height:auto; max-width:none; margin:0 auto; }
    .actual .capture img { width:var(--capture-width); margin:0; }
    .actual .capture { max-height:calc(100vh - 345px); }
    details { margin:0 24px 24px; color:#44515d; font-size:14px; }
    details code { overflow-wrap:anywhere; }
    @media(max-width:800px) { .toolbar { gap:12px; } .navigation { margin-left:0; } .comparison { gap:10px; margin:0 12px 18px; } header,.toolbar { padding:18px; } #summary { margin:0 12px 12px; } figcaption { padding:8px; } figcaption strong { font-size:16px; } .capture { max-height:70vh; } }
    @media print { .toolbar,details { display:none; } header { padding:0 0 12px; } body { background:white; } .comparison { margin:0; } .capture { max-height:none!important; overflow:visible; } .capture img { width:100%!important; } }
  </style>
</head>
<body>
  <header>
    <h1>Website screenshot comparisons</h1>
    <p>Review matching viewport, page, and theme captures from the live book and local replacement. Pixel measurements describe image differences; they do not establish a pass or verify navigation, interactions, or the captured route and scroll position.</p>
  </header>
  <div class="toolbar" aria-label="Comparison controls">
    <label>Viewport<select id="viewport"></select></label>
    <label>Page<select id="page"></select></label>
    <label>Theme<select id="theme"></select></label>
    <label>Image size<select id="size"><option value="fit">Fit each column</option><option value="actual">Actual CSS size</option></select></label>
    <label class="check"><input id="sync" type="checkbox" checked>Match panel scrolling</label>
    <div class="navigation"><button id="previous" type="button">Previous</button><span id="position"></span><button id="next" type="button">Next</button></div>
  </div>
  <div id="summary" role="status" aria-live="polite"></div>
  <main class="comparison" id="comparison">
    <figure>
      <figcaption><strong>Baseline — live book</strong><a id="baseline-site" target="_blank" rel="noopener"></a><span class="muted" id="baseline-size"></span></figcaption>
      <div class="capture" id="baseline-panel"><img id="baseline-image" alt=""></div>
    </figure>
    <figure>
      <figcaption><strong>Replacement — local build</strong><a id="replacement-site" target="_blank" rel="noopener"></a><span class="muted" id="replacement-size"></span></figcaption>
      <div class="capture" id="replacement-panel"><img id="replacement-image" alt=""></div>
    </figure>
  </main>
  <details><summary>Capture provenance and metric definitions</summary><div id="provenance"></div><p>RGB MAE is the mean absolute difference of decoded red, green, and blue channels, on a 0–255 scale. “Changed over 8” counts pixels where at least one channel differs by more than 8. Exact pixel percentage compares decoded RGB values. Metrics include the complete screenshot, with no image alignment, cropping, or alteration. Sidebars and scroll positions can affect the numbers.</p></details>
  <script type="application/json" id="comparison-data">${data}</script>
  <script>
    const { manifest, pairs } = JSON.parse(document.getElementById('comparison-data').textContent);
    const byId = id => document.getElementById(id);
    const labels = {home:'Home',narrative:'Narrative', 'code-output':'Code / output',glossary:'Glossary'};
    const viewport = byId('viewport'), page = byId('page'), theme = byId('theme');
    const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const addOption = (select,value,label) => { const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option); };
    [...new Set(pairs.map(pair=>pair.baseline.width+'x'+pair.baseline.height))].sort((a,b)=>parseInt(b)-parseInt(a)).forEach(value=>addOption(viewport,value,value.replace('x',' × ')));
    [...new Set(pairs.map(pair=>pair.baseline.page))].forEach(value=>addOption(page,value,labels[value]||value));
    ['light','dark'].filter(value=>pairs.some(pair=>pair.baseline.theme===value)).forEach(value=>addOption(theme,value,value[0].toUpperCase()+value.slice(1)));
    const pairKey = pair => pair.baseline.width+'x'+pair.baseline.height;
    const find = () => pairs.findIndex(pair=>pairKey(pair)===viewport.value&&pair.baseline.page===page.value&&pair.baseline.theme===theme.value);
    const format = number => new Intl.NumberFormat('en',{maximumFractionDigits:4}).format(number);
    function show(){
      const index=find(),pair=pairs[index];
      if(!pair){byId('summary').textContent='No capture for this selection.';return;}
      for(const side of ['baseline','replacement']){
        const capture=pair[side],image=byId(side+'-image'),link=byId(side+'-site'),panel=byId(side+'-panel');
        image.src=encodeURI(capture.file);
        image.alt=(side==='baseline'?'Live baseline':'Local replacement')+' — '+labels[capture.page]+', '+capture.width+' × '+capture.height+', '+capture.theme+' theme';
        panel.style.setProperty('--capture-width',capture.width+'px');panel.scrollTop=0;panel.scrollLeft=0;
        link.textContent=manifest[side];link.href=manifest[side];
        byId(side+'-size').textContent=capture.width+' × '+capture.height+' CSS pixels · DPR '+capture.dpr+' · '+capture.pixelWidth+' × '+capture.pixelHeight+' PNG';
      }
      const metric=pair.metric;
      const captureNotes=[...new Set(['baseline','replacement'].flatMap(side=>[pair[side].captureNote,pair[side].coverageNote]).filter(Boolean))];
      byId('summary').innerHTML='<p><strong>'+escape(labels[pair.baseline.page])+' · '+escape(viewport.options[viewport.selectedIndex].text)+' · '+escape(theme.options[theme.selectedIndex].text)+'</strong></p>'+
        captureNotes.map(note=>'<p class="warning">'+escape(note)+'</p>').join('')+
        (!metric?'<p class="warning">No pixel metrics recorded.</p>':!pair.metricsCurrent?'<p class="warning">These captures have changed since the metric run. Re-run compare-screenshots.mjs before interpreting the measurements.</p>':
          '<p>RGB MAE: <strong>'+format(metric.fullImage.rgbMeanAbsoluteError)+'</strong> / 255 · Changed over 8: <strong>'+format(metric.fullImage.changedOver8Percent)+'%</strong> · Exact RGB pixels: <strong>'+format(metric.fullImage.exactPixelPercent)+'%</strong></p>')+
        '<p class="muted">Use actual CSS size to inspect text and code. Confirm matching content and scroll location before attributing differences to layout.</p>';
      byId('position').textContent=(index+1)+' / '+pairs.length;
      byId('provenance').innerHTML=['baseline','replacement'].map(side=>'<p><strong>'+escape(side)+'</strong>: <a href="'+encodeURI(pair[side].file)+'">'+escape(pair[side].file)+'</a><br>Original capture: '+escape(pair[side].original)+'<br>SHA-256: <code>'+escape(pair[side+'Sha256'])+'</code></p>').join('');
      history.replaceState(null,'','#'+viewport.value+'/'+page.value+'/'+theme.value);
    }
    [viewport,page,theme].forEach(select=>select.addEventListener('change',show));
    byId('size').addEventListener('change',()=>byId('comparison').classList.toggle('actual',byId('size').value==='actual'));
    for(const [id,step] of [['previous',-1],['next',1]])byId(id).addEventListener('click',()=>{
      const pair=pairs[(find()+step+pairs.length)%pairs.length];viewport.value=pairKey(pair);page.value=pair.baseline.page;theme.value=pair.baseline.theme;show();
    });
    let syncing=false;
    for(const side of ['baseline','replacement'])byId(side+'-panel').addEventListener('scroll',()=>{
      if(syncing||!byId('sync').checked)return;
      syncing=true;const source=byId(side+'-panel'),target=byId((side==='baseline'?'replacement':'baseline')+'-panel');
      target.scrollTop=source.scrollTop;target.scrollLeft=source.scrollLeft;
      requestAnimationFrame(()=>{syncing=false;});
    });
    const saved=location.hash.slice(1).split('/');
    if(saved.length===3){viewport.value=saved[0];page.value=saved[1];theme.value=saved[2];}
    show();
  </script>
</body>
</html>`;
await fs.writeFile(path.join(screenshotDirectory, 'index.html'), html);
console.log('Wrote '+path.join(screenshotDirectory, 'index.html')+' ('+pairs.length+' comparison pairs; embedded metadata, no fetch).');
