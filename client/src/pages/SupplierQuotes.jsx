import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import API, { errorMessage } from '../api/api';
import { useSocket } from '../context/SocketContext';
import { EmptyState, PageHeader, StatusBadge, Stats } from '../components/ui';
import { PageLoading } from '../components/ProtectedRoute';
import { vsTarget } from '../floor/rank';
import { count, money, shortDate, weeklyCounts } from '../lib/format';

const SupplierAnalyticsCharts = lazy(() => import('../components/SupplierAnalyticsCharts'));

const FILTERS = [
    ['ALL', 'All'],
    ['PENDING', 'Pending'],
    ['ACCEPTED', 'Accepted'],
    ['REJECTED', 'Rejected'],
];

// Your price as a bar, with the buyer's budget as the gold mark on it.
function BudgetBar({ price, target }) {
    const diff = vsTarget(price, target);
    if (!diff) return <span className="text-muted">No budget stated</span>;
    const max = Math.max(price, target) * 1.08;
    return (
        <div className="min-w-32">
            <div className="relative h-2.5 bg-sunken" aria-hidden="true">
                <span className="absolute inset-y-0 left-0" style={{ width: `${(price / max) * 100}%`, background: diff.over ? 'var(--color-bad)' : 'var(--color-brand)' }} />
                <span className="absolute -inset-y-1 w-[3px]" style={{ left: `${(target / max) * 100}%`, background: 'var(--color-gold)' }} />
            </div>
            <p className={`text-xs font-bold mt-1.5 ${diff.over ? 'text-bad' : 'text-ok'}`}>{diff.text}</p>
        </div>
    );
}

export default function SupplierQuotes() {
    const { socket } = useSocket();
    const [quotes, setQuotes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState('ALL');

    const load = useCallback(async () => {
        try {
            const res = await API.get('/quotations/my-quotes');
            setQuotes(res.data.data.quotations || []);
            setError('');
        } catch (err) {
            setError(errorMessage(err, 'Could not load your quotations.'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        if (!socket) return undefined;
        socket.on('quotation_status_updated', load);
        return () => socket.off('quotation_status_updated', load);
    }, [socket, load]);

    const totals = useMemo(() => {
        const by = (s) => quotes.filter((q) => q.status === s).length;
        return { all: quotes.length, pending: by('PENDING'), accepted: by('ACCEPTED'), rejected: by('REJECTED') };
    }, [quotes]);
    const visible = quotes.filter((q) => filter === 'ALL' || q.status === filter);

    if (loading) return <PageLoading label="Loading your quotations" />;

    return (
        <div className="space-y-6">
            <PageHeader title="My bids" subtitle="Every price you have sent, and where it stands." />

            {error && <div className="alert alert-bad" role="alert">{error}</div>}

            <Stats
                items={[
                    { label: 'Quotations sent', value: count(totals.all), hint: 'Last 10 weeks', spark: weeklyCounts(quotes), sparkLabel: 'Quotations sent per week, last 10 weeks' },
                    { label: 'Waiting', value: count(totals.pending), hint: 'Buyer has not decided' },
                    { label: 'Won', value: count(totals.accepted), hint: totals.accepted + totals.rejected ? `${Math.round((totals.accepted / (totals.accepted + totals.rejected)) * 100)}% of decided` : 'No decisions yet' },
                    { label: 'Not selected', value: count(totals.rejected), hint: 'Awarded elsewhere or declined' },
                ]}
            />

            {quotes.length === 0 ? (
                <EmptyState title="You have not sent a quotation yet">
                    Open requests are listed in the marketplace.
                    <div className="mt-4"><Link to="/supplier/marketplace" className="btn btn-primary">Browse the marketplace</Link></div>
                </EmptyState>
            ) : (
                <section aria-labelledby="quotes-title" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 id="quotes-title" className="text-lg">Quotations</h2>
                        <div className="tabs" role="tablist" aria-label="Filter by status">
                            {FILTERS.map(([value, label]) => (
                                <button key={value} type="button" role="tab" aria-selected={filter === value} className="tab" onClick={() => setFilter(value)}>
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {visible.length === 0 ? (
                        <EmptyState title="Nothing in this view">No quotations have this status.</EmptyState>
                    ) : (
                        <div className="panel table-wrap">
                            <table className="data">
                                <thead>
                                    <tr>
                                        <th scope="col">Request</th>
                                        <th scope="col">Buyer</th>
                                        <th scope="col" className="num">Your price</th>
                                        <th scope="col">Against budget</th>
                                        <th scope="col" className="num">Delivery</th>
                                        <th scope="col">Sent</th>
                                        <th scope="col">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((q) => (
                                        <tr key={q.id}>
                                            <td className="max-w-80">
                                                <Link to={`/rfqs/${q.rfq?.id}`} className="font-semibold text-ink hover:text-brand">{q.rfq?.title}</Link>
                                                <div className="text-xs text-muted">{q.rfq?.category}</div>
                                            </td>
                                            <td>{q.rfq?.buyer?.companyName}</td>
                                            <td className="num font-semibold">{money(q.price)}</td>
                                            <td><BudgetBar price={q.price} target={q.rfq?.targetBudget} /></td>
                                            <td className="num">{q.deliveryDays} days</td>
                                            <td>{shortDate(q.createdAt)}</td>
                                            <td>
                                                <StatusBadge status={q.status} />
                                                {q.status === 'PENDING' && q.rfq?.status !== 'OPEN' && <div className="text-xs text-muted mt-0.5">RFQ {q.rfq.status.toLowerCase()}</div>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}

            {quotes.length > 0 && (
                <Suspense fallback={<p className="text-sm text-muted" role="status">Loading insights…</p>}>
                    <SupplierAnalyticsCharts quotes={quotes} />
                </Suspense>
            )}
        </div>
    );
}
