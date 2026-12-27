import { useEffect, useRef } from 'react';
import FloorCanvas from '../floor/FloorCanvas';
import { slabValue, floorCeiling } from '../floor/rank';
import { moneyWhole } from '../lib/format';

/**
 * React wrapper for the canvas. `bids` must already be in the order they
 * should stand. The canvas is a picture: give `summary` as its text
 * alternative and offer the same choices as buttons beside it.
 */
export default function Floor({ bids, target, selectedId, onSelect, height = 500, summary, children, empty, footer = true }) {
    const canvasRef = useRef(null);
    const scrollRef = useRef(null);
    const floorRef = useRef(null);
    const selectRef = useRef(onSelect);
    const interactive = !!onSelect;

    useEffect(() => {
        selectRef.current = onSelect;
    }, [onSelect]);

    useEffect(() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const floor = new FloorCanvas(canvasRef.current, {
            reducedMotion: reduced,
            onSelect: interactive ? (id) => selectRef.current?.(id) : undefined,
        });
        floorRef.current = floor;
        const box = scrollRef.current;
        const size = () => floor.resize(box.clientWidth, window.innerWidth < 640 ? Math.min(height, 430) : height);
        size();
        const watch = new ResizeObserver(size);
        watch.observe(box);
        return () => {
            watch.disconnect();
            floor.destroy();
            floorRef.current = null;
        };
    }, [height, interactive]);

    useEffect(() => {
        floorRef.current?.setData({ bids, target, selectedId });
    }, [bids, target, selectedId, height, interactive]);

    // Keep the chosen tower visible when the floor is wider than the screen.
    useEffect(() => {
        const x = floorRef.current?.positionOf(selectedId);
        const box = scrollRef.current;
        if (x == null || !box || box.scrollWidth <= box.clientWidth) return;
        box.scrollTo({ left: x - box.clientWidth / 2, behavior: 'smooth' });
    }, [selectedId]);

    const priced = bids.filter((b) => !b.sealed && b.price > 0);
    const slab = slabValue(floorCeiling(priced, target));

    return (
        <div className="floor">
            {children && <div className="floor-bar">{children}</div>}
            <div className="relative">
                <div className="floor-scroll" ref={scrollRef}>
                    <canvas ref={canvasRef} className="floor-canvas" role="img" aria-label={summary} />
                </div>
                {bids.length === 0 && empty && <div className="absolute inset-0 flex items-center justify-center px-6 pb-16 text-center pointer-events-none">{empty}</div>}
            </div>
            {footer && (
                <div className="floor-foot">
                    {priced.length > 0 && <span className="key"><i style={{ background: '#f4efe2' }} />1 slab = {moneyWhole(slab)}</span>}
                    {target ? (
                        <>
                            <span className="key"><i style={{ background: '#ffd23f' }} />Gold line: target budget {moneyWhole(target)}</span>
                            <span className="key"><i style={{ background: '#ff6b5e' }} />Above budget</span>
                        </>
                    ) : null}
                    <span>Truck nearer the striped dock = delivered sooner</span>
                </div>
            )}
        </div>
    );
}
