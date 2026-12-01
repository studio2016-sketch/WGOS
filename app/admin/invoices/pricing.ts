export function quoteCents(net: number, basisPoints: number, fixed: number) {
  if (![net, basisPoints, fixed].every(Number.isSafeInteger) || net <= 0 ||
      net > 99999999 || basisPoints < 0 || basisPoints >= 10000 || fixed < 0 || fixed > 99999999)
    throw new Error("Invalid invoice amounts.");
  const total = Math.ceil((net + fixed) * 10000 / (10000 - basisPoints));
  if (total > 99999999) throw new Error("Invoice exceeds the supported amount.");
  return total;
}
