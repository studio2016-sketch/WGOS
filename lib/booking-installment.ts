export function bookingInstallment(total: number, deposit: number, paid: number, balance: boolean) {
  const values = [total, deposit, paid].map(value => Math.round(value * 100));
  const [price, retainer, received] = values;
  if (values.some(value => !Number.isSafeInteger(value) || value < 0) || retainer > price)
    throw new Error("The accepted booking amounts need review.");
  if (received >= price) throw new Error("The booking is already paid.");
  if (balance && (!retainer || received < retainer)) throw new Error("Confirm the deposit before requesting a balance.");
  if (!balance && retainer > 0 && received >= retainer) throw new Error("Deposit already paid. Choose the balance action.");
  const target = balance || !retainer ? price : retainer;
  return { cents: target - received, kind: balance ? "BALANCE" : retainer ? "DEPOSIT" : "FULL_PAYMENT" };
}

// Applies to the single-song electric bass offer on the artist site's /bass route.
export const remoteBassOffer = "remote-bass-full-prepay-72h";
export const januaryBassOffer = "remote-bass-jan-2027";

export function bassOfferForInquiry(code: unknown, createdAt: string | Date | null) {
  const time = createdAt ? new Date(createdAt).getTime() : NaN;
  return code === januaryBassOffer &&
    time >= Date.parse("2027-01-01T00:00:00-06:00") && time < Date.parse("2027-02-01T00:00:00-06:00")
    ? januaryBassOffer : remoteBassOffer;
}

export function remoteBassPriceUsd(snapshotCode: unknown) {
  return snapshotCode === januaryBassOffer ? 200 : 250;
}

export function assertRemoteBassQuote(total: number, monthly: number, deposit: number, currency: string, code: unknown) {
  const price = remoteBassPriceUsd(code);
  if (currency.toUpperCase() !== "USD" || total !== price || monthly !== 0 ||
      (deposit !== 0 && deposit !== price)) {
    throw new Error(`This remote bass session requires a one-time $${price} USD payment in full. Correct the quote before acceptance or collection.`);
  }
}
