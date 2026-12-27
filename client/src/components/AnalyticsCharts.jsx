import { useMemo } from 'react';
import { ResponsiveBar } from '@nivo/bar';
import { ChartPanel, COLORS, DataTable, StatusMix, Tip, axisMoney, nivoTheme, moneyWhole } from './chartKit';
import { weeklyCounts } from '../lib/format';

const WEEKS = 12;
const weekLabels = () => {
    const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
    return Array.from({ length: WEEKS }, (_, i) => fmt.format(new Date(Date.now() - (WEEKS - 1 - i) * 7 * 86400000)));
};
const trim = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export default function AnalyticsCharts({ rfqs = [] }) {
    const { categories, statuses, weekly } = useMemo(() => {
        const byCat = new Map();
        for (const r of rfqs) {
            const row = byCat.get(r.category) || { category: r.category, budget: 0, count: 0 };
            row.budget += Number(r.targetBudget || 0);
            row.count += 1;
            byCat.set(r.category, row);
        }
        const categories = [...byCat.values()].sort((a, b) => b.budget - a.budget || b.count - a.count).slice(0, 6).reverse();
        const statuses = ['OPEN', 'AWARDED', 'CLOSED'].map((key) => ({
            key,
            label: { OPEN: 'Open', AWARDED: 'Awarded', CLOSED: 'Closed' }[key],
            value: rfqs.filter((r) => r.status === key).length,
        }));
        const labels = weekLabels();
        const counts = weeklyCounts(rfqs, 'createdAt', WEEKS);
        return { categories, statuses, weekly: counts.map((value, i) => ({ week: labels[i], RFQs: value })) };
    }, [rfqs]);

    const hasBudgets = categories.some((c) => c.budget > 0);
    const catKey = hasBudgets ? 'budget' : 'count';
    const topCat = [...categories].reverse()[0];

    return (
        <section aria-labelledby="insights-title" className="space-y-4">
            <h2 id="insights-title" className="text-lg">Insights</h2>
            <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-5">
                <ChartPanel
                    title={hasBudgets ? 'Target budget by category' : 'RFQs by category'}
                    note={hasBudgets ? 'Sum of target budgets across your RFQs' : 'Number of RFQs per category'}
                    summary={`${hasBudgets ? 'Target budget' : 'RFQ count'} by category. Largest: ${topCat?.category}.`}
                    height={Math.max(180, categories.length * 46 + 40)}
                    table={<DataTable caption="Target budget and count by category" columns={['Category', 'Target budget', 'RFQs']} rows={categories.map((c) => [c.category, c.budget, c.count])} />}
                >
                    <ResponsiveBar
                        data={categories}
                        keys={[catKey]}
                        indexBy="category"
                        layout="horizontal"
                        margin={{ top: 4, right: 24, bottom: 28, left: 118 }}
                        padding={0.38}
                        colors={[COLORS.brand]}
                        borderRadius={2}
                        theme={nivoTheme}
                        enableGridY={false}
                        axisLeft={{ tickSize: 0, tickPadding: 10, format: (v) => trim(String(v), 16) }}
                        axisBottom={{ tickSize: 0, tickPadding: 8, tickValues: 4, format: hasBudgets ? axisMoney : (v) => v }}
                        enableLabel={false}
                        animate={false}
                        tooltip={({ data }) => <Tip title={data.category} rows={[['Target budget', moneyWhole(data.budget)], ['RFQs', data.count]]} />}
                    />
                </ChartPanel>

                <section className="panel">
                    <div className="panel-head"><h3 className="panel-title">Status mix</h3></div>
                    <div className="panel-body"><StatusMix items={statuses} /></div>
                </section>
            </div>

            <ChartPanel
                title="RFQs posted per week"
                note={`Last ${WEEKS} weeks`}
                summary={`RFQs posted per week over the last ${WEEKS} weeks.`}
                height={200}
                table={<DataTable caption="RFQs posted per week" columns={['Week of', 'RFQs']} rows={weekly.map((w) => [w.week, w.RFQs])} />}
            >
                <ResponsiveBar
                    data={weekly}
                    keys={['RFQs']}
                    indexBy="week"
                    margin={{ top: 8, right: 8, bottom: 30, left: 30 }}
                    padding={0.35}
                    colors={[COLORS.brandSoft]}
                    borderRadius={2}
                    theme={nivoTheme}
                    axisLeft={{ tickSize: 0, tickPadding: 8, tickValues: 3, format: (v) => (Number.isInteger(v) ? v : '') }}
                    axisBottom={{ tickSize: 0, tickPadding: 8, tickValues: weekly.filter((_, i) => i % 2 === 0).map((w) => w.week) }}
                    enableLabel={false}
                    animate={false}
                    tooltip={({ data }) => <Tip title={`Week of ${data.week}`} rows={[['RFQs posted', data.RFQs]]} />}
                />
            </ChartPanel>
        </section>
    );
}
