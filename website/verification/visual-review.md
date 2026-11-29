# Visual comparison

The initial review inspected all 48 native Waterfox PNGs: 24 baseline/replacement pairs across four representative views, three viewport sizes and both themes. Inspection used labeled side-by-side contact sheets derived from the original screenshots, with the desktop code pair also opened at full resolution. The originals were not changed during review.

## Initial observations

- The narrative, glossary and comparable home views show matching typography, line wrapping, spacing, colors, navigation placement and imagery. No layout regression was observed in those captured regions.
- Both desktop replacement files labeled `home` actually show chapter 1B at different scroll positions. Those two comparisons require replacement captures before desktop-home parity can be assessed.
- Desktop and tablet code views have matching geometry but different syntax colors: the replacement initially colored the whole raw prompt string orange and method/member names teal; the baseline colored most prompt text and member names white. This is a minor visual regression, visible in both themes.
- The mobile code views stop within the introductory prose. They verify that prose and heading layout only; the code and saved output table are below the viewport.

## Correction and verification

The syntax-color difference was traced to the new C# lexer. Its ordered rules now preserve the former Pygments CSharpLexer behavior, including historical raw-string handling. An isolated .NET comparison checked every saved code cell against the pre-migration HTML: all 59 code cells have identical token text and CSS token runs. A regression fixture records the actual Step 4 source and original token runs in [raw-string-highlighting.json](../src/DecisionIntelligenceWithAI.Website.Tests/Fixtures/raw-string-highlighting.json), under `website/src/DecisionIntelligenceWithAI.Website.Tests/Fixtures/`.

A subsequent file-only comparison of the published `website/dist` HTML against the original snapshot also found exact token-run equality for all 59 code cells, with no cell-count differences. [lexer-parity.json](lexer-parity.json) records each cell's source hash, token-run count, and original/published token-run hashes. This confirms the published markup correction while screenshot recapture remains pending.

The initial browser captures precede that correction. Desktop-home recaptures and new code captures are required before recording the final screenshot result.

## Review limits

These screenshots cover the visible portions of home, chapter 1A, chapter 3A Step 4, and the glossary. They do not establish visual parity for every chapter, content below the captured viewport, open search/navigation overlays, printing, or interactive behavior. Those behaviors require their separate checks.
