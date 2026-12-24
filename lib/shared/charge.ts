// Gateway charge paid by the payer. The gateway keeps a percentage of what is
// paid, so the payer is asked for a little more: after the gateway's cut, the
// society receives the full price.

/** One way of paying, with the percentage the gateway keeps for it. */
export type PayMethod = { id: string; label: string; rate: number };

export const PAY_METHOD_LIMITS = { count: 8, maxRate: 20 } as const;

/**
 * What to ask the payer for so that `base` is left after the gateway keeps
 * `rate` percent. Whole taka, rounded up: the society is never short.
 */
export function totalWithCharge(base: number, rate: number): number {
  if (!(rate > 0) || rate >= 100) return base;
  return Math.ceil(base / (1 - rate / 100) - 1e-9);
}
