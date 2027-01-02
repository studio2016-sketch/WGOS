export const sellerPrefixes = {
  jermaine: "JERMAINE",
  charminJermaine: "CHARMIN_JERMAINE",
} as const;

export type CommerceBrand = keyof typeof sellerPrefixes;
type Environment = Record<string, string | undefined>;

export function sellerCredentials(brand: CommerceBrand, env: Environment) {
  const prefix = "ENTERTAINMENT_" + sellerPrefixes[brand];
  const accountId = env[prefix + "_STRIPE_ACCOUNT_ID"];
  const key = env[prefix + "_TEST_KEY"];
  const other = brand === "jermaine" ? "CHARMIN_JERMAINE" : "JERMAINE";
  if (!accountId || !/^acct_[A-Za-z0-9]+$/.test(accountId) ||
      !key || !/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key) ||
      accountId === env["ENTERTAINMENT_" + other + "_STRIPE_ACCOUNT_ID"] ||
      key === env["ENTERTAINMENT_" + other + "_TEST_KEY"]) return null;
  return {accountId, key};
}

// A direct account lookup uses the seller's own credential, without a Connect override.
// Cache only a successful identity check for the exact credential and account pair.
export function sellerVerifier() {
  const verified = new Map<CommerceBrand, {key: string; accountId: string; until: number}>();
  return async function verify(brand: CommerceBrand, credentials: {key: string; accountId: string},
                               retrieveOwnAccount: () => Promise<{id: string}>) {
    const cached = verified.get(brand);
    if (cached && cached.key === credentials.key && cached.accountId === credentials.accountId &&
        cached.until > Date.now()) return;
    const account = await retrieveOwnAccount();
    if (account.id !== credentials.accountId) throw new Error("Stripe account does not match this seller");
    verified.set(brand, {...credentials, until: Date.now() + 60_000});
  };
}
