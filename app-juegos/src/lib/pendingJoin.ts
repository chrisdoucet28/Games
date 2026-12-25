// A teacher can share "https://…/?joinClass=CODE". A student opening it is usually logged out (or
// about to sign up), so the code is parked in sessionStorage the moment the site loads — the address
// is cleaned up — and picked up later by the student home's "Join a class" form, however many login
// or sign-up screens come in between. Best-effort only: private browsing just loses the prefill.
// A second copy goes in localStorage for a few days, because the link in the sign-up confirmation email
// opens a NEW tab, where sessionStorage is empty and the student would have to find the code again.
const KEY = "classcade-pending-join-code";
const TTL_MS = 3 * 24 * 60 * 60 * 1000;

// Reads ?joinClass= once, stores it, and strips it from the address bar. Safe to call repeatedly.
export function capturePendingJoinCode(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("joinClass");
    if (raw) {
      const code = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
      if (code) {
        sessionStorage.setItem(KEY, code);
        localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
      }
      params.delete("joinClass");
      const rest = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
    }
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function peekPendingJoinCode(): string | null {
  try {
    const here = sessionStorage.getItem(KEY);
    if (here) return here;
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as { code?: string; at?: number } | null;
    return saved?.code && Date.now() - (saved.at ?? 0) < TTL_MS ? saved.code : null;
  } catch {
    return null;
  }
}

export function clearPendingJoinCode(): void {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}
