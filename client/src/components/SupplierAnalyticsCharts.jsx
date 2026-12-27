import { useMemo } from 'react';
import { ResponsiveBar } from '@nivo/bar';
import { ChartPanel, COLORS, DataTable, StatusMix, Tip, axisMoney, nivoTheme, money } from './chartKit';

const trim = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export default function SupplierAnalyticsCharts({ quotes = [] }) {
    const { statuses, compare } = useMemo(() => {
        const statuses = ['ACCEPTED', 'PENDING', 'REJECTED'].map((key) => ({
            key,
            label: { ACCEPTED: 'Won', PENDING: 'Waiting for a decision', REJECTED: 'Not selected' }[key],
            value: quotes.filter((q) => q.status === key).length,
        }));
        // Newest first from the API; show the six most recent, oldest at the top.
        const compare = quotes
            .filter((q) => q.rfq && Number(q.rfq.targetBudget) > 0)
            .slice(0, 6)
            .reverse()
            .map((q) => ({
                rfq: q.rfq.title,
                'Your quotation': Number(q.price),
                'Buyer target': Number(q.rfq.targetBudget),
            }));
        return { statuses, compare };
    }, [quotes]);

    return (
        <section aria-labelledby="perf-title" className="space-y-4">
            <h2 id="perf-title" className="text-lg">Bid performance</h2>
            <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-5">
                <ChartPanel
                    title="Your price against the buyer's target"
                    note="Your six most recent quotations on RFQs that state a budget"
                    summary="Grouped bars comparing your quotation price to the buyer's target budget for recent RFQs."
                    height={Math.max(200, compare.length * 70 + 70)}
                    table={<DataTable caption="Your quotation price and buyer target" columns={['RFQ', 'Your quotation', 'Buyer target']} rows={compare.map((c) => [c.rfq, c['Your quotation'], c['Buyer target']])} />}
                >
                    {compare.length === 0 ? (
                        <p className="text-sm text-muted">None of your RFQs state a target budget yet, so there is nothing to compare.</p>
                    ) : (
                        <ResponsiveBar
                            data={compare}
                            keys={['Your quotation', 'Buyer target']}
                            indexBy="rfq"
                            layout="horizontal"
                            groupMode="grouped"
                            margin={{ top: 4, right: 24, bottom: 62, left: 130 }}
                            padding={0.3}
                            innerPadding={3}
                            colors={[COLORS.brand, '#f0b400']}
                            borderRadius={2}
                            theme={nivoTheme}
                            enableGridY={false}
                            axisLeft={{ tickSize: 0, tickPadding: 10, format: (v) => trim(String(v), 18) }}
                            axisBottom={{ tickSize: 0, tickPadding: 8, tickValues: 4, format: axisMoney }}
                            enableLabel={false}
                            animate={false}
                            legends={[{ dataFrom: 'keys', anchor: 'bottom-left', direction: 'row', translateY: 56, translateX: -130, itemWidth: 130, itemHeight: 18, symbolSize: 10, symbolShape: 'square' }]}
                            tooltip={({ id, value, indexValue }) => <Tip title={indexValue} rows={[[id, money(value)]]} />}
                        />
                    )}
                </ChartPanel>

                <section className="panel">
                    <div className="panel-head"><h3 className="panel-title">Outcome of your quotations</h3></div>
                    <div className="panel-body"><StatusMix items={statuses} /></div>
                </section>
            </div>
        </section>
    );
}
