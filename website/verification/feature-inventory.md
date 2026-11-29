# Website migration parity inventory

The baseline is the existing book at <https://www.decisionintelligencebook.ai/> and the generated output captured before migration. `baseline-manifest.json` records all 26 physical HTML paths, 317 original IDs, page titles, descriptions, and canonicals. It includes the home page, 24 configured chapters in six groups, and the compatibility redirect. The preserved pre-migration generated files were copied to `/private/tmp/decision-book-before` for this implementation session.

The baseline is a reading edition of saved notebooks. It does not execute code cells or make AI/model requests. The notebooks and original images/downloads remain the authored source.

| Area | Behavior to preserve | Verification |
| --- | --- | --- |
| Home | Hero, author/social/source links, framework cover, Start reading, grouped contents and logos | Static export tests; desktop/tablet/mobile screenshots |
| Navigation | Fixed sidebar, current chapter, version, mobile drawer/backdrop, previous/next, arrow shortcuts | Static structure tests; browser keyboard and drawer checks |
| Theme | Light default, dark theme, `di-theme` persistence, print colors | Both themes at each viewport and reload checks; storage-denied fallback not browser-verified |
| Content | Markdown/raw HTML, code highlighting, saved rich outputs, tables, original assets, callouts and three-dot dividers | Converter fixtures, all original asset lengths, representative screenshots |
| Chapter TOC | Authored h2–h4 headings in order; saved output headings excluded; glossary layout | Converter and exported TOC tests; glossary screenshots |
| Sections | Authored h1–h6 hierarchy, same-cell heading splits, distinct hidden source-cell counts, initially expanded content | Nested converter fixtures; browser toggles, focus and ARIA checks |
| Deep links | Original IDs, copy section link, folded ancestors opening, same-hash links, history, cached-page reset | Baseline IDs/local fragments; browser clipboard/history/focus checks |
| Reading | Reading progress reflects scrolling and folded content | Browser scroll/folding checks |
| Search | Pagefind modal, full-text results, result destinations and fragments, no folding controls indexed | Built index/artifact tests; browser search and result click checks |
| Printing | Navigation/controls hidden; all section bodies visible even when folded | CSS inspection; browser print-media check |
| SEO | Per-page title/description/canonical/social metadata, JSON-LD, sitemap and robots | All-page static tests; direct HTTP requests |
| Compatibility | Old 1i Applying URL redirects to 1k, preserving query and hash; excluded from search | Static redirect checks; browser redirect test |
| Hosting | Physical chapter requests return HTML without fallback; correct framework MIME types | Plain static server HTTP checks; upload script packaging review |

## Browser comparison protocol

Capture the baseline before modifying the reader and compare the replacement at **1440×900**, **768×1024**, and **390×844**, in light and dark themes. Use the same browser, viewport, fonts, zoom, and scroll location for each pair. Cover:

- `/index.html` (home and grouped contents).
- `/chapters/1a-introducing-the-decision-intelligence-framework.html` (narrative content).
- `/chapters/3a-simple-decision-prompts.html` (source code and saved output).
- `/chapters/10c-glossary.html` (glossary and TOC).

Inspect visible differences in layout, line wrapping, typography, spacing, colors, images, code, and controls. Save comparison captures and record any intentional differences. Exercise drawer/backdrop, theme persistence, search and result navigation, fold/count controls and keyboard arrows, deep links inside folded ancestors, copied links, browser back/forward, progress, and print output.

## Evidence status

