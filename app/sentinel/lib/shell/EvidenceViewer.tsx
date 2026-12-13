"use client";

// Sentinel - the evidence view: the page of the filing a finding points to, drawn from a PDF the analyst opens from their own computer, with the figures the
// finding quotes highlighted. The file is read in this browser tab and never uploaded or stored; Sentinel keeps no copy of any annual report.

import { useEffect, useRef, useState } from "react";
import { figuresIn, matchItems } from "../evidenceMatch";
import { SANS, T } from "../theme";

type Props = { file: File | null; page: number; title: string; detail: string };

export default function EvidenceViewer({ file, page, title, detail }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<{ status: "idle" | "loading" | "ready" | "error"; message?: string; marked?: number; pages?: number }>({ status: "idle" });

  useEffect(() => {
    if (!file) { setState({ status: "idle" }); return; }
    let cancelled = false;
    setState({ status: "loading" });
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        // The worker is a copy of the package's own file kept in /public (a test checks it is the same bytes), because the bundler cannot reference an ES-module file inside a package.
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        if (page < 1 || page > doc.numPages) { if (!cancelled) setState({ status: "error", message: `This file has ${doc.numPages} pages, so page ${page} is not in it. Is it the right filing?`, pages: doc.numPages }); return; }
        const p = await doc.getPage(page);
        const viewport = p.getViewport({ scale: 1.5 });
        const el = canvas.current;
        if (!el || cancelled) return;
        el.width = viewport.width; el.height = viewport.height;
        const ctx = el.getContext("2d")!;
        await p.render({ canvas: el, canvasContext: ctx, viewport }).promise;
        const text = await p.getTextContent();
        const items = text.items.filter((i): i is typeof i & { str: string; transform: number[]; width: number; height: number } => "str" in i);
        const hits = matchItems(items, figuresIn(`${title} ${detail}`));
        ctx.globalCompositeOperation = "multiply";
        ctx.fillStyle = "rgba(255, 214, 0, 0.55)";
        for (const i of hits) {
          const it = items[i];
          const [a, b, , , e, f] = pdfjs.Util.transform(viewport.transform, it.transform);
          const h = Math.hypot(a, b);
          ctx.fillRect(e, f - h, it.width * viewport.scale, h * 1.15);
        }
        if (!cancelled) setState({ status: "ready", marked: hits.length, pages: doc.numPages });
      } catch (e) {
        if (!cancelled) setState({ status: "error", message: e instanceof Error ? `This file could not be drawn: ${e.message}` : "This file could not be drawn." });
      }
    })();
    return () => { cancelled = true; };
  }, [file, page, title, detail]);

  return (
    <div data-testid="evidence-viewer" style={{ marginTop: "0.5rem", fontFamily: SANS }}>
      {state.status === "loading" && <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: 0 }}>Drawing page {page}…</p>}
      {state.status === "error" && <p role="alert" data-testid="evidence-error" style={{ fontSize: "0.78rem", color: T.oxblood, margin: 0 }}>{state.message}</p>}
      {state.status === "ready" && (
        <p data-testid="evidence-note" style={{ fontSize: "0.76rem", color: T.inkSoft, margin: "0 0 0.3rem 0" }}>
          PDF page {page} of {state.pages}. {state.marked ? `${state.marked} place${state.marked === 1 ? "" : "s"} on the page hold${state.marked === 1 ? "s" : ""} a figure the finding quotes (highlighted).` : "None of the figures the finding quotes was found as text on this page, so nothing is highlighted: check that this is the right filing, or read the page yourself."}
        </p>
      )}
      <canvas ref={canvas} data-testid="evidence-canvas" style={{ maxWidth: "100%", height: "auto", border: `1px solid ${T.rule}`, display: state.status === "ready" ? "block" : "none" }} aria-label={`PDF page ${page} of the filing`} />
    </div>
  );
}
