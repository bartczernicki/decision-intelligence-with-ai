# Decision Intelligence .NET Website

The book reader is a .NET 11 standalone Blazor WebAssembly application. A .NET exporter reads the notebooks selected in `src/build_website_config.json`, renders the shared Razor components into physical HTML pages, and builds the Pagefind search index. Published hosting needs only static files. The website build does not require Python, Jupyter, a .NET server, or notebook execution.

## Folder Layout

Paths below are relative to `website/`.

- `src/DecisionIntelligenceWithAI.Website.Shared/` contains reader components and content models shared by export and WebAssembly.
- `src/DecisionIntelligenceWithAI.Website.Client/` is the standalone WebAssembly host.
- `src/DecisionIntelligenceWithAI.Website.Build/` contains notebook conversion, static export, verification, and local serving.
- `src/DecisionIntelligenceWithAI.Website.slnx` is the website solution.
- `src/global.json` selects the website's .NET SDK.
- `src/assets/` contains the retained stylesheet and favicon.
- `src/build_website_config.json` controls the book version, production site URL, and which notebooks are included.
- `dist/` contains the generated static website.
- `src/DecisionIntelligenceWithAI.Website.Tests/` contains converter and complete-publish regression tests and their fixtures.
- `tests-js/` contains dependency-free tests for the home cinematic's story timing, playback clock, surface activation, and panel compositing.
- `verification/` records the original routes/anchors and parity checks.

## Build

Install the .NET 11 SDK and Node.js/npm. From the repository root, enter the website source directory and build:

```bash
cd website/src
dotnet run --project DecisionIntelligenceWithAI.Website.Build -c Release -- build
```

This publishes WebAssembly, converts the saved notebooks without executing cells, exports the home and chapter HTML, copies original images/downloads, builds the search index, and validates the result in `../dist/` (`website/dist/` from the repository root). Dependency restore needs access to NuGet and the pinned Pagefind package on the first build. No Azure requests are made.

Generated files in `website/dist/`, .NET `bin/` and `obj/` folders, test results, and package caches are ignored by Git. Build the site locally instead of committing generated output; keep source code, notebooks, original images, and test fixtures in version control.

To include or exclude notebooks, edit `build_website_config.json` in `website/src` and change `include_in_build`.

To update canonical links, Open Graph URLs, `robots.txt`, and `sitemap.xml` for a different deployment host, edit `site_url` in the same configuration file.

Every chapter retains its original `.html` path, heading IDs, and initial page metadata. Its exported body is readable before WebAssembly starts. Chapter links use full-document navigation, so a plain static host can return the correct content and social metadata directly. The notebook files are never rewritten by a website build.

## Automated Checks

Build the site first, then run the tests, static-file verification, and search checks from `website/src`:

```bash
dotnet test DecisionIntelligenceWithAI.Website.slnx -c Release
dotnet run --project DecisionIntelligenceWithAI.Website.Build -c Release --no-build -- verify
node ../verification/verify-search.mjs
node --test ../tests-js/*.test.mjs
```

The search check runs the published Pagefind WebAssembly search engine against the local index files, including all chapter titles, a section result, and a no-results query. It does not exercise the browser modal. Static tests also recheck the exported chapter text hashes and original content IDs against the captured baseline.

## Home Cinematic

The home page replaces the cover image with a Three.js cinematic that blends into the book background and automatically repeats a 30-second story while visible. The opening shows “What makes a decision worth trusting?” from the first frame as an animated diagram traces a route to a decision. The tour introduces the five framework stages in illustrated scenes lasting four seconds each and connects them to the practical AI workshop. The two locally sourced quotes alternate between loops.

On wide screens, each framework description and its original book illustration appear side by side. When the player is narrower than 620 pixels, they stack in a taller 4:5 viewport, keeping the illustration uncropped and its description readable, including beside the desktop sidebar.

Click or tap the cinematic to pause or resume at the current position. When the surface has keyboard focus, Enter or Space performs the same action. Playback uses the surface itself, with no visible buttons, progress bar, timer, or transcript accordion. A visually hidden transcript provides the framework descriptions, illustration descriptions, overview, and quotations to assistive technology.

