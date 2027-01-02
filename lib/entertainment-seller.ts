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
                               retrieveOwnAccount: () => Promise<unknown>) {
    const cached = verified.get(brand);
    if (cached && cached.key === credentials.key && cached.accountId === credentials.accountId &&
        cached.until > Date.now()) return;
    const account = await retrieveOwnAccount();
    if (!account || typeof account !== "object" || !("id" in account) ||
        account.id !== credentials.accountId) throw new Error("Stripe account does not match this seller");
    verified.set(brand, {...credentials, until: Date.now() + 60_000});
  };
}

// The pilot uses the official artist artwork independently of account-wide receipt settings.
export function checkoutBranding(brand: CommerceBrand) {
  const solo = brand === "jermaine";
  return {
    display_name: solo ? "Jermaine Williams" : "Charmin & Jermaine",
    background_color: solo ? "#111111" : "#101010",
    button_color: "#c9a35c",
    logo: {
      type: "url" as const,
      url: solo
        ? "https://raw.githubusercontent.com/studio2016-sketch/WGOS/685558cf017a3e4b079b5d95ec4ad1b6e245920c/public/checkout/jermaine-williams-emblem.jpg"
        : "https://charminjermaine.com/assets/charmin-jermaine-logo-white.png",
    },
  };
}
