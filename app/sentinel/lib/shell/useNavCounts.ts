"use client";

// Sentinel shell - the small counts beside side-nav items, so the nav says where work is waiting without opening each page. Only counts that are a
// plain read of stored rows go here: a count that needs the flag engine run over every statement would slow every page down.
//
//   investigations: drafts for this project that are waiting for a reviewer's decision (status "pending")

import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";

export type NavCounts = { investigations: number | null };

export function useNavCounts(projectId: string | null, pathname: string): NavCounts {
  const [counts, setCounts] = useState<NavCounts>({ investigations: null });
  useEffect(() => {
    let live = true;
    if (!projectId) {
      setCounts({ investigations: null });
      return;
    }
    // Read again on every page change, so a draft approved on the queue drops from the count when you move on.
    supabase
      .from("sentinel_investigations")
      .select("id")
      .eq("workspace_id", projectId)
      .eq("status", "pending")
      .then(({ data, error }) => {
        if (live) setCounts({ investigations: error ? null : (data ?? []).length });
      });
    return () => {
      live = false;
    };
  }, [projectId, pathname]);
  return counts;
}

/** The words a screen reader hears after the item's name, and the hover text. Null when there is nothing to show. */
export function countLabel(n: number | null | undefined): string | null {
  if (n == null || n <= 0) return null;
  return n === 1 ? "1 draft waiting for your review" : `${n} drafts waiting for your review`;
}
