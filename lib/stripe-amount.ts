const zeroDecimal = new Set("BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF VND VUV XAF XOF XPF".split(" "));
const threeDecimal = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

export function stripeScale(currency: string) {
  if (zeroDecimal.has(currency)) return 1;
  return threeDecimal.has(currency) ? 1000 : 100;
}

export function bookingMinorAmount(amount: number, currency: string) {
  const scale = stripeScale(currency);
  const minor = Math.round(amount * scale);
  if (!/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(minor) || minor <= 0 || minor / scale !== amount ||
      (scale === 1000 && minor % 10 !== 0) || (["ISK", "UGX"].includes(currency) && !Number.isInteger(amount))) {
    throw new Error("Check the signed booking amount and currency before issuing a payment.");
  }
  return minor;
}
