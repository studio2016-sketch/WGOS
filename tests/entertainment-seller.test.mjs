import test from "node:test";
import assert from "node:assert/strict";
import {checkoutBranding, sellerCredentials, sellerVerifier} from "../lib/entertainment-seller.ts";

const env = {
  ENTERTAINMENT_JERMAINE_STRIPE_ACCOUNT_ID: "acct_Solo",
  ENTERTAINMENT_CHARMIN_JERMAINE_STRIPE_ACCOUNT_ID: "acct_Duo",
  ENTERTAINMENT_JERMAINE_TEST_KEY: "rk_test_Solo",
  ENTERTAINMENT_CHARMIN_JERMAINE_TEST_KEY: "rk_test_Duo",
};

test("each seller requires its own account and sandbox credential", () => {
  assert.equal(sellerCredentials("jermaine", env).accountId, "acct_Solo");
  assert.equal(sellerCredentials("charminJermaine", env).accountId, "acct_Duo");
  for (const override of [
    {ENTERTAINMENT_CHARMIN_JERMAINE_STRIPE_ACCOUNT_ID: "acct_Solo"},
    {ENTERTAINMENT_CHARMIN_JERMAINE_TEST_KEY: "rk_test_Solo"},
    {ENTERTAINMENT_JERMAINE_TEST_KEY: "rk_live_Example"},
    {ENTERTAINMENT_JERMAINE_STRIPE_ACCOUNT_ID: undefined},
  ]) assert.equal(sellerCredentials("jermaine", {...env, ...override}), null);
});

test("a swapped, inaccessible or rotated key cannot reuse a seller verification", async () => {
  const verify = sellerVerifier();
  const solo = sellerCredentials("jermaine", env);
  const duo = sellerCredentials("charminJermaine", env);
  let calls = 0;
  const provider = async () => { calls++; return {id: "acct_Solo"}; };
  await verify("jermaine", solo, provider);
  await verify("jermaine", solo, provider);
  assert.equal(calls, 1);
  await assert.rejects(verify("charminJermaine", duo, provider), /does not match/);
  await assert.rejects(verify("jermaine", {...solo, key: "rk_test_Rotated"},
    async () => {throw new Error("Access denied");}), /Access denied/);
  await verify("charminJermaine", duo, async () => ({id: "acct_Duo"}));
});

test("guest checkout uses the verified seller's name and artwork", () => {
  const solo = checkoutBranding("jermaine");
  const duo = checkoutBranding("charminJermaine");
  assert.equal(solo.display_name, "Jermaine Williams");
  assert.equal(duo.display_name, "Charmin & Jermaine");
  assert.match(solo.logo.url, /jermaine-williams-emblem[.]jpg$/);
  assert.equal(new URL(duo.logo.url).hostname, "charminjermaine.com");
  assert.notEqual(solo.logo.url, duo.logo.url);
});
