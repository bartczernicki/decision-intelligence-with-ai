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
```

The search check runs the published Pagefind WebAssembly search engine against the local index files, including all chapter titles, a section result, and a no-results query. It does not exercise the browser modal. Static tests also recheck the exported chapter text hashes and original content IDs against the captured baseline.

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
