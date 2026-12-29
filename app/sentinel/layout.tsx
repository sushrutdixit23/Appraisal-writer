import type { Metadata } from "next";
import type { ReactNode } from "react";
import ShellLayout from "./ShellLayout";

// Sentinel's own name in the browser tab and in link previews, so no Sentinel page carries Zyntask's title.
// The shell itself is a client component (ShellLayout.tsx); this server layout exists only to set the metadata.
export const metadata: Metadata = {
  title: { default: "Sentinel", template: "%s - Sentinel" },
  description: "Sentinel reads an annual report the way a credit analyst does and shows every figure with the page it came from.",
  openGraph: {
    title: "Sentinel",
    description: "Every figure and finding with the page it came from.",
    siteName: "Sentinel",
    type: "website",
    images: [],
  },
  twitter: {
    card: "summary",
    title: "Sentinel",
    description: "Every figure and finding with the page it came from.",
    images: [],
  },
};

export default function SentinelLayout({ children }: { children: ReactNode }) {
  return <ShellLayout>{children}</ShellLayout>;
}
