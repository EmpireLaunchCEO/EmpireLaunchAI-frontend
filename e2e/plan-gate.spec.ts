/**
 * UNIT TEST for the plan gate's 402 path — no browser, no server.
 *
 * Runs under the Playwright runner because that is the only test runner this
 * repo has (`npx playwright test e2e/plan-gate.spec.ts`); every case calls the
 * same module the Studio page calls, so the rules are proven where they live.
 */
import { test, expect } from '@playwright/test';
import {
  PLAN_INACTIVE_LINE,
  planBlockFromAccessPlan,
  planBlockFromPaymentRequired,
  readPlanBlock,
} from '../src/lib/planGate';

const LINK = 'https://buy.stripe.com/cNifZhaIo3vIfzxatFefC04';

const paymentRequired = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 402,
    headers: { 'Content-Type': 'application/json' },
  });

test.describe('plan gate — the 402 path', () => {
  test('a 402 from a studio call becomes the one line and the payment button', async () => {
    const res = paymentRequired({ error: PLAN_INACTIVE_LINE, paymentLink: LINK });
    const block = await readPlanBlock(res);
    expect(block).toEqual({ message: PLAN_INACTIVE_LINE, paymentLink: LINK });
  });

  test('a 402 with no usable payment link shows nothing (no dead sentence)', async () => {
    expect(await readPlanBlock(paymentRequired({ error: PLAN_INACTIVE_LINE, paymentLink: null }))).toBeNull();
    expect(await readPlanBlock(paymentRequired({ error: PLAN_INACTIVE_LINE, paymentLink: 'not-a-url' }))).toBeNull();
    expect(await readPlanBlock(paymentRequired({ error: PLAN_INACTIVE_LINE }))).toBeNull();
  });

  test('a 402 for an unverified account shows nothing', async () => {
    const res = paymentRequired({ error: PLAN_INACTIVE_LINE, paymentLink: LINK, status: 'unverified' });
    expect(await readPlanBlock(res)).toBeNull();
  });

  test('a response that is not a 402 is left to the caller', async () => {
    expect(await readPlanBlock(new Response('{}', { status: 200 }))).toBeNull();
    expect(await readPlanBlock(new Response('{}', { status: 500 }))).toBeNull();
    expect(await readPlanBlock(null)).toBeNull();
  });

  test('a 402 whose body is not JSON shows nothing instead of throwing', async () => {
    const res = new Response('<html>bad gateway</html>', { status: 402 });
    expect(await readPlanBlock(res)).toBeNull();
  });

  test('the line is the server\u2019s own, never a second copy written in the UI', () => {
    expect(planBlockFromPaymentRequired({ error: 'Server says this.', paymentLink: LINK })?.message)
      .toBe('Server says this.');
    // Only a refusal that arrived without words falls back to the known line.
    expect(planBlockFromPaymentRequired({ paymentLink: LINK })?.message).toBe(PLAN_INACTIVE_LINE);
  });
});

test.describe('plan gate — the entry answer', () => {
  test('an answered "no" with a link shows the line', () => {
    expect(
      planBlockFromAccessPlan({
        allowed: false,
        status: 'inactive',
        reason: 'no_subscription',
        message: PLAN_INACTIVE_LINE,
        paymentLink: LINK,
      }),
    ).toEqual({ message: PLAN_INACTIVE_LINE, paymentLink: LINK });
  });

  test('an active or exempt account opens Studio', () => {
    expect(planBlockFromAccessPlan({ allowed: true, status: 'active', message: null, paymentLink: LINK })).toBeNull();
    expect(planBlockFromAccessPlan({ allowed: true, status: 'exempt', reason: 'test_client', message: null, paymentLink: LINK })).toBeNull();
  });

  test('unverified never shows the line', () => {
    expect(
      planBlockFromAccessPlan({ allowed: false, status: 'unverified', message: PLAN_INACTIVE_LINE, paymentLink: LINK }),
    ).toBeNull();
  });

  test('a null payment link never shows the line', () => {
    expect(
      planBlockFromAccessPlan({ allowed: false, status: 'inactive', message: PLAN_INACTIVE_LINE, paymentLink: null }),
    ).toBeNull();
  });

  test('a missing answer never refuses', () => {
    expect(planBlockFromAccessPlan(null)).toBeNull();
    expect(planBlockFromAccessPlan({})).toBeNull();
    expect(planBlockFromAccessPlan({ status: 'inactive', paymentLink: LINK })).toBeNull();
  });
});