Playback suspends while the cinematic is offscreen or the browser tab is hidden, then continues from the same active-playback position when visible unless the user explicitly paused it. Reduced-motion preferences show a static presentation until an explicit click, tap, or focused Enter/Space starts playback. Turning reduced motion off resumes automatic playback unless the user explicitly paused it. The exported HTML retains readable fallback content before WebAssembly starts and when the scene cannot initialize.

Three.js r187 is vendored locally under the client's `wwwroot/assets/cinematic/` assets with its MIT license. The cinematic requires no runtime CDN or external script download. Its pure story, clock, activation, and render-order tests run with Node's built-in test runner and do not require a browser or WebGL. Visual appearance and native playback still require browser review.

### Cinematic illustrations

The five scene illustrations are optimized JPEG derivatives of the original book PNGs in `Images/DecisionIntelligenceFramework/`. Each is 768 pixels wide, encoded using `sips` JPEG quality 82, with its complete aspect ratio and original colors retained. The four landscape images are 768×512; the Minto Pyramid is 768×768. Together the five files occupy 789,087 bytes. Their source mapping and regeneration command are recorded in the [illustration provenance](src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/images/README.md).

The exported question poster remains visible while images load. Failed requests, including requests that take longer than eight seconds, leave the affected framework panel readable with text alone. The visually hidden transcript remains available when the cinematic cannot initialize.

## Test Locally

Run the preview from `website/src`:

```bash
dotnet run --project DecisionIntelligenceWithAI.Website.Build -c Release --no-build -- serve --port 8765
```

Open `http://127.0.0.1:8765/`. The preview serves the published files without SPA fallback rewriting; direct chapter requests and refreshes must work. Pagefind and WebAssembly require HTTP, rather than `file://`.

Check chapter navigation, search, light/dark themes, section folding, and mobile navigation in the browser.

To stop the local server, press `Ctrl+C` in the terminal where it is running.

If that terminal is no longer available, stop the process listening on port `8765`:

```bash
lsof -ti tcp:8765 | xargs kill
```

## Deploy To Azure Blob Static Website

Deployment is a separate, explicit action. Local build, verification, tests, and preview do not upload anything or change Azure/DNS.

Use an existing storage account with static website hosting enabled and `index.html` as the index document. The physical chapter files do not need an `index.html` error-document SPA workaround. Authenticate the Azure CLI using your normal login and storage data permissions. Run both deployment examples below from the repository root. To review the upload packaging without making any Azure requests:

```bash
website/src/deploy_website.sh "<storage-account-name>" --dry-run
```

When deployment is separately authorized, this command rebuilds, verifies, and uploads the output to `$web`:

```bash
website/src/deploy_website.sh "<storage-account-name>" [resource-group]
```

The contents of `website/dist/` land at the root of `$web`, so `$web/index.html`, `$web/assets/`, `$web/chapters/`, `$web/content/`, `$web/_framework/`, and `$web/pagefind/` are siblings. The script does not provision resources, modify the custom domain, or remove old blobs. Keep old fingerprinted assets during rollouts so already-open pages can finish loading them.

The uploader explicitly sets MIME types, including `application/wasm`, JavaScript, CSS, HTML, and JSON. It omits `.br`/`.gz` sidecars: Azure Blob static hosting does not automatically choose those variants, and uploading compressed bytes with the wrong `Content-Encoding` can break startup. Use the uncompressed files, or separately configure and verify CDN compression.

## Cache Guidance

The deployment script sets `public, max-age=300, must-revalidate` for HTML, content JSON, Pagefind, and stable asset names. Fingerprinted framework filenames receive `public, max-age=31536000, immutable`. Regenerate Pagefind whenever notebook content changes; do not mix an old search index with new chapter HTML. Keep CDN caching consistent with blob properties, and invalidate short-lived documents after a release if immediate propagation is needed.

See [the feature inventory](verification/feature-inventory.md) for the comparison coverage and outstanding browser verification. Browser results must be recorded from actual runs; source inspection and static tests alone do not establish visual parity.

The [local screenshot comparison gallery](verification/screenshots/index.html) contains the captured baseline/replacement pairs and flags captures that still need updating. [Browser results](verification/browser-results.json) and [print review](verification/print-review.md) distinguish observed behavior from the remaining verification work. These verification artifacts are not included in the published website.
