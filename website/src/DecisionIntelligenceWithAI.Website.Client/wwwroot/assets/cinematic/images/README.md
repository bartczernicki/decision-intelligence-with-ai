# Cinematic illustration derivatives

These JPEGs reuse the original book illustrations under `Images/DecisionIntelligenceFramework/`. The authored PNGs remain unchanged. Derivatives are resized to 768 pixels wide and encoded with macOS `sips` JPEG quality 82. No cropping, color inversion, or other image edits are applied.

| Derivative | Original filename | Dimensions | Bytes |
| --- | --- | --- | ---: |
| `framing.jpg` | `DecisionFraming-BoatvsLand.png` | 768×512 | 144,340 |
| `gathering.jpg` | `GatheringIntelligence-ReducingUncertainty.png` | 768×512 | 111,884 |
| `execution.jpg` | `DecisionExecution-ThreeFormsOfExecution.png` | 768×512 | 174,577 |
| `communication.jpg` | `DecisionCommunication-MintoPyramid.png` | 768×768 | 199,634 |
| `assurance.jpg` | `DecisionAssurance-SailBoatAdjusting.png` | 768×512 | 158,652 |

Total JPEG payload: **789,087 bytes** (about 770.6 KiB).

Regenerate a derivative from the repository root using its source and destination names from the table:

```bash
/usr/bin/sips --resampleWidth 768 -s format jpeg -s formatOptions 82 \
  Images/DecisionIntelligenceFramework/DecisionFraming-BoatvsLand.png \
  --out website/src/DecisionIntelligenceWithAI.Website.Client/wwwroot/assets/cinematic/images/framing.jpg
```

Keep the full illustration visible when rendering; its aspect ratio differs for the square communication image. The source artwork includes its original lettering and book attribution.
