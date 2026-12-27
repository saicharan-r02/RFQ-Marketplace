import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Floor from './Floor';
import Logo from './Logo';
import { rankQuotes } from '../floor/rank';
import { money } from '../lib/format';

// An illustration of the floor with made-up suppliers, and labelled as such.
const SAMPLE = [
    { id: 1, name: 'Halden', price: 43750, deliveryDays: 10 },
    { id: 2, name: 'Corvale', price: 47900, deliveryDays: 21 },
    { id: 3, name: 'Northline', price: 41200, deliveryDays: 18 },
    { id: 4, name: 'Meridian', price: 39800, deliveryDays: 26 },
];
const TARGET = 43900;

/** Bids arrive one by one, then the floor starts again. */
function DemoFloor() {
    const [weight, setWeight] = useState(100);
    const [shown, setShown] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? SAMPLE.length : 1));
    const [paused, setPaused] = useState(false);

    useEffect(() => {
        if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const timer = setTimeout(() => setShown((n) => (n >= SAMPLE.length ? 1 : n + 1)), shown >= SAMPLE.length ? 7000 : 2200);
        return () => clearTimeout(timer);
    }, [shown, paused]);

    const bids = useMemo(
        () => rankQuotes(SAMPLE.slice(0, shown).map((q) => ({ ...q, status: 'PENDING' })), weight).map((q) => ({ ...q, days: q.deliveryDays })),
        [shown, weight],
    );
    const summary = `Example bidding floor: ${bids.map((b) => `${b.name} ${money(b.price)}, ${b.days} days`).join('; ')}.`;

    return (
        <Floor bids={bids} target={TARGET} height={430} footer={false} summary={summary}>
            <p className="font-bold text-sm mr-auto">Example bids, not real suppliers</p>
            <div className="seg" role="group" aria-label="Order the example bids by">
                <button type="button" aria-pressed={weight === 100} onClick={() => setWeight(100)}>Cheapest</button>
                <button type="button" aria-pressed={weight === 0} onClick={() => setWeight(0)}>Fastest</button>
            </div>
            <button type="button" className="text-xs font-bold underline underline-offset-4 cursor-pointer" onClick={() => setPaused(!paused)}>
                {paused ? 'Play' : 'Pause'}
            </button>
        </Floor>
    );
}

/** Sign-in and register: the floor on one side, the form on the other. */
export default function AuthLayout({ title, subtitle, children, footer }) {
    return (
        <div className="min-h-screen flex flex-col-reverse lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
            <aside className="bg-ink text-white flex flex-col justify-center gap-6 px-4 sm:px-8 xl:px-12 py-10 min-w-0" aria-label="About MarketFlow RFQ">
                <Link to="/" aria-label="MarketFlow RFQ home" className="hidden lg:block"><Logo light /></Link>
                <div className="min-w-0">
                    <h2 className="!text-white text-[clamp(2rem,1rem+3.4vw,3.75rem)] leading-[0.98] !font-black wide">Watch the bids stack up.</h2>
                    <p className="mt-4 text-[#c9cdf2] max-w-xl">
                        Post what you need. Every supplier's price lands on the floor as a tower, their delivery time as a truck. Award the one that fits.
                    </p>
                </div>
                <DemoFloor />
            </aside>

            <main id="main" className="flex flex-col justify-center px-5 sm:px-10 py-10 bg-page min-w-0">
                <div className="w-full max-w-md mx-auto">
                    <div className="lg:hidden mb-8"><Link to="/" aria-label="MarketFlow RFQ home"><Logo /></Link></div>
                    <h1 className="page-title">{title}</h1>
                    <p className="page-sub mt-1.5">{subtitle}</p>
                    <div className="mt-7">{children}</div>
                    {footer && <p className="text-sm text-muted mt-5">{footer}</p>}
                </div>
            </main>
        </div>
    );
}
