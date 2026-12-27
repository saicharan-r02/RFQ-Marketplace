import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import API, { errorMessage, fieldErrors } from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import Floor from '../components/Floor';
import { ConfirmDialog, EmptyState, StatusBadge } from '../components/ui';
import { PageLoading } from '../components/ProtectedRoute';
import { rankQuotes, vsTarget } from '../floor/rank';
import { count, deadlineLabel, money, moneyWhole, shortDate } from '../lib/format';

const VIEWS = [
    { weight: 100, label: 'Cheapest' },
    { weight: 60, label: 'Balanced' },
    { weight: 0, label: 'Fastest' },
];
const MAX_CRATES = 8;

const diffClass = (diff) => (diff ? (diff.over ? 'text-bad' : 'text-ok') : '');

function Field({ id, label, error, hint, children }) {
    return (
        <div>
            <label htmlFor={id} className="label">{label}</label>
            {children}
            {hint && !error && <p className="hint">{hint}</p>}
            {error && <p id={`${id}-error`} className="field-error">{error}</p>}
        </div>
    );
}

function Facts({ rfq, isOpen }) {
    const facts = [
        ['Buyer', rfq.buyer?.companyName],
        ['Quantity', `${count(rfq.quantity)} ${rfq.unit}`],
        ['Deliver to', rfq.deliveryLocation],
        ['Bids until', shortDate(rfq.deadline), isOpen ? deadlineLabel(rfq.deadline) : ''],
        ['Target budget', rfq.targetBudget ? moneyWhole(rfq.targetBudget) : 'Not stated'],
    ];
    return (
        <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-4 text-sm">
            {facts.map(([label, value, note]) => (
                <div key={label} className="min-w-0">
                    <dt className="kicker">{label}</dt>
                    <dd className="font-bold mt-0.5 break-words">
                        {value}
                        {note && <span className="block text-xs font-medium text-muted">{note}</span>}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

/** The selected bid, with everything the buyer needs to decide on it. */
function BidSlip({ quote, rank, total, target, isOpen, onDecide }) {
    const diff = vsTarget(quote.price, target);
    return (
        <article className="slip p-4 sm:p-5 space-y-4" aria-live="polite" aria-label="Selected bid">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="kicker">Bid #{rank} of {total}</p>
                    <h3 className="text-lg leading-tight mt-0.5 break-words">{quote.supplier?.companyName}</h3>
                </div>
                {quote.status !== 'PENDING' && <StatusBadge status={quote.status} />}
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <p className="kicker">Price</p>
                    <p className="text-2xl font-extrabold leading-tight break-words">{money(quote.price)}</p>
                    {diff && <p className={`text-xs font-bold ${diffClass(diff)}`}>{diff.text} budget</p>}
                </div>
                <div>
                    <p className="kicker">Delivery</p>
                    <p className="text-2xl font-extrabold leading-tight">{quote.deliveryDays} days</p>
                    {quote.validUntil && <p className="text-xs text-muted">Price valid to {shortDate(quote.validUntil)}</p>}
                </div>
            </div>
            {quote.notes && <p className="text-sm text-ink-2 whitespace-pre-line break-words border-l-4 border-line pl-3">{quote.notes}</p>}
            <p className="text-xs text-muted break-words">
                {quote.supplier?.name} · {quote.supplier?.email}
                {quote.supplier?.phone ? ` · ${quote.supplier.phone}` : ''}
            </p>
            {quote.status === 'PENDING' && (
                <div className="flex flex-wrap gap-2 pt-1">
                    {isOpen && <button type="button" className="btn btn-gold" onClick={() => onDecide(quote, 'ACCEPTED')}>Award this bid</button>}
                    <button type="button" className="btn btn-danger" onClick={() => onDecide(quote, 'REJECTED')}>Reject</button>
                </div>
            )}
        </article>
    );
}

export default function RfqDetails() {
    const { id } = useParams();
    const { user, role, isAuthenticated } = useAuth();
    const { socket } = useSocket();
    const navigate = useNavigate();

    const [rfq, setRfq] = useState(null);
    const [quotations, setQuotations] = useState([]);
    const [myQuotation, setMyQuotation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [notice, setNotice] = useState({ type: '', text: '' });

    const [form, setForm] = useState({ price: '', deliveryDays: '', validUntil: '', notes: '' });
    const [formErrors, setFormErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    const [weight, setWeight] = useState(100);
    const [picked, setPicked] = useState(null);
    const [decision, setDecision] = useState(null); // { quote, status }
    const [deciding, setDeciding] = useState(false);
    const [togglingStatus, setTogglingStatus] = useState(false);

    const load = useCallback(async () => {
        try {
            const res = await API.get(`/rfqs/${id}`);
            setRfq(res.data.data.rfq);
            setQuotations(res.data.data.quotations || []);
            setMyQuotation(res.data.data.myQuotation || null);
            setLoadError('');
        } catch (err) {
            if (err.response?.status === 404) {
                setRfq(null);
                setLoadError('This RFQ does not exist or was deleted.');
            } else setLoadError(errorMessage(err, 'Could not load this RFQ.'));
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        setLoading(true);
        setPicked(null);
        load();
    }, [load]);

    // Refresh when something about this RFQ changes elsewhere.
    useEffect(() => {
        if (!socket) return undefined;
        const refresh = (data) => Number(data?.rfqId ?? data?.id) === Number(id) && load();
        const events = ['quotation_status_updated', 'new_quotation', 'rfq_updated', 'rfq_deleted'];
        events.forEach((e) => socket.on(e, refresh));
        return () => events.forEach((e) => socket.off(e, refresh));
    }, [socket, id, load]);

    const isOwner = !!user && !!rfq && Number(user.id) === Number(rfq.buyerId);
    const isOpen = rfq?.status === 'OPEN';
    const target = rfq?.targetBudget || null;

    const ranked = useMemo(() => rankQuotes(quotations, weight), [quotations, weight]);
    const selected = ranked.find((q) => q.id === picked) || ranked[0] || null;

    const ownerBids = useMemo(
        () => ranked.map((q) => ({ id: q.id, name: q.supplier?.companyName || 'Supplier', price: q.price, days: q.deliveryDays, status: q.status })),
        [ranked],
    );

    // Everyone else sees their own bid (or the one being typed) and closed crates
    // for the rest: the server never sends them other suppliers' prices.
    const sealedCount = Math.max(0, (rfq?._count?.quotations || 0) - (myQuotation ? 1 : 0));
    const canBid = role === 'SUPPLIER' && !isOwner && !myQuotation && isOpen;
    const otherBids = useMemo(() => {
        const mine = myQuotation
            ? { price: myQuotation.price, days: myQuotation.deliveryDays, status: myQuotation.status }
            : canBid
              ? { price: Number(form.price) > 0 ? Number(form.price) : null, days: Number(form.deliveryDays) > 0 ? Number(form.deliveryDays) : null, status: 'PENDING' }
              : null;
        const crates = Array.from({ length: Math.min(sealedCount, MAX_CRATES) }, (_, i) => ({ id: `sealed-${i}`, sealed: true, status: 'PENDING' }));
        return mine ? [{ id: 'mine', name: 'Your bid', mine: true, ...mine }, ...crates] : crates;
    }, [myQuotation, canBid, form.price, form.deliveryDays, sealedCount]);

    const decide = useCallback((quote, status) => setDecision({ quote, status }), []);

    const confirmDecision = async () => {
        setDeciding(true);
        try {
            const res = await API.patch(`/quotations/${decision.quote.id}/status`, { status: decision.status });
            const others = res.data.data.autoRejected;
            if (decision.status === 'ACCEPTED') setPicked(decision.quote.id);
            setNotice({
                type: 'ok',
                text:
                    decision.status === 'ACCEPTED'
                        ? `Quotation accepted and the RFQ is awarded.${others ? ` ${others} other quotation(s) were closed.` : ''}`
                        : 'Quotation rejected.',
            });
        } catch (err) {
            setNotice({ type: 'bad', text: errorMessage(err, 'Could not update the quotation.') });
        } finally {
            setDecision(null);
            setDeciding(false);
            load();
        }
    };

    const toggleStatus = async () => {
        setTogglingStatus(true);
        try {
            await API.put(`/rfqs/${id}`, { status: rfq.status === 'OPEN' ? 'CLOSED' : 'OPEN' });
            setNotice({ type: 'ok', text: rfq.status === 'OPEN' ? 'RFQ closed. Suppliers can no longer quote.' : 'RFQ reopened.' });
            await load();
        } catch (err) {
            setNotice({ type: 'bad', text: errorMessage(err, 'Could not change the RFQ status.') });
        } finally {
            setTogglingStatus(false);
        }
    };

    const submitQuote = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setFormErrors({});
        setNotice({ type: '', text: '' });
        try {
            await API.post(`/rfqs/${id}/quotations`, {
                price: Number(form.price),
                deliveryDays: Number(form.deliveryDays),
                validUntil: form.validUntil ? new Date(`${form.validUntil}T23:59:59`).toISOString() : undefined,
                notes: form.notes,
            });
            setNotice({ type: 'ok', text: 'Your quotation has been sent to the buyer.' });
            await load();
        } catch (err) {
            const fields = fieldErrors(err);
            setFormErrors(fields);
            setNotice({ type: 'bad', text: Object.keys(fields).length ? 'Check the fields marked below.' : errorMessage(err, 'Could not send your quotation.') });
            if (err.response?.status === 409) load();
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) return <PageLoading label="Loading RFQ" />;
    if (!rfq) {
        return (
            <div className="max-w-lg mx-auto">
                <EmptyState title="Could not open this RFQ">
                    {loadError || 'RFQ not found.'}
                    <div className="mt-4"><button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>Go back</button></div>
                </EmptyState>
            </div>
        );
    }

    const inputProps = (key) => ({
        id: key,
        value: form[key],
        onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })),
        className: 'input',
        'aria-invalid': formErrors[key] ? 'true' : undefined,
        'aria-describedby': formErrors[key] ? `${key}-error` : undefined,
    });

    const summary = isOwner
        ? `Bidding floor with ${ranked.length} bids. ${ranked.map((q, i) => `${i + 1}: ${q.supplier?.companyName}, ${money(q.price)}, ${q.deliveryDays} days`).join('. ')}`
        : `Bidding floor. ${myQuotation ? `Your bid is ${money(myQuotation.price)}. ` : ''}${sealedCount} sealed bid${sealedCount === 1 ? '' : 's'} from others.`;

    return (
        <div className="space-y-6">
            <button type="button" onClick={() => navigate(-1)} className="text-sm font-bold text-muted hover:text-ink cursor-pointer">← Back</button>

            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <p className="lot-no text-brand">Lot {String(rfq.id).padStart(3, '0')} · {rfq.category}</p>
                    <h1 className="page-title mt-1">{rfq.title}</h1>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={rfq.status} />
                    {isOwner && (rfq.status === 'OPEN' || rfq.status === 'CLOSED') && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={toggleStatus} disabled={togglingStatus}>
                            {rfq.status === 'OPEN' ? 'Close RFQ' : 'Reopen'}
                        </button>
                    )}
                </div>
            </header>

            {notice.text && (
                <div className={`alert ${notice.type === 'ok' ? 'alert-ok' : 'alert-bad'}`} role={notice.type === 'ok' ? 'status' : 'alert'}>{notice.text}</div>
            )}
            {loadError && <div className="alert alert-bad" role="alert">{loadError}</div>}

            {isOwner && (
                <section aria-labelledby="floor-title" className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_21rem] items-start">
                    <Floor
                        bids={ownerBids}
                        target={target}
                        selectedId={selected?.id}
                        onSelect={setPicked}
                        summary={summary}
                        empty={<p className="font-bold text-lg max-w-sm">The floor is empty.<span className="block text-sm font-medium text-[#cfd4ff] mt-1">Keep this page open. New bids drop in the moment they are sent.</span></p>}
                    >
                        <h2 id="floor-title" className="!text-white text-base flex items-center gap-2 mr-auto">
                            {isOpen && <span className="live-dot" aria-hidden="true" />}
                            {rfq.status === 'AWARDED' ? 'Awarded' : isOpen ? 'Live floor' : 'Floor closed'} · {ranked.length} bid{ranked.length === 1 ? '' : 's'}
                        </h2>
                        <div className="seg" role="group" aria-label="Order the bids by">
                            {VIEWS.map((v) => (
                                <button key={v.label} type="button" aria-pressed={weight === v.weight} onClick={() => setWeight(v.weight)}>{v.label}</button>
                            ))}
                        </div>
                        <label className="flex items-center gap-2 text-xs font-bold">
                            Speed
                            <input type="range" min="0" max="100" step="5" value={weight} onChange={(e) => setWeight(Number(e.target.value))} aria-label="How much price matters compared with speed" className="w-28" />
                            Price
                        </label>
                    </Floor>

                    {selected ? (
                        <BidSlip quote={selected} rank={ranked.indexOf(selected) + 1} total={ranked.length} target={target} isOpen={isOpen} onDecide={decide} />
                    ) : (
                        <div className="panel panel-body text-sm text-muted">Bid details appear here. Suppliers can see this request in their marketplace now.</div>
                    )}
                </section>
            )}

            {isOwner && rfq.status === 'AWARDED' && (
                <div className="alert alert-ok">This RFQ has been awarded. The decision is final, and the other suppliers have been told.</div>
            )}

            {!isOwner && (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] items-start">
                    <Floor
                        bids={otherBids}
                        target={target}
                        height={470}
                        summary={summary}
                        empty={<p className="font-bold text-lg">No bids on the floor yet.</p>}
                    >
                        <h2 className="!text-white text-base mr-auto">
                            {canBid ? 'Your tower builds as you type' : isOpen ? 'Bidding is open' : 'Bidding has ended'}
                        </h2>
                        <p className="text-xs font-bold text-[#cfd4ff]">
                            {sealedCount === 0 ? 'No other bids yet' : `${sealedCount} sealed bid${sealedCount === 1 ? '' : 's'} from others${sealedCount > MAX_CRATES ? ` (${MAX_CRATES} shown)` : ''}`}
                        </p>
                    </Floor>

                    {role === 'SUPPLIER' ? (
                        <section className="panel" aria-labelledby="your-quote-title">
                            <div className="panel-head">
                                <h2 id="your-quote-title" className="text-base">{myQuotation ? 'Your quotation' : 'Send a quotation'}</h2>
                                {myQuotation && <StatusBadge status={myQuotation.status} />}
                            </div>

                            {myQuotation ? (
                                <div className="panel-body">
                                    <dl className="grid grid-cols-2 gap-4 text-sm">
                                        <div><dt className="kicker">Your price</dt><dd className="text-2xl font-extrabold break-words">{money(myQuotation.price)}</dd></div>
                                        <div><dt className="kicker">Delivery</dt><dd className="text-2xl font-extrabold">{myQuotation.deliveryDays} days</dd></div>
                                        <div><dt className="kicker">Sent</dt><dd className="font-bold mt-1">{shortDate(myQuotation.createdAt)}</dd></div>
                                    </dl>
                                    {myQuotation.notes && <p className="text-sm text-ink-2 mt-4 whitespace-pre-line break-words">{myQuotation.notes}</p>}
                                    <p className="hint mt-4">
                                        {myQuotation.status === 'PENDING' && 'The buyer is reviewing quotations. You will be notified when they decide.'}
                                        {myQuotation.status === 'ACCEPTED' && 'The buyer accepted your quotation. Their contact details are below.'}
                                        {myQuotation.status === 'REJECTED' && 'The buyer did not select this quotation.'}
                                    </p>
                                </div>
                            ) : isOpen ? (
                                <form onSubmit={submitQuote} className="panel-body space-y-4" noValidate>
                                    <div className="grid grid-cols-2 gap-3">
                                        <Field id="price" label="Total price (USD)" error={formErrors.price}>
                                            <input {...inputProps('price')} type="number" min="0.01" step="0.01" inputMode="decimal" required />
                                        </Field>
                                        <Field id="deliveryDays" label="Delivery (days)" error={formErrors.deliveryDays}>
                                            <input {...inputProps('deliveryDays')} type="number" min="1" step="1" inputMode="numeric" required />
                                        </Field>
                                    </div>
                                    {Number(form.price) > 0 && target && (
                                        <p className={`text-sm font-bold ${diffClass(vsTarget(Number(form.price), target))}`} role="status">
                                            {vsTarget(Number(form.price), target).text} the buyer's budget
                                        </p>
                                    )}
                                    <Field id="validUntil" label="Price valid until (optional)" error={formErrors.validUntil}>
                                        <input {...inputProps('validUntil')} type="date" />
                                    </Field>
                                    <Field id="notes" label="Terms and notes for the buyer" error={formErrors.notes} hint="Warranty, payment milestones, freight terms, bulk discounts.">
                                        <textarea {...inputProps('notes')} required maxLength={2000} />
                                    </Field>
                                    <p className="hint">You can send one quotation per RFQ, and it cannot be changed afterwards.</p>
                                    <button type="submit" disabled={submitting} className="btn btn-primary btn-block">{submitting ? 'Sending…' : 'Drop my bid on the floor'}</button>
                                </form>
                            ) : (
                                <p className="panel-body text-sm text-muted">This RFQ is {rfq.status.toLowerCase()} and is not accepting quotations.</p>
                            )}
                        </section>
                    ) : (
                        <div className="panel panel-body space-y-3">
                            <h2 className="text-base">Can you supply this?</h2>
                            {isAuthenticated ? (
                                <p className="text-sm text-muted">Only supplier accounts can send a quotation.</p>
                            ) : (
                                <>
                                    <p className="text-sm text-muted">Sign in as a supplier to send a quotation.</p>
                                    <Link to="/login" className="btn btn-primary">Sign in</Link>
                                </>
                            )}
                        </div>
                    )}
                </div>
            )}

            <section className="panel panel-body space-y-4" aria-label="Request details">
                <Facts rfq={rfq} isOpen={isOpen} />
                <div className="border-t border-line pt-4">
                    <h2 className="kicker mb-1">Specification</h2>
                    <p className="text-sm text-ink-2 whitespace-pre-line break-words">{rfq.description}</p>
                    {isAuthenticated && !isOwner && rfq.buyer?.email && (
                        <p className="text-sm text-muted mt-4 break-words">Buyer contact: {rfq.buyer.name}, {rfq.buyer.email}{rfq.buyer.phone ? `, ${rfq.buyer.phone}` : ''}</p>
                    )}
                </div>
            </section>

            {isOwner && ranked.length > 0 && (
                <section aria-labelledby="board-title" className="space-y-3">
                    <h2 id="board-title" className="text-lg">All bids, in the order shown on the floor</h2>
                    <div className="panel table-wrap">
                        <table className="data">
                            <thead>
                                <tr>
                                    <th scope="col">Supplier</th>
                                    <th scope="col" className="num">Price</th>
                                    <th scope="col" className="num">Against budget</th>
                                    <th scope="col" className="num">Delivery</th>
                                    <th scope="col">Valid until</th>
                                    <th scope="col">Decision</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ranked.map((q, i) => {
                                    const diff = vsTarget(q.price, target);
                                    return (
                                        <tr key={q.id} data-picked={q.id === selected?.id} className={q.status === 'REJECTED' ? 'text-muted' : ''}>
                                            <td>
                                                <button type="button" className="text-left font-bold cursor-pointer hover:text-brand" aria-pressed={q.id === selected?.id} onClick={() => setPicked(q.id)}>
                                                    #{i + 1} {q.supplier?.companyName}
                                                </button>
                                            </td>
                                            <td className="num font-bold">{money(q.price)}</td>
                                            <td className={`num font-semibold ${diffClass(diff)}`}>{diff?.text || '-'}</td>
                                            <td className="num">{q.deliveryDays} days</td>
                                            <td>{q.validUntil ? shortDate(q.validUntil) : '-'}</td>
                                            <td>
                                                {q.status === 'PENDING' ? (
                                                    <div className="flex gap-2">
                                                        {isOpen && <button type="button" className="btn btn-primary btn-sm" onClick={() => decide(q, 'ACCEPTED')}>Accept</button>}
                                                        <button type="button" className="btn btn-danger btn-sm" onClick={() => decide(q, 'REJECTED')}>Reject</button>
                                                    </div>
                                                ) : (
                                                    <StatusBadge status={q.status} />
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            <ConfirmDialog
                open={!!decision}
                title={decision?.status === 'ACCEPTED' ? 'Accept this quotation?' : 'Reject this quotation?'}
                confirmLabel={decision?.status === 'ACCEPTED' ? 'Accept and award' : 'Reject quotation'}
                danger={decision?.status === 'REJECTED'}
                busy={deciding}
                onConfirm={confirmDecision}
                onCancel={() => setDecision(null)}
            >
                {decision?.status === 'ACCEPTED' ? (
                    <p>
                        <strong>{decision.quote.supplier?.companyName}</strong> will be awarded this RFQ at <strong>{money(decision.quote.price)}</strong>.
                        Every other pending quotation will be closed and those suppliers notified. This cannot be undone.
                    </p>
                ) : (
                    <p>The quotation from <strong>{decision?.quote.supplier?.companyName}</strong> will be marked as not selected. This cannot be undone.</p>
                )}
            </ConfirmDialog>
        </div>
    );
}
