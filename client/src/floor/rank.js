// The arithmetic behind the bidding floor. No DOM, so it can be tested with `node --test`.

/** Price difference against the buyer's target budget, or null when none was set. */
export function vsTarget(price, target) {
    if (!target || price == null) return null;
    const pct = ((price - target) / target) * 100;
    if (Math.abs(pct) < 0.05) return { pct: 0, over: false, text: 'On budget' };
    return { pct, over: pct > 0, text: `${Math.abs(pct).toFixed(1)}% ${pct < 0 ? 'under' : 'over'}` };
}

const STATUS_ORDER = { ACCEPTED: 0, PENDING: 1, REJECTED: 2 };

/**
 * Orders quotations the way the floor shows them.
 * priceWeight 100 = only price counts, 0 = only delivery time counts.
 * Price and days are each divided by the best offer, so "twice as expensive"
 * and "twice as slow" weigh the same. The winner comes first, rejected bids last.
 */
export function rankQuotes(quotes, priceWeight = 100) {
    if (!quotes.length) return [];
    const w = Math.min(100, Math.max(0, priceWeight)) / 100;
    const minPrice = Math.min(...quotes.map((q) => q.price));
    const minDays = Math.min(...quotes.map((q) => q.deliveryDays));
    const score = (q) => w * (q.price / minPrice) + (1 - w) * (q.deliveryDays / minDays);
    return [...quotes].sort(
        (a, b) =>
            (STATUS_ORDER[a.status] ?? 1) - (STATUS_ORDER[b.status] ?? 1) ||
            score(a) - score(b) ||
            a.price - b.price ||
            a.deliveryDays - b.deliveryDays ||
            a.id - b.id,
    );
}

/** A round amount (1, 2, 2.5 or 5 x 10^n) so that `max` is about `slabs` slabs high. */
export function slabValue(max, slabs = 10) {
    if (!(max > 0)) return 1;
    const raw = max / slabs;
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= raw * 0.999);
    return step * power;
}

/** The biggest figure the floor has to fit: the dearest bid or the budget. */
export function floorCeiling(quotes, target) {
    const prices = quotes.map((q) => q.price).filter((p) => p > 0);
    return Math.max(target || 0, ...prices, 0) || 1;
}
