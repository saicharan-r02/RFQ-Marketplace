import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import API, { errorMessage } from '../api/api';
import { EmptyState, PageHeader, StatusBadge } from '../components/ui';
import LotCard, { Crates, TimeLeft } from '../components/LotCard';
import { count } from '../lib/format';

const CATEGORIES = [
    'Electronics & Semiconductors',
    'Construction & Building Materials',
    'Packaging & Printing',
    'Raw Materials & Chemicals',
    'Logistics & Freight Services',
    'IT, Hardware & Networking',
    'Industrial Machinery',
    'Textiles & Apparel',
    'Healthcare & Medical Supplies',
    'Other Services',
];
const SORTS = [
    ['createdAt-desc', 'Newest first'],
    ['deadline-asc', 'Closing soonest'],
    ['targetBudget-desc', 'Highest budget'],
    ['quantity-desc', 'Largest quantity'],
];
const PAGE_SIZE = 12;

export default function SupplierMarketplace() {
    const [rfqs, setRfqs] = useState([]);
    const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('ALL');
    const [sort, setSort] = useState('createdAt-desc');
    const [page, setPage] = useState(1);

    // Changing a filter starts again from the first page.
    const changeFilter = (setter) => (e) => {
        setter(e.target.value);
        setPage(1);
    };

    useEffect(() => {
        const controller = new AbortController();
        const [sortBy, order] = sort.split('-');
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const res = await API.get('/rfqs', {
                    signal: controller.signal,
                    params: {
                        status: 'OPEN',
                        search: search.trim() || undefined,
                        category: category !== 'ALL' ? category : undefined,
                        sortBy,
                        order,
                        page,
                        limit: PAGE_SIZE,
                    },
                });
                setRfqs(res.data.data.rfqs || []);
                setPagination(res.data.data.pagination);
                setError('');
                setLoading(false);
            } catch (err) {
                if (controller.signal.aborted) return;
                setError(errorMessage(err, 'Could not load the marketplace.'));
                setLoading(false);
            }
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [search, category, sort, page]);

    const first = pagination.total === 0 ? 0 : (pagination.page - 1) * PAGE_SIZE + 1;
    const last = Math.min(pagination.page * PAGE_SIZE, pagination.total);

    return (
        <div className="space-y-5">
            <PageHeader title="Open lots" subtitle="Requests taking bids right now. Other suppliers' prices stay sealed." />

            <div className="panel panel-body grid gap-3 md:grid-cols-[1fr_auto_auto] items-end">
                <div>
                    <label htmlFor="search" className="label">Search</label>
                    <input id="search" type="search" className="input" value={search} onChange={changeFilter(setSearch)} placeholder="Title, description or location" />
                </div>
                <div>
                    <label htmlFor="category" className="label">Category</label>
                    <select id="category" className="input" value={category} onChange={changeFilter(setCategory)}>
                        <option value="ALL">All categories</option>
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                </div>
                <div>
                    <label htmlFor="sort" className="label">Sort by</label>
                    <select id="sort" className="input" value={sort} onChange={changeFilter(setSort)}>
                        {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                </div>
            </div>

            {error && <div className="alert alert-bad" role="alert">{error}</div>}

            {!error && !loading && rfqs.length === 0 ? (
                <EmptyState title="No open RFQs match">Try a different search or category.</EmptyState>
            ) : (
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy={loading}>
                    {rfqs.map((r) => (
                        <LotCard
                            key={r.id}
                            rfq={r}
                            to={`/rfqs/${r.id}`}
                            badge={r.myQuotation ? <StatusBadge status={r.myQuotation.status} /> : null}
                            stage={<Crates total={r._count?.quotations || 0} mine={!!r.myQuotation} />}
                        >
                            <TimeLeft from={r.createdAt} to={r.deadline} />
                            <Link to={`/rfqs/${r.id}`} className={`btn btn-sm btn-block ${r.myQuotation ? 'btn-secondary' : 'btn-primary'}`}>
                                {r.myQuotation ? 'View your bid' : 'Place a bid'}
                            </Link>
                        </LotCard>
                    ))}
                </div>
            )}

            {pagination.total > 0 && (
                <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
                    <p className="text-muted">Showing {first}–{last} of {count(pagination.total)}</p>
                    <div className="flex gap-2">
                        <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
                    </div>
                </nav>
            )}
        </div>
    );
}
