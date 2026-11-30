"use client";

/**
 * Whether the signed-in account may see the /rep entry.
 *
 * The server decides, not the client: GET /api/rep/me answers 200 for the owner or
 * an account whose role really is `sales_rep`, and 403 ("not a rep") for an ordinary
 * client. Anything other than a 200 — 401, 403, network error — hides the entry, so
 * ordinary clients never see it.
 */

import { useEffect, useState } from "react";
import { API_URL } from "@/lib/config";
import { authFetch, isSignedIn } from "@/lib/authToken";

let pending: Promise<boolean> | null = null;

const askServer = async (): Promise<boolean> => {
  if (!isSignedIn()) return false;
  try {
    const res = await authFetch(`${API_URL}/api/rep/me`);
    return res.ok;
  } catch {
    return false;
  }
};

export const useRepAccess = (): boolean => {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let live = true;
    // One request per page load, shared by the sidebar and the mobile nav.
    if (!pending) pending = askServer();
    pending.then((ok) => {
      if (live) setAllowed(ok);
    });
    return () => {
      live = false;
    };
  }, []);

  return allowed;
};
