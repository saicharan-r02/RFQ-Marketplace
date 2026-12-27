import { Link } from 'react-router-dom';
import { count, deadlineLabel, moneyWhole } from '../lib/format';

const W = 300;
const H = 96;

/**
 * The buyer's view of a lot: one tower per bid, cheapest first, with the
 * budget as a gold line.
 */
export function MiniFloor({ quotes = [], target }) {
    const sorted = [...quotes].sort((a, b) => a.price - b.price).slice(0, 10);
    const max = Math.max(target || 0, ...sorted.map((q) => q.price), 1);
    const lane = Math.min(44, (W - 24) / Math.max(sorted.length, 1));
    const bar = lane * 0.64;
    const start = (W - lane * sorted.length) / 2;
    const y = (v) => H - 8 - (v / max) * (H - 24);
    const winner = sorted.some((q) => q.status === 'ACCEPTED');
    const lowest = sorted.find((q) => q.status === 'PENDING');
    const label = sorted.length
        ? `${quotes.length} bid${quotes.length === 1 ? '' : 's'}, lowest ${moneyWhole(sorted[0].price)}${target ? `, budget ${moneyWhole(target)}` : ''}`
        : 'No bids yet';

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-24" role="img" aria-label={label}>
            <line x1="0" x2={W} y1={H - 8} y2={H - 8} stroke="#fff" strokeOpacity="0.35" />
            {sorted.map((q, i) => {
                const x = start + i * lane + (lane - bar) / 2;
                const top = y(q.price);
                const out = q.status === 'REJECTED';
                const fill = out ? 'rgba(255,255,255,0.16)' : q.status === 'ACCEPTED' ? '#45dfa0' : !winner && q === lowest ? '#ffd23f' : '#f4efe2';
                return <rect key={q.id} x={x} y={top} width={bar} height={H - 8 - top} fill={fill} />;
            })}
            {target ? <line x1="0" x2={W} y1={y(target)} y2={y(target)} stroke="#ffd23f" strokeWidth="1.5" strokeDasharray="7 5" /> : null}
            {sorted.length === 0 && <text x={W / 2} y={H / 2 + 8} textAnchor="middle" fill="#cfd4ff" fontSize="13" fontWeight="700">No bids yet</text>}
        </svg>
    );
}

/** The supplier's view: how many bids there are, never what they say. */
export function Crates({ total = 0, mine = false }) {
    const shown = Math.min(total, 8);
    const lane = 34;
    const start = (W - lane * shown) / 2;
    const label = total ? `${total} sealed bid${total === 1 ? '' : 's'}${mine ? ', one of them yours' : ''}` : 'No bids yet';
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-24" role="img" aria-label={label}>
            <line x1="0" x2={W} y1={H - 8} y2={H - 8} stroke="#fff" strokeOpacity="0.35" />
            {Array.from({ length: shown }, (_, i) => {
                const own = mine && i === 0;
                const x = start + i * lane + 4;
                return (
                    <g key={i}>
                        <rect x={x} y={H - 38} width="26" height="30" fill={own ? '#ffd23f' : 'rgba(255,255,255,0.16)'} />
                        <path d={`M${x} ${H - 38}l6 -5h26l-6 5zM${x + 26} ${H - 38}l6 -5v30l-6 5z`} fill={own ? '#d3a500' : 'rgba(255,255,255,0.09)'} />
                        <text x={x + 13} y={H - 17} textAnchor="middle" fill={own ? '#10154a' : '#fff'} fontSize={own ? 9 : 15} fontWeight="850">{own ? 'YOU' : '?'}</text>
                    </g>
                );
            })}
            {total > shown && <text x={W - 8} y="20" textAnchor="end" fill="#cfd4ff" fontSize="12" fontWeight="700">+{total - shown} more</text>}
            {total === 0 && <text x={W / 2} y={H / 2 + 8} textAnchor="middle" fill="#cfd4ff" fontSize="13" fontWeight="700">Be the first to bid</text>}
        </svg>
    );
}

/** How much of the bidding window has passed. */
export function TimeLeft({ from, to, open = true }) {
    const start = new Date(from || Date.now()).getTime();
    const end = new Date(to).getTime();
    const used = end > start ? Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) : 100;
    return (
        <div>
            <div className="meter" aria-hidden="true"><span style={{ width: `${open ? used : 100}%`, background: !open ? 'var(--color-line-strong)' : used > 80 ? 'var(--color-tang)' : undefined }} /></div>
            <p className="text-xs font-bold text-muted mt-1">{open ? deadlineLabel(to) : 'Bidding ended'}</p>
        </div>
    );
}

/** One request, as a card with its stage on top. */
export default function LotCard({ rfq, to, stage, badge, children }) {
    return (
        <article className="lot">
            <div className="lot-stage px-4 pt-3 pb-2">
                <div className="flex items-center justify-between gap-2 mb-2 min-h-6">
                    <span className="lot-no text-gold">{rfq.id ? `Lot ${String(rfq.id).padStart(3, '0')}` : 'New lot'}</span>
                    {badge}
                </div>
                {stage}
            </div>
            <div className="p-4 flex flex-col gap-3 flex-1">
                <div>
                    <h3 className="text-base leading-snug break-words">
                        {to ? <Link to={to} className="hover:text-brand">{rfq.title || 'Untitled request'}</Link> : rfq.title || 'Untitled request'}
                    </h3>
                    <p className="text-xs text-muted mt-1 break-words">{[rfq.buyer?.companyName, rfq.category].filter(Boolean).join(' · ')}</p>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    <div className="min-w-0">
                        <dt className="kicker">Budget</dt>
                        <dd className="text-xl font-extrabold leading-tight break-words">{rfq.targetBudget ? moneyWhole(rfq.targetBudget) : 'Open'}</dd>
                    </div>
                    <div className="min-w-0">
                        <dt className="kicker">Quantity</dt>
                        <dd className="font-bold break-words">{rfq.quantity ? `${count(rfq.quantity)} ${rfq.unit}` : '-'}</dd>
                    </div>
                    <div className="col-span-2 min-w-0">
                        <dt className="kicker">Deliver to</dt>
                        <dd className="font-bold break-words">{rfq.deliveryLocation || '-'}</dd>
                    </div>
                </dl>
                <div className="mt-auto space-y-3">{children}</div>
            </div>
        </article>
    );
}
