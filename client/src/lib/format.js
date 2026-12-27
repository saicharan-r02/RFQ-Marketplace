const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('en-US');
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const money = (n) => (n == null || n === '' ? '-' : usd.format(Number(n)));
export const moneyWhole = (n) => (n == null || n === '' ? '-' : usdWhole.format(Number(n)));
export const count = (n) => number.format(Number(n || 0));
export const shortDate = (d) => (d ? dateFmt.format(new Date(d)) : '-');

/** "3 days left", "Closes today" or "Closed 2 days ago". */
export function deadlineLabel(deadline, now = Date.now()) {
    const days = Math.ceil((new Date(deadline).getTime() - now) / 86400000);
    if (days > 1) return `${days} days left`;
    if (days === 1) return '1 day left';
    if (days === 0) return 'Closes today';
    return `Passed ${Math.abs(days)} day${days === -1 ? '' : 's'} ago`;
}

export const STATUS_LABEL = { OPEN: 'Open', CLOSED: 'Closed', AWARDED: 'Awarded', PENDING: 'Pending', ACCEPTED: 'Accepted', REJECTED: 'Rejected' };
export const BADGE_CLASS = {
    OPEN: 'badge-open',
    CLOSED: 'badge-closed',
    AWARDED: 'badge-awarded',
    PENDING: 'badge-pending',
    ACCEPTED: 'badge-awarded',
    REJECTED: 'badge-rejected',
};

export const initials = (name = '') =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join('') || '?';

/** Counts items per week for the last `weeks` weeks (oldest first), for sparklines. */
export function weeklyCounts(items, dateKey = 'createdAt', weeks = 10, now = Date.now()) {
    const week = 7 * 86400000;
    const out = Array(weeks).fill(0);
    for (const item of items) {
        const age = Math.floor((now - new Date(item[dateKey]).getTime()) / week);
        if (age >= 0 && age < weeks) out[weeks - 1 - age] += 1;
    }
    return out;
}
