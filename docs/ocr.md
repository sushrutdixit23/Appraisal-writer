# Reading scanned pages (OCR)

A scanned filing has pictures of pages and no text. Sentinel reads the pages you name (up to 25), turns them into text, and passes the text through the
same rules reader as any text PDF. Every figure that comes out of OCR is marked low confidence, because a misread digit can still pass every footing check.

## Engines

| Engine | When | Where the page images go |
| --- | --- | --- |
| **Tesseract** (built in, runs in this server) | Always available; the default | Nowhere. Nothing leaves the server |
| **A remote OCR service** (`SENTINEL_OCR_URL`) | Only if the operator sets it | To that address. Point it only at a service you may send filings to |

The remote engine speaks the OpenAI-compatible chat-completions protocol with image input, which is what a vision-language OCR model served by SGLang or
vLLM exposes. Set `SENTINEL_OCR_URL` (and optionally `SENTINEL_OCR_MODEL`, `SENTINEL_OCR_KEY`, `SENTINEL_OCR_TIMEOUT_MS`) as environment variables on the
server; never put a key in the repository. If the service fails, the built-in engine reads the pages and the result says so.

**Not verified:** this path has been tested against a fake server only. It has not been run against a real OCR model such as Baidu's Unlimited-OCR 2,
which (per its README) needs an NVIDIA GPU and has no CPU path, so it cannot run inside the Vercel functions. Score any engine with the bake-off below on
your own pages before trusting it.

## Automatic mode (the built-in engine)

Tesseract is read with the preprocessing that suits the page. A page is read first with the variant that is right on clean print (it enlarges narrow pages
to about 1800 pixels across). If Tesseract's own confidence for the page is under 90, the page is read again with harder variants (a stricter cut-off,
Otsu's threshold, a speckle filter) and the most confident reading is kept. A page read at under 70 confidence is named in the result's notes.

## Measured, and what that does not mean

`npm run ocr:bench` prints a statement page with known figures (Indian grouping, a note column, two year columns), degrades it, runs each variant, and
scores every figure as exact, **misread** (the dangerous kind) or missing. 6 degradations, 3 pages each, 720 figures:

| Page | Before (fixed cut-off) | Automatic mode |
| --- | --- | --- |
| Clean print, 22px | 100% | 100% |
| Small print, 15px | 90.8% (5 misread, 6 missing) | 99.2% (1 misread) |
| Serif print | 100% | 100% |
| Light-grey current-year column | 100% | 100% |
| Heavy speckle noise and 0.6 degrees of skew | 5.8% | 87.5% (9 misread) |
| Blurry scan | 74.2% (25 misread) | 88.3% (14 misread) |
| **All six together** | **78.5% exact, 77 misread, 78 missing** | **95.8% exact, 24 misread, 6 missing** |

These are pages made here with one font family at a time. They are a floor on how an engine does on a real scan, not a promise: real annual reports have
stamps, show-through, ruled lines and typefaces this does not imitate. The 24 remaining misreads are all in the two hardest degradations. Run the same score
on real scanned pages, with their figures typed in, before saying anything about accuracy on them. Until then: check every OCR figure against the page.

To score a stronger engine on the same pages, see `docs/ocr-remote-test.md` (`npm run ocr:bench -- --variants baseline,auto,remote`).
