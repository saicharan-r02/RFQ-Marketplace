import { useEffect, useRef } from 'react';
import { BADGE_CLASS, STATUS_LABEL, initials } from '../lib/format';

export function StatusBadge({ status }) {
    return <span className={`badge ${BADGE_CLASS[status] || 'badge-muted'}`}>{STATUS_LABEL[status] || status}</span>;
}

export function Avatar({ name, small = false, dark = false }) {
    return (
        <span className={`avatar ${small ? 'avatar-sm' : ''} ${dark ? 'avatar-dark' : ''}`} aria-hidden="true">
            {initials(name)}
        </span>
    );
}

export function PageHeader({ title, subtitle, eyebrow, children }) {
    return (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="min-w-0">
                {eyebrow && <p className="kicker mb-1">{eyebrow}</p>}
                <h1 className="page-title">{title}</h1>
                {subtitle && <p className="page-sub mt-1">{subtitle}</p>}
            </div>
            {children && <div className="flex items-center gap-2 shrink-0">{children}</div>}
        </div>
    );
}

/** A flat line-and-area sparkline. `data` is an array of numbers. */
export function Sparkline({ data, width = 88, height = 28, label }) {
    if (!data || data.length < 2 || Math.max(...data) === 0) return <span style={{ width }} aria-hidden="true" />;
    const max = Math.max(...data);
    const step = width / (data.length - 1);
    const y = (v) => height - 3 - (v / max) * (height - 6);
    const pts = data.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`);
    const area = `M0,${height} L${pts.join(' L')} L${width},${height} Z`;
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
            <path d={area} fill="var(--color-brand-soft)" />
            <polyline points={pts.join(' ')} fill="none" stroke="var(--color-brand)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={width} cy={y(data[data.length - 1])} r="2.5" fill="var(--color-brand)" />
        </svg>
    );
}

/** items: [{ label, value, hint?, spark?: number[], sparkLabel? }] */
export function Stats({ items }) {
    return (
        <dl className="stat-row">
            {items.map((s) => (
                <div key={s.label} className="stat">
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                    <div className="stat-foot">
                        <span className="stat-hint">{s.hint}</span>
                        {s.spark && <Sparkline data={s.spark} label={s.sparkLabel} />}
                    </div>
                </div>
            ))}
        </dl>
    );
}

export function EmptyState({ title, children, icon: Icon }) {
    return (
        <div className="panel panel-body text-center py-12">
            {Icon && (
                <span className="mx-auto mb-3 flex w-10 h-10 items-center justify-center rounded-md bg-sunken text-muted">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
            )}
            <h2 className="font-semibold">{title}</h2>
            {children && <div className="text-sm text-muted mt-1.5 max-w-md mx-auto">{children}</div>}
        </div>
    );
}

/** A modal confirmation built on the native <dialog>, so focus and Escape work. */
export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirm', danger = false, busy = false, onConfirm, onCancel }) {
    const ref = useRef(null);
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            onCancel={(e) => {
                e.preventDefault();
                if (!busy) onCancel();
            }}
            className="m-auto w-[min(27rem,calc(100vw-2rem))] p-0 bg-surface text-ink rounded-lg shadow-pop backdrop:bg-[#10154a]/60"
            aria-labelledby="confirm-title"
        >
            <div className="p-6">
                <h2 id="confirm-title" className="font-semibold text-lg">{title}</h2>
                <div className="text-sm text-ink-2 mt-2 leading-relaxed">{children}</div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-3.5 border-t border-line bg-page rounded-b-lg">
                <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
                <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
                    {busy ? 'Working…' : confirmLabel}
                </button>
            </div>
        </dialog>
    );
}
