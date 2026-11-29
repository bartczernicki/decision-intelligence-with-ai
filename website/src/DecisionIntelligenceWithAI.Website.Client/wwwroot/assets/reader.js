// Browser API adapter only. Razor owns notebook nodes and section state.
let cleanup = [];
let dotnet;

function listen(target, name, callback, options) {
  target.addEventListener(name, callback, options);
  cleanup.push(() => target.removeEventListener(name, callback, options));
}

function updateProgress() {
  const bar = document.querySelector('.reading-progress span');
  if (!bar) return;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const top = window.scrollY || document.documentElement.scrollTop;
  bar.style.width = (max > 0 ? Math.min(100, Math.max(0, top / max * 100)) : 0) + '%';
}

export function refreshProgress() {
  requestAnimationFrame(() => requestAnimationFrame(updateProgress));
}

function own(section, selector) {
  return [...section.querySelectorAll(selector)].find(element => element.closest('.notebook-section') === section);
}

function targetForHash(hash) {
  if (!hash || hash === '#') return null;
  const raw = hash.slice(1);
  let decoded = raw;
  try { decoded = decodeURIComponent(raw); } catch { /* Preserve malformed links harmlessly. */ }
  return document.getElementById(decoded) || document.getElementById(raw);
}

async function reveal(hash, reset = false) {
  const target = targetForHash(hash);
  const ids = [];
  if (target?.closest('.notebook-content')) {
    let section = target.closest('.notebook-section');
    while (section) {
      const body = own(section, '.section-body');
      if (body) ids.push(body.id);
      section = section.parentElement?.closest('.notebook-section');
    }
  }
  if (ids.length || reset) await dotnet.invokeMethodAsync('RevealSections', ids, reset);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (target) target.scrollIntoView({ block: 'start', behavior: 'auto' });
    updateProgress();
  }));
}

export function initialize(reference) {
  dispose();
  dotnet = reference;
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  listen(window, 'scroll', updateProgress, { passive: true });
  listen(window, 'resize', updateProgress);
  listen(window, 'hashchange', () => reveal(location.hash));
  listen(window, 'pageshow', event => {
    if (event.persisted) reveal(location.hash, true);
  });
  listen(document, 'click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search) {
      reveal(destination.hash);
    }
    if (link.classList.contains('chapter-link')) reference.invokeMethodAsync('CloseNavigation');
  });
  listen(window, 'keydown', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape' && document.body.classList.contains('nav-open')) {
      reference.invokeMethodAsync('CloseNavigation');
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.target.closest?.('.section-toggle,.section-hidden-count')) {
      event.preventDefault();
      return;
    }
    if (event.composedPath().some(element => element.isContentEditable
      || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)
      || element.classList?.contains('book-figure-interactive')
      || element.localName?.startsWith('pagefind-') || element.getAttribute?.('role') === 'dialog')) return;
    const next = document.querySelector(event.key === 'ArrowLeft' ? '[data-prev-chapter]' : '[data-next-chapter]');
    if (next) location.href = next.href;
  });
  requestAnimationFrame(() => {
    reveal(location.hash);
    document.body.dataset.readerReady = 'true';
  });
  const figures = [...document.querySelectorAll('.notebook-content figure[data-book-figure]')]
    .filter(figure => figure.querySelector(':scope > .book-figure-interactive'));
  if (figures.length) {
    import('./figures/index.js').then(async ({ mountFigures }) => {
      if (dotnet !== reference) return;
      await mountFigures(figures);
      refreshProgress();
    }).catch(error => console.warn('Book figures could not start.', error));
  }
  updateProgress();
  return theme;
}

export async function initializeSearch() {
  // Pagefind retains registered modal instances after disconnection. Loading it
  // on the exported snapshot would leave a detached modal first in its registry
  // when WebAssembly replaces #app. Upgrade the mounted reader's hosts only.
  await import('/pagefind/pagefind-component-ui.js');
  document.body.dataset.searchReady = 'true';
}

export function setTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = normalized;
  try { localStorage.setItem('di-theme', normalized); } catch { /* Visual changes still work without storage. */ }
}

export function setNav(open) {
  document.body.classList.toggle('nav-open', open);
}

export function prepareSectionFocus(bodyId, expanded) {
  const body = document.getElementById(bodyId);
  const section = body?.closest('.notebook-section');
  if (!section) return;
  const toggle = own(section, '.section-toggle');
  const count = own(section, '.section-hidden-count');
  if ((!expanded && body.contains(document.activeElement)) || (expanded && count?.contains(document.activeElement))) toggle?.focus();
}

export async function copyLink(id) {
  const url = new URL(location.href);
  url.hash = id;
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url.toString());
      return true;
    }
  } catch { /* Offer a selectable URL when clipboard permissions are unavailable. */ }
  window.prompt('Copy section link', url.toString());
  return false;
}

export function dispose() {
  cleanup.forEach(remove => remove());
  cleanup = [];
  dotnet = undefined;
}
