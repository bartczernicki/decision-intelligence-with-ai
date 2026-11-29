# Folded and expanded print review

The two original PDFs were saved through Waterfox's actual print UI from the local chapter 1B page, once with the parent section folded and once expanded. They were read without modification using macOS PDFKit. The QA helper in `print-render/inspect-pdfs.swift` extracts every page and renders PNGs at 100 DPI; no browser access or package installation is needed for this offline step.

Both documents have **18 pages**, **35,850 extracted characters**, and the same normalized text SHA-256, `d24b1f8d766d26040e071a81d0f289ad911d23e8e809ad08574f77933e612460`. All 18 corresponding rendered PNG pairs are byte-identical. Every unique page image was visually inspected. `print-results.json` ties the conclusions to the original PDF hashes, page render hashes, and content markers.

The folded printout includes the actuarial Taxonomy heading and introduction on page 12, the complete nine-row table on page 13, and its explanatory text on pages 13–15. Both printouts include the final AI framing techniques and the Framing Teams with AI Members section through the final paragraph on page 18. Navigation, fold/count controls, and Copy link buttons are hidden. Browser-generated print headers and footers remain.

The captured folding state does not remove printable chapter content. The prints are readable, but their pagination has visible artifacts:

- Illustrations cross page boundaries, including the expanding-options figure on pages 2–3, the upside-down plaque on pages 4–5, the Kahneman success/failure figure on pages 7–8, and the cognitive-bias figure on pages 15–16. An additional image-tail strip is visible at the start of page 2.
- Page 12 has substantial whitespace because the Taxonomy table is kept together on page 13. The table itself is legible, with no overlapping columns.

These artifacts occur identically in both print states. No original live-site print PDF was available for comparison, so the evidence does not establish whether they are migration regressions. Content preservation for these chapter 1B captures is verified; flawless print layout and all-chapter printing are not claimed.
