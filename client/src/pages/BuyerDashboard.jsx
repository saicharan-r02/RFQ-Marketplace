import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import API, { errorMessage } from '../api/api';
import { useSocket } from '../context/SocketContext';
import { ConfirmDialog, EmptyState, PageHeader, StatusBadge, Stats } from '../components/ui';
import { PageLoading } from '../components/ProtectedRoute';
import LotCard, { MiniFloor, TimeLeft } from '../components/LotCard';
import { count, weeklyCounts } from '../lib/format';

const AnalyticsCharts = lazy(() => import('../components/AnalyticsCharts'));

const STATUS_FILTERS = [
    ['ALL', 'All statuses'],
    ['OPEN', 'Open'],
    ['AWARDED', 'Awarded'],
    ['CLOSED', 'Closed'],
];
const pendingOf = (r) => (r.quotations || []).filter((q) => q.status === 'PENDING').length;

// Cards are grouped by what the buyer has to do about them.
const GROUPS = [
    ['Waiting for your decision', (r) => r.status !== 'AWARDED' && pendingOf(r) > 0],
    ['Open, waiting for bids', (r) => r.status === 'OPEN' && pendingOf(r) === 0],
    ['Awarded', (r) => r.status === 'AWARDED'],
    ['Closed', (r) => r.status === 'CLOSED' && pendingOf(r) === 0],
];

const QUOTE_FILTERS = [
    ['ALL', 'Any quotations'],
    ['PENDING', 'Has pending quotations'],
    ['ACCEPTED', 'Has an accepted quotation'],
    ['REJECTED', 'Has rejected quotations'],
];

