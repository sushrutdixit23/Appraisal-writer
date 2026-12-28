# Sentinel brand: Margin with Cyanotype

**Line:** Every warning, with its page. **Word:** Evidence. **Brand words:** Cited, Calm, Sharp.

The values live in `tokens.json`. `node scripts/brand-tokens.mjs` writes `site/tokens.css` and `app/sentinel/lib/brand.ts`; `npm run check:brand` fails CI if either is stale. Change a colour here, never in a page.

## Mark
A margin bracket in pencil red beside two ink lines: a passage a careful reader has marked. On dark surfaces the red is `markOnDark`.

## Colour
| Token | Light | Dark | Use |
|---|---|---|---|
| `paper` | #FFFFFF | #0E1116 | Page |
| `surface` | #F6F7F9 | #151A21 | Behind cards, the walk-through band |
| `ink` | #111418 | #E8EBEF | Text, the app's side menu |
| `inkSoft` | #5B6270 | #A3ABB8 | Secondary text |
| `rule` | #E3E6EA | #262D37 | Lines and borders |
| `mark` | #C8341C | #FF6A4D | The bracket, heading underline, High |
| `positive` | #13803F | #13803F | Buttons that move work forward (white text) |
| `negative` | #C8341C | #FF6A4D | Dismiss, Reject, delete |
| `link` | #2457A6 | #8FB3F0 | Links and information |
| `wash` | #EEF2F7 | #1A2230 | Latest-year column, hovers |

Status text on light washes uses the darker `T.green` #0F6B34 and `T.oxblood` #A3261A. Red and green look alike to people with red-green colour blindness, so a positive button is filled, a negative one is outlined, and every button and status keeps its word.

## The one gradient
Cyanotype, from the chemistry of the print: unexposed sensitizer #B9C46A (0%, the one small accent), light exposure #6E93C4 (1.5%), Prussian blue #1B3F8A (5% to 80%, about 75% of the surface), deep #0E2457 (100%). Blended in OKLCH, light to dark in the direction the exposure deepens.

**Rule:** it appears once per screen: the printed report page on the site's first screen, and in the app only on progress bars. Never behind text people work in, never on text, never on another gradient.

## Type
- **Display:** Newsreader 500/600/700, headings and the wordmark.
- **Body:** Inter 400 to 700, everything people read and type.
- **Figures:** JetBrains Mono 500/600, numbers, page references and table figures, with a slashed zero.
- **Scale:** 1.25 from 16px: 16, 20, 25, 31, 39, 49, 61.

## Space and shape
8px grid: 8, 16, 24, 32, 40, 48, 64, 80, 96. Radius 4 (sheets, slips) and 8 (controls).

## Motion
Ease `cubic-bezier(0.22, 1, 0.36, 1)`. Fast 160 ms, base 240 ms, draw 400 ms, develop 900 ms. Motion only shows what Sentinel did: the print develops once, the bracket draws, the underline runs. Nothing loops. With reduced motion everything is already in its final place.

## Checked
- Text contrast at the gradient's worst point: 8.8:1 (print text on Prussian blue). Pencil red on the print: 3.5:1 (a graphic, needs 3:1).
- Light: ink 18.5:1, inkSoft 5.7:1, link 7.0:1, mark 5.3:1, white on positive 5.0:1. Dark: inkSoft 8.2:1, link 8.2:1, mark 6.7:1.
- Measured in Chromium, first 3 seconds after load, while the motion plays (Dec 28, 2026). The app figures are from the development server, which is heavier than the built app.

| Screen | CPU time | JS heap | Average fps | Worst frame |
|---|---|---|---|---|
| Public page, desktop | 102 ms | 1.1 MB | 58.3 | 90 ms |
| Public page, phone, CPU 4x slower | 364 ms | 1.1 MB | 58.0 | 60 ms |
| App overview | 606 ms | 31.3 MB | 56.6 | 150 ms |
| App statements | 188 ms | 61.7 MB | 57.8 | 133 ms |
| App statements, CPU 4x slower | 1,918 ms | 48.7 MB | 40.7 | 633 ms |

- With reduced motion on, no animation is running on the public page or the app overview right after load.
