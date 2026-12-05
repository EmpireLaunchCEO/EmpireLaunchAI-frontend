/**
 * THE PLAN GATE, IN THE BROWSER (owner, Dec 5: no payment, no Studio).
 *
 * Two places tell the Studio that this account's plan is not active:
 *   1. `GET /api/access/plan` — asked once on entry, so the client sees the one
 *      plain line BEFORE filling in a brief that would be refused.
 *   2. Any `/api/studio` call — answers 402 with the same line and the same link.
 *
 * Both are read here, in one place, so the page cannot show two different
 * sentences for the same answer, and so the rules live where a test can reach
 * them without a browser:
 *
 *   - only an ANSWERED "no" (`allowed === false`) may show the line;
 *   - never when `status` is `unverified` — a Stripe outage is not a client's
 *     problem, and the backend lets those requests through anyway;
 *   - never without a real payment link to send them to. A sentence with no
 *     button is a dead end, which is worse than staying quiet;
 *   - the words are the server's (`message` / `error`), never a second copy
 *     written here that could drift from what the backend says.
 */

/** The one line, used only when the server sent the refusal without its words. */
export const PLAN_INACTIVE_LINE = "Your plan isn't active yet.";

export interface PlanBlock {
  /** The one plain line the client reads. */
  message: string;
  /** Where the button goes. Always an http(s) URL. */
  paymentLink: string;
}

type Json = Record<string, unknown> | null | undefined;

/** A link we can actually send a browser to, or null. */
function usableLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

/** The server's own sentence, or the one line it uses when it sent none. */
function usableLine(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return PLAN_INACTIVE_LINE;
}

function isUnverified(body: Json): boolean {
  return String(body?.status || '').trim().toLowerCase() === 'unverified';
}

/**
 * `GET /api/access/plan` → the line and link, or null when Studio should open.
 * `allowed` must be literally false: a missing answer never refuses.
 */
export function planBlockFromAccessPlan(body: Json): PlanBlock | null {
  if (!body || body.allowed !== false) return null;
  if (isUnverified(body)) return null;
  const paymentLink = usableLink(body.paymentLink);
  if (!paymentLink) return null;
  return { message: usableLine(body.message), paymentLink };
}

/**
 * A 402 body from any `/api/studio` call → the same line and link.
 * `{ error: "Your plan isn't active yet.", paymentLink }`
 */
export function planBlockFromPaymentRequired(body: Json): PlanBlock | null {
  if (!body) return null;
  if (isUnverified(body)) return null;
  const paymentLink = usableLink(body.paymentLink);
  if (!paymentLink) return null;
  return { message: usableLine(body.error ?? body.message), paymentLink };
}

/**
 * Read a `fetch` response: the block when it is a 402 carrying a usable link,
 * otherwise null (the caller keeps its own error handling). Never throws — a
 * body that is not JSON is simply not a plan refusal.
 */
export async function readPlanBlock(res: Response | null | undefined): Promise<PlanBlock | null> {
  if (!res || res.status !== 402) return null;
  try {
    return planBlockFromPaymentRequired((await res.json()) as Json);
  } catch {
    return null;
  }
}
