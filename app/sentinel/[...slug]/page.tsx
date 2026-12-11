// Sentinel - any address under /sentinel that matches no page. Next only uses app/sentinel/not-found.tsx when a page calls notFound(), and an
// unmatched address never reaches a page, so without this it fell through to the site's blank 404. Real pages always win over this catch-all.

import { notFound } from "next/navigation";

export default function UnknownSentinelAddress() {
  notFound();
}