- Route/anchor/metadata baseline: captured in `baseline-manifest.json`.
- Live-source baseline: `live-baseline.json` records that the 26 public HTML pages and public CSS/JavaScript matched the original tracked output byte for byte when captured.
- Original assets and CSS: retained in the repository and preserved baseline directory.
- Content parity: `renderer-parity.json` records matching normalized visible text SHA-256 and original content IDs for all 24 converted chapters. It excludes hidden prompt text and Unicode whitespace. This establishes text/ID preservation, not visual equivalence.
- Release build: the .NET exporter and standalone WebAssembly publish completed successfully, followed by Pagefind indexing and static validation.
- Converter, shared-reader, output-safety, and published-site tests: after the project naming changes, **40 passed, 0 failed, 0 skipped** (39 passed before the rename). The suite includes currency/math compatibility, readonly notebook/config input hashes, current exported text/ID comparisons, an actual-source syntax-token regression fixture, and acceptance of both legacy and renamed output ownership markers. Tests and fixtures are in `website/src/DecisionIntelligenceWithAI.Website.Tests/`. Reproduce from `website/src` with `dotnet test DecisionIntelligenceWithAI.Website.slnx -c Release --no-restore --disable-build-servers -p:UseSharedCompilation=false`.
- Project naming verification: the renamed solution resolves all four `DecisionIntelligenceWithAI.Website.*` projects. Fresh Release export and deployment packaging dry run passed using the existing configured version `0.8-preview.20261129`. A temporary server using the renamed build command passed 77 HTTP checks: 27 home/chapter/redirect requests, all 49 uncompressed framework assets, and a true 404. Published boot metadata names the new Client and Shared assemblies, with no stale assembly files. Browser startup/interop smoke testing after this rename remains unverified because both browser and native computer access are unavailable; these HTTP checks do not establish browser execution.
- Static HTTP: `http-results.json` records 32 checks, including physical chapter pages, framework WASM/JavaScript/JSON MIME types, and a true 404 for an unknown path.
- Search engine: `search-results.json` records 26 passing checks against the published Pagefind WebAssembly engine using filesystem data. It covers all chapter titles, a section result, and no-results handling. Separate native checks in `browser-results.json` verify the modal, query input, section-result navigation, shortcut, and Escape behavior. Reproduce the engine checks from `website/src` with `node ../verification/verify-search.mjs`.
- Deployment packaging: the explicit `--dry-run` completed successfully, rebuilding and verifying the site, preparing MIME/cache groups, and reporting that no Azure requests were made.
- Native browser interactions: Waterfox access became available. `browser-results.json` records observed folding, retained child state, hash reveal, same-hash links, focus transfer, clipboard, chapter shortcuts, history, theme persistence, mobile drawer/search, redirect and refresh checks. A real Pagefind lifecycle failure was found and fixed by importing its web components after Blazor mounts; the modal, query results and section navigation then passed in the browser.
- Syntax appearance: `lexer-parity.json` compares all **59 published code cells** with the baseline. Token text and CSS classes match exactly after replacing the initial approximate lexer with a .NET port of the original rules.
- Visual comparison: **final capture gate remains open**. The initial 48 screenshots cover all requested viewport/page/theme combinations; use `screenshots/index.html` to review them. Two initial desktop homepage captures show the wrong page, and six replacement code captures predate the lexer correction. These are explicitly flagged in `screenshot-manifest.json` and the gallery. Corrected home images were captured at exact URLs but remain in Downloads; final code/output recaptures are still needed.
- Print behavior: folded and expanded PDFs contain identical text and all 18 rendered pages match byte for byte. `print-results.json` and `print-review.md` record the evidence. Some illustrations cross page boundaries; a live baseline print is still needed to determine whether this differs from the original site.
- Reading progress: the final top/bottom scroll observation and progress recalculation after folding remain unverified. Captures were saved in Downloads but cannot yet be inspected or transferred; source inspection is not recorded as a runtime pass.
- Remaining browser access: native access dropped with `Sky Computer Use native pipe startup failed`, including after rebinding and runtime reset. File transfer from Downloads was also denied after approved escalation. Updated capture/print-baseline checks and final browser teardown remain open; no completion claim is made.
- Deployment: excluded from this migration run. No production upload, Azure resource change, or DNS change is authorized by the local verification goal.
