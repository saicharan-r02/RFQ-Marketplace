import { money, moneyWhole } from '../lib/format';

export const COLORS = {
    brand: '#2536cf',
    brandSoft: '#8f9bf0',
    ink: '#313763',
    grid: '#e6e9f4',
    axis: '#5a6087',
    open: '#2536cf',
    awarded: '#14915f',
    closed: '#9aa0bf',
    pending: '#c98a00',
    rejected: '#cf3b42',
};

export const STATUS_COLOR = {
    OPEN: COLORS.open,
    AWARDED: COLORS.awarded,
    CLOSED: COLORS.closed,
    PENDING: COLORS.pending,
    ACCEPTED: COLORS.awarded,
    REJECTED: COLORS.rejected,
};

export const nivoTheme = {
    background: 'transparent',
    text: { fontSize: 12, fill: COLORS.axis, fontFamily: 'inherit' },
    axis: {
        domain: { line: { stroke: '#c3c9e0', strokeWidth: 1 } },
        ticks: { line: { stroke: '#c3c9e0', strokeWidth: 1 }, text: { fontSize: 11.5, fill: COLORS.axis } },
        legend: { text: { fontSize: 12, fontWeight: 600, fill: COLORS.ink } },
    },
    grid: { line: { stroke: COLORS.grid, strokeWidth: 1 } },
    legends: { text: { fontSize: 12, fill: COLORS.ink } },
    labels: { text: { fontSize: 12, fontWeight: 600 } },
};

export function Tip({ title, rows }) {
    return (
        <div className="pop px-3 py-2 text-[0.8125rem] min-w-40">
            {title && <p className="font-semibold mb-1">{title}</p>}
            {rows.map(([label, value, color]) => (
                <p key={label} className="flex items-center justify-between gap-4 text-ink-2">
                    <span className="flex items-center gap-1.5">
                        {color && <span className="w-2 h-2 rounded-xs" style={{ background: color }} aria-hidden="true" />}
                        {label}
                    </span>
                    <span className="font-semibold text-ink tabular-nums">{value}</span>
                </p>
            ))}
        </div>
    );
}

/** A titled panel that holds one chart and a text alternative for it. */
export function ChartPanel({ title, note, summary, height = 260, className = '', children, table }) {
    return (
        <section className={`panel flex flex-col ${className}`}>
            <div className="panel-head !items-start">
                <div>
                    <h3 className="panel-title">{title}</h3>
                    {note && <p className="panel-note mt-0.5">{note}</p>}
                </div>
            </div>
            <figure className="p-4 flex-1 min-w-0 m-0">
                <div style={{ height }} role="img" aria-label={summary}>{children}</div>
                {table}
            </figure>
        </section>
    );
}

/** Screen-reader-only data table that backs a chart. */
export function DataTable({ caption, columns, rows }) {
    // A table ignores the 1px width of .sr-only, so the class goes on a wrapper.
    return (
        <div className="sr-only">
            <table>
                <caption>{caption}</caption>
                <thead><tr>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                <tbody>{rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
            </table>
        </div>
    );
}

/** One stacked bar plus a legend list: the clearest way to show a status split. */
export function StatusMix({ items }) {
    const total = items.reduce((s, i) => s + i.value, 0);
    if (!total) return <p className="text-sm text-muted">Nothing to show yet.</p>;
    return (
        <div>
            <div className="flex h-3 w-full overflow-hidden rounded-sm bg-sunken" aria-hidden="true">
                {items.filter((i) => i.value).map((i) => (
                    <div key={i.key} style={{ width: `${(i.value / total) * 100}%`, background: STATUS_COLOR[i.key] }} className="first:rounded-l-sm last:rounded-r-sm border-r-2 border-white last:border-r-0" />
                ))}
            </div>
            <ul className="mt-4 space-y-2.5">
                {items.map((i) => (
                    <li key={i.key} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-xs" style={{ background: STATUS_COLOR[i.key] }} aria-hidden="true" />
                            {i.label}
                        </span>
                        <span className="tabular-nums">
                            <span className="font-semibold">{i.value}</span>
                            <span className="text-muted ml-2 inline-block w-10 text-right">{Math.round((i.value / total) * 100)}%</span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export const axisMoney = (v) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${v}`);
export { money, moneyWhole };