export default function BuyerDashboard() {
    const { socket } = useSocket();
    const [rfqs, setRfqs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [quoteFilter, setQuoteFilter] = useState('ALL');
    const [toDelete, setToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const load = useCallback(async () => {
        try {
            const res = await API.get('/rfqs/buyer/my-rfqs');
            setRfqs(res.data.data.rfqs || []);
            setError('');
        } catch (err) {
            setError(errorMessage(err, 'Could not load your RFQs.'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // Live updates: a new quotation changes the counts, so reload; status and
    // deletion events carry enough to patch the list in place.
    useEffect(() => {
        if (!socket) return undefined;
        const onQuotation = () => load();
        const onUpdated = (u) => setRfqs((prev) => prev.map((r) => (Number(r.id) === Number(u.id) ? { ...r, ...u } : r)));
        const onDeleted = (d) => setRfqs((prev) => prev.filter((r) => Number(r.id) !== Number(d.id)));
        socket.on('new_quotation', onQuotation);
        socket.on('rfq_updated', onUpdated);
        socket.on('rfq_deleted', onDeleted);
        return () => {
            socket.off('new_quotation', onQuotation);
            socket.off('rfq_updated', onUpdated);
            socket.off('rfq_deleted', onDeleted);
        };
    }, [socket, load]);

    const confirmDelete = async () => {
        setDeleting(true);
        try {
            await API.delete(`/rfqs/${toDelete.id}`);
            setRfqs((prev) => prev.filter((r) => r.id !== toDelete.id));
            setToDelete(null);
        } catch (err) {
            setError(errorMessage(err, 'Could not delete the RFQ.'));
            setToDelete(null);
        } finally {
            setDeleting(false);
        }
    };

    const totals = useMemo(() => {
        const quotes = rfqs.flatMap((r) => r.quotations || []);
        return {
            rfqs: rfqs.length,
            open: rfqs.filter((r) => r.status === 'OPEN').length,
            awarded: rfqs.filter((r) => r.status === 'AWARDED').length,
            received: rfqs.reduce((sum, r) => sum + (r._count?.quotations || 0), 0),
            pending: quotes.filter((q) => q.status === 'PENDING').length,
        };
    }, [rfqs]);

    const visible = useMemo(
        () =>
            rfqs.filter((r) => {
                if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
                if (quoteFilter !== 'ALL' && !(r.quotations || []).some((q) => q.status === quoteFilter)) return false;
                return true;
            }),
        [rfqs, statusFilter, quoteFilter],
    );

    if (loading) return <PageLoading label="Loading your RFQs" />;

    return (
        <div className="space-y-6">
            <PageHeader title="My lots" subtitle="Each card is one request. The towers on it are the bids, cheapest first.">
                <Link to="/buyer/create-rfq" className="btn btn-primary">Create RFQ</Link>
            </PageHeader>

            {error && <div className="alert alert-bad" role="alert">{error}</div>}

            <Stats
                items={[
                    { label: 'RFQs posted', value: count(totals.rfqs), hint: 'Last 10 weeks', spark: weeklyCounts(rfqs), sparkLabel: 'RFQs posted per week, last 10 weeks' },
                    { label: 'Open now', value: count(totals.open), hint: 'Accepting quotations' },
                    { label: 'Awarded', value: count(totals.awarded), hint: totals.rfqs ? `${Math.round((totals.awarded / totals.rfqs) * 100)}% of all RFQs` : 'No awards yet' },
                    { label: 'Quotations received', value: count(totals.received), hint: 'Across all RFQs' },
                    { label: 'Need your decision', value: count(totals.pending), hint: totals.pending ? 'Pending quotations' : 'Nothing waiting' },
                ]}
            />

            <section aria-labelledby="rfq-list-title" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <h2 id="rfq-list-title" className="text-lg">All requests</h2>
                    <div className="flex flex-wrap gap-3">
                        <div>
                            <label htmlFor="f-status" className="label">Status</label>
                            <select id="f-status" className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                                {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="f-quote" className="label">Quotations</label>
                            <select id="f-quote" className="input" value={quoteFilter} onChange={(e) => setQuoteFilter(e.target.value)}>
                                {QUOTE_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                        </div>
                    </div>
                </div>

                {rfqs.length === 0 ? (
                    <EmptyState title="You have not posted an RFQ yet">
                        Describe what you need, how much, and by when. Suppliers can then send you quotations to compare.
                        <div className="mt-4"><Link to="/buyer/create-rfq" className="btn btn-primary">Create your first RFQ</Link></div>
                    </EmptyState>
                ) : visible.length === 0 ? (
                    <EmptyState title="No RFQs match these filters">Change or clear the filters above.</EmptyState>
                ) : (
                    GROUPS.map(([title, inGroup]) => {
                        const items = visible.filter(inGroup);
                        if (!items.length) return null;
                        return (
                            <div key={title} className="space-y-3 pt-2">
                                <h3 className="lot-no text-muted">{title} · {items.length}</h3>
                                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                                    {items.map((r) => {
                                        const pending = pendingOf(r);
                                        return (
                                            <LotCard
                                                key={r.id}
                                                rfq={r}
                                                to={`/rfqs/${r.id}`}
                                                badge={<StatusBadge status={r.status} />}
                                                stage={<MiniFloor quotes={r.quotations} target={r.targetBudget} />}
                                            >
                                                <TimeLeft from={r.createdAt} to={r.deadline} open={r.status === 'OPEN'} />
                                                <div className="flex gap-2">
                                                    <Link to={`/rfqs/${r.id}`} className={`btn btn-sm flex-1 ${pending && r.status !== 'AWARDED' ? 'btn-primary' : 'btn-secondary'}`}>
                                                        {pending && r.status !== 'AWARDED' ? `Review ${pending} bid${pending === 1 ? '' : 's'}` : 'Open floor'}
                                                    </Link>
                                                    {r.status !== 'AWARDED' && (
                                                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setToDelete(r)} aria-label={`Delete ${r.title}`}>Delete</button>
                                                    )}
                                                </div>
                                            </LotCard>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })
                )}
            </section>

            {rfqs.length > 0 && (
                <Suspense fallback={<p className="text-sm text-muted" role="status">Loading insights…</p>}>
                    <AnalyticsCharts rfqs={rfqs} />
                </Suspense>
            )}

            <ConfirmDialog
                open={!!toDelete}
                title="Delete this RFQ?"
                confirmLabel="Delete RFQ"
                danger
                busy={deleting}
                onConfirm={confirmDelete}
                onCancel={() => setToDelete(null)}
            >
                <p><strong>{toDelete?.title}</strong> and the {toDelete?._count?.quotations || 0} quotation(s) sent to it will be removed. This cannot be undone.</p>
            </ConfirmDialog>
        </div>
    );
}
