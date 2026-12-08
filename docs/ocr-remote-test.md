# Testing a stronger OCR engine against Tesseract

Goal: find out whether a vision-language OCR model beats Sentinel's automatic Tesseract mode on the same pages, before anything is adopted. Nothing here adds a dependency to the repository: the model runs on its own server and Sentinel talks to it over the OpenAI-compatible chat protocol (`app/sentinel/lib/ocrRemote.ts`).

The test pages are synthetic (made by the bench), so no real filing leaves your machine.

## Result to beat (Tesseract automatic mode, 480 figures, from `npm run ocr:bench`)

| Page type | Exact |
| --- | --- |
| Clean, small print, serif, light-grey column | 98.8% to 100% |
| Heavy noise and skew | 81.3% |
| Blurry scan | 78.8% |
| All six together | 92.9% (24 misread, 10 missing) |

A misread digit is worse than a missing one, so compare the **misread** column first. An engine that is exact more often but misreads more is not an improvement for this product.

## Candidates (licences read from each project's LICENSE file)

| Model | Licence | Needs |
| --- | --- | --- |
| PaddleOCR-VL (0.9B) | Apache-2.0 | Small; a modest GPU, or a rented one |
| olmOCR-2-7B (FP8) | Apache-2.0 | A recent NVIDIA GPU with at least 12 GB VRAM and 30 GB disk |

## Steps

1. **Serve the model with an OpenAI-compatible endpoint.** Follow the model's own README for the serving command (vLLM or SGLang are what both projects document). I have not run either from this environment, and I have not read the PaddleOCR-VL model card (the host was unreachable here), so I am not giving you a command I have not seen work. Vision-language servers on Windows usually need WSL2 or a Linux machine with a GPU. A rented GPU box is fine for this test, because only synthetic pages are sent.
2. **Check the server answers** at `http://<host>:<port>/v1/chat/completions` with an image. Note the model name it reports.
3. **Run the bench on identical pages** (PowerShell, in the repository folder):

```powershell
$env:SENTINEL_OCR_URL = "http://localhost:8000/v1/chat/completions"
$env:SENTINEL_OCR_MODEL = "the-model-name-the-server-reports"
npm run ocr:bench -- --variants baseline,auto,remote
```

   Add `$env:SENTINEL_OCR_KEY = "..."` only if the server asks for a key, and set it in your own shell, never in a file that is committed.
4. **Read the table.** `remote` is scored on exactly the same pages as `auto`, per page type and overall.

## What decides it

- Adopt only if `remote` has **fewer misreads** than `auto` overall and is no worse on the clean pages.
- If it wins only on the noisy and blurry pages, use it as a fallback for those, not as the default.
- If the prompt in `ocrRemote.ts` suits Tesseract-style plain text but not the model (some OCR models expect their own short prompts), a poor score may be the prompt, not the model. Try one change at a time and say which.
- Synthetic pages are a floor. Before claiming anything, score a few real scanned statements with their figures typed in.
- Every figure from the remote engine is still marked low confidence in the app, whatever the score.
