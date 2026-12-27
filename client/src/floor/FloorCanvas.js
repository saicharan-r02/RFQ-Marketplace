// The bidding floor, drawn on a canvas.
//
//   tower height   = price (stacked in round-number slabs)
//   truck position = delivery time (nearer your dock = sooner)
//   gold plane     = the buyer's target budget
//
// It only draws. Ordering is decided by the caller (see rank.js), and every
// figure shown here is also available as text next to the canvas.

import { floorCeiling, slabValue, vsTarget } from './rank.js';
import { money, moneyWhole } from '../lib/format.js';

const FONT = '"Archivo Variable", ui-sans-serif, system-ui, sans-serif';
const INK = '#10154a';
const GOLD = '#ffd23f';
const TANG = '#ff7a30';
const MINT = '#45dfa0';
const CORAL = '#ff6b5e';

const SLAB_GAP = 70; // ms between slabs landing
const FALL = 460;
const MOVE = 750;
const DRIVE = 900;
const STAMP = 420;
const FLAG = 5000;

const CREAM = { front: '#f4efe2', side: '#c3bca6', top: '#fffdf5' };
const LEAD = { front: GOLD, side: '#d3a500', top: '#ffe58a' };
const WON = { front: MINT, side: '#22a874', top: '#a5f2cf' };
const OVER = { front: CORAL, side: '#c94438', top: '#ffa49a' };
const GHOST = { front: 'rgba(255,255,255,0.14)', side: 'rgba(255,255,255,0.07)', top: 'rgba(255,255,255,0.22)' };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, p) => a + (b - a) * p;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeOut = (p) => 1 - (1 - p) ** 3;
// Falls, lands, gives one small bounce.
const thud = (p) => (p < 0.72 ? (p / 0.72) ** 2 : 1 - Math.sin(((p - 0.72) / 0.28) * Math.PI) * 0.045);

export default class FloorCanvas {
    constructor(canvas, { onSelect, reducedMotion = false } = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.onSelect = onSelect;
        this.reduced = reducedMotion;
        this.nodes = new Map();
        this.order = [];
        this.target = null;
        this.selected = null;
        this.hover = null;
        this.viewW = 600;
        this.W = 600;
        this.H = 480;
        this.seen = false;
        this.frame = 0;
        this.tick = this.tick.bind(this);
        this.onClick = this.onClick.bind(this);
        this.onMove = this.onMove.bind(this);
        this.onLeave = this.onLeave.bind(this);
        canvas.addEventListener('click', this.onClick);
        canvas.addEventListener('pointermove', this.onMove);
        canvas.addEventListener('pointerleave', this.onLeave);
        // Canvas text does not re-draw by itself when the web font arrives.
        document.fonts?.ready.then(() => this.wake());
    }

    destroy() {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.destroyed = true;
        this.canvas.removeEventListener('click', this.onClick);
        this.canvas.removeEventListener('pointermove', this.onMove);
        this.canvas.removeEventListener('pointerleave', this.onLeave);
    }

    resize(width, height) {
        if (!width) return;
        this.viewW = Math.floor(width);
        this.H = height;
        this.layout(false);
        this.wake();
    }

    /** bids: [{ id, name, price, days, status, sealed, mine }] in the order to stand in. */
    setData({ bids, target, selectedId }) {
        const now = performance.now();
        const ids = new Set(bids.map((b) => b.id));
        for (const id of this.nodes.keys()) if (!ids.has(id)) this.nodes.delete(id);

        bids.forEach((b, i) => {
            let n = this.nodes.get(b.id);
            if (!n) {
                const born = this.reduced ? -1e9 : now + (this.seen ? 0 : i * 140);
                n = { born, x: null, shown: b.price, shownDays: b.days, flagUntil: this.seen && !b.sealed && !b.mine ? now + FLAG : 0 };
                this.nodes.set(b.id, n);
            } else if (n.data.status !== 'ACCEPTED' && b.status === 'ACCEPTED') {
                n.stampAt = now;
            }
            if (n.data && n.data.price == null && b.price != null) n.shown = 0;
            n.data = b;
        });
        this.order = bids.map((b) => b.id);
        this.target = target || null;
        this.selected = selectedId ?? null;
        this.seen = true;
        this.layout(true);
        this.wake();
    }

    layout(animate) {
        const n = Math.max(1, this.order.length);
        const minLane = this.viewW < 560 ? 88 : 132;
        this.lane = clamp(this.viewW / n, minLane, 200);
        this.W = Math.max(this.viewW, Math.floor(n * this.lane));
        const start = (this.W - n * this.lane) / 2;
        const now = performance.now();
        this.order.forEach((id, i) => {
            const node = this.nodes.get(id);
            const tx = start + (i + 0.5) * this.lane;
            if (node.x == null || !animate || this.reduced) {
                node.x = tx;
                node.tx = tx;
                node.moveAt = 0;
            } else if (Math.abs(tx - node.tx) > 0.5) {
                node.fromX = node.x;
                node.tx = tx;
                node.moveAt = now;
            }
        });

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const c = this.canvas;
        if (c.width !== Math.round(this.W * dpr) || c.height !== Math.round(this.H * dpr)) {
            c.width = Math.round(this.W * dpr);
            c.height = Math.round(this.H * dpr);
            c.style.width = `${this.W}px`;
            c.style.height = `${this.H}px`;
        }
        this.dpr = dpr;
        this.baseY = Math.round(this.H * 0.62);
        this.dockY = this.H - 50;
        this.maxH = this.baseY - 96;
    }

    /** Centre of a bid's tower, for scrolling it into view. */
    positionOf(id) {
        return this.nodes.get(id)?.tx ?? null;
    }

    wake() {
        if (!this.frame && !this.destroyed) this.frame = requestAnimationFrame(this.tick);
    }

    tick() {
        this.frame = 0;
        if (this.draw(performance.now()) && !this.destroyed) this.wake();
    }

    // The floor widens slightly towards the viewer.
    spread(x, y) {
        const p = (y - this.baseY) / (this.dockY - this.baseY);
        return this.W / 2 + (x - this.W / 2) * (1 + 0.05 * p);
    }

    nodeAt(clientX, clientY) {
        const r = this.canvas.getBoundingClientRect();
        const x = clientX - r.left;
        const y = clientY - r.top;
        for (const id of this.order) {
            const node = this.nodes.get(id);
            if (!node.data.sealed && Math.abs(x - this.spread(node.x, y)) <= this.lane / 2) return id;
        }
        return null;
    }

    onClick(e) {
        const id = this.nodeAt(e.clientX, e.clientY);
        if (id != null) this.onSelect?.(id);
    }

    onMove(e) {
        const id = this.nodeAt(e.clientX, e.clientY);
        this.canvas.style.cursor = id != null && this.onSelect ? 'pointer' : 'default';
        if (id !== this.hover) {
            this.hover = id;
            this.wake();
        }
    }

    onLeave() {
        this.hover = null;
        this.wake();
    }

    text(str, x, y, { size = 12, weight = 600, color = '#fff', stretch = 100, align = 'center', max } = {}) {
        const c = this.ctx;
        c.font = `${weight} ${size}px ${FONT}`;
        if ('fontStretch' in c) c.fontStretch = stretch >= 115 ? 'expanded' : stretch <= 80 ? 'condensed' : 'normal';
        let out = String(str);
        if (max && c.measureText(out).width > max) {
            while (out.length > 1 && c.measureText(`${out}…`).width > max) out = out.slice(0, -1);
            out = `${out.trimEnd()}…`;
        }
        c.textAlign = align;
        c.textBaseline = 'alphabetic';
        c.fillStyle = color;
        c.fillText(out, x, y);
        return c.measureText(out).width;
    }

    quad(points, fill, stroke) {
        const c = this.ctx;
        c.beginPath();
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        if (fill) {
            c.fillStyle = fill;
            c.fill();
        }
        if (stroke) {
            c.strokeStyle = stroke;
            c.stroke();
        }
    }

    block(x, w, depth, bottom, top, tone, lid) {
        const l = x - w / 2;
        const r = x + w / 2;
        const up = depth * 0.62;
        this.quad([[l, top], [r, top], [r, bottom], [l, bottom]], tone.front);
        this.quad([[r, top], [r + depth, top - up], [r + depth, bottom - up], [r, bottom]], tone.side);
        if (lid) this.quad([[l, top], [l + depth, top - up], [r + depth, top - up], [r, top]], tone.top);
    }

    draw(now) {
        const c = this.ctx;
        const { W, H, baseY, dockY, maxH } = this;
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.clearRect(0, 0, W, H);
        let busy = false;

        const nodes = this.order.map((id) => this.nodes.get(id));
        const priced = nodes.map((n) => n.data).filter((d) => !d.sealed && d.price > 0);
        const ceiling = floorCeiling(priced, this.target);
        const slab = slabValue(ceiling);
        const scale = maxH / ceiling;
        const maxDays = Math.max(1, ...priced.map((d) => d.days || 0));
        const winner = priced.some((d) => d.status === 'ACCEPTED');

        // Positions first, so lanes and towers move together.
        for (const n of nodes) {
            n.hop = 0;
            if (n.moveAt) {
                const p = clamp((now - n.moveAt) / MOVE, 0, 1);
                n.x = lerp(n.fromX, n.tx, easeInOut(p));
                n.hop = -Math.sin(p * Math.PI) * 26;
                if (p < 1) busy = true;
                else n.moveAt = 0;
            }
            if (n.data.price != null) {
                const gap = n.data.price - n.shown;
                if (this.reduced || Math.abs(gap) * scale < 0.4) n.shown = n.data.price;
                else {
                    n.shown += gap * 0.18;
                    busy = true;
                }
            }
        }

        // Lanes and dock.
        c.lineWidth = 1;
        for (const n of nodes) {
            const half = this.lane / 2 - 3;
            const pts = [
                [n.x - half, baseY],
                [n.x + half, baseY],
                [this.spread(n.x + half, dockY), dockY],
                [this.spread(n.x - half, dockY), dockY],
            ];
            const picked = n.data.id === this.selected;
            const fill = picked ? 'rgba(255,122,48,0.28)' : n.data.id === this.hover ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.045)';
            this.quad(pts, fill, picked ? TANG : 'rgba(255,255,255,0.14)');
        }
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.beginPath();
        c.moveTo(0, baseY + 0.5);
        c.lineTo(W, baseY + 0.5);
        c.stroke();
        c.save();
        c.beginPath();
        c.rect(0, dockY, W, 9);
        c.clip();
        c.fillStyle = INK;
        c.fillRect(0, dockY, W, 9);
        for (let x = -20; x < W + 20; x += 18) this.quad([[x, dockY + 9], [x + 9, dockY], [x + 18, dockY], [x + 9, dockY + 9]], GOLD);
        c.restore();

        // Towers.
        const bw = Math.min(this.lane * 0.56, 96);
        const depth = Math.min(18, bw * 0.24);
        const labels = [];
        nodes.forEach((n, i) => {
            const d = n.data;
            const x = n.x;
            const base = baseY + n.hop;
            if (d.sealed) {
                this.sealed(n, x, base, bw, depth, now);
                if (now - n.born < FALL) busy = true;
                return;
            }
            if (d.price == null) {
                c.save();
                c.setLineDash([6, 5]);
                c.strokeStyle = GOLD;
                c.lineWidth = 2;
                const h = maxH * 0.4;
                c.strokeRect(x - bw / 2, base - h, bw, h);
                c.restore();
                this.text('?', x, base - h / 2 + 12, { size: 34, weight: 850, color: GOLD, stretch: 122 });
                labels.push({ n, x, top: base - h, empty: true });
                return;
            }

            const out = d.status === 'REJECTED';
            const lead = !winner && d.status === 'PENDING' && i === 0 && !d.mine;
            const tone = out ? GHOST : d.status === 'ACCEPTED' ? WON : lead || d.mine ? LEAD : CREAM;
            const count = Math.max(1, Math.ceil(n.shown / slab - 1e-9));
            let landed = base;
            for (let k = 0; k < count; k += 1) {
                const age = now - n.born - k * SLAB_GAP;
                if (age < 0) {
                    busy = true;
                    break;
                }
                const p = clamp(age / FALL, 0, 1);
                if (p < 1) busy = true;
                const drop = (1 - thud(p)) * -(base + 40);
                const from = k * slab;
                const to = Math.min((k + 1) * slab, n.shown);
                const bottom = base - from * scale + drop;
                const top = base - to * scale + drop;
                if (bottom - top < 0.5) continue;
                const last = k === count - 1;
                const gap = k === 0 ? 0 : 2;
                const limit = this.target && !out ? this.target : Infinity;
                if (from >= limit - 1e-9) this.block(x, bw, depth, bottom - gap, top, OVER, last);
                else if (to > limit) {
                    const cut = base - limit * scale + drop;
                    this.block(x, bw, depth, bottom - gap, cut, tone, false);
                    this.block(x, bw, depth, cut, top, OVER, last);
                } else this.block(x, bw, depth, bottom - gap, top, tone, last);
                landed = Math.min(landed, top - drop);
            }
            const top = base - n.shown * scale;

            if (d.id === this.selected) {
                c.strokeStyle = TANG;
                c.lineWidth = 3;
                const up = depth * 0.62;
                this.quad([[x - bw / 2, top], [x - bw / 2 + depth, top - up], [x + bw / 2 + depth, top - up], [x + bw / 2 + depth, base - up], [x + bw / 2, base], [x - bw / 2, base]], null, TANG);
                c.lineWidth = 1;
            }

            // Rank on the foot of the tower.
            if (!d.mine && base - landed > 26 && !out) {
                this.text(`#${i + 1}`, x, base - 9, { size: 15, weight: 850, color: INK, stretch: 122 });
            }
            if (d.mine && base - landed > 26) this.text('YOU', x, base - 9, { size: 13, weight: 850, color: INK, stretch: 122 });

            if (d.status === 'ACCEPTED') {
                const p = n.stampAt && !this.reduced ? clamp((now - n.stampAt) / STAMP, 0, 1) : 1;
                if (p < 1) busy = true;
                this.stamp(x + depth / 2, (top + base) / 2, p, bw);
            }
            const settled = now - n.born >= (count - 1) * SLAB_GAP + FALL * 0.7;
            if (settled) labels.push({ n, x: x + depth / 2, top, lead, out });
        });

        // The budget plane.
        if (this.target) {
            const y = Math.round(baseY - this.target * scale) + 0.5;
            const up = depth * 0.62;
            this.quad([[0, y], [W, y], [W + depth, y - up], [depth, y - up]], 'rgba(255,210,63,0.13)');
            c.save();
            c.setLineDash([9, 6]);
            c.strokeStyle = GOLD;
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(0, y);
            c.lineTo(W, y);
            c.stroke();
            c.restore();
        }

        // Price tags sit above the plane so they are never struck through.
        for (const { n, x, top, lead, out, empty } of labels) {
            const d = n.data;
            const max = this.lane - 10;
            const y = top - depth * 0.62 - 10;
            if (empty) {
                this.text('Your bid', x, y, { size: 13, weight: 800, color: GOLD });
                continue;
            }
            const diff = vsTarget(d.price, this.target);
            const price = d.price >= 100000 ? moneyWhole(d.price) : money(d.price).replace(/\.00$/, '');
            c.font = `850 ${this.lane < 130 ? 15 : 18}px ${FONT}`;
            const w = Math.min(max, Math.max(c.measureText(price).width + 18, 78));
            const h = diff ? 38 : 25;
            c.fillStyle = 'rgba(12,18,84,0.9)';
            c.fillRect(x - w / 2, y - h + 5, w, h);
            this.text(price, x, diff ? y - 13 : y - 1, {
                size: this.lane < 130 ? 15 : 18,
                weight: 850,
                color: out ? '#aab0e8' : d.status === 'ACCEPTED' ? MINT : lead ? GOLD : '#fff',
                max: w - 6,
            });
            if (diff) this.text(diff.text, x, y + 1, { size: 11, weight: 700, color: out ? '#aab0e8' : diff.over ? '#ff9c92' : '#8ff0c6', max: w - 4 });
            if (n.flagUntil > now) {
                busy = true;
                const bob = this.reduced ? 0 : Math.sin(now / 160) * 3;
                c.fillStyle = TANG;
                c.fillRect(x - 36, y - h - 17 + bob, 72, 18);
                this.text('NEW BID', x, y - h - 4 + bob, { size: 11, weight: 850, color: INK, stretch: 122 });
            }
        }

        // Trucks and names.
        const laneLen = dockY - baseY - 52;
        for (const n of nodes) {
            const d = n.data;
            const name = d.sealed ? 'Sealed bid' : d.name;
            this.text(name, this.spread(n.x, dockY), dockY + 30, {
                size: 12,
                weight: 700,
                color: d.status === 'REJECTED' || d.sealed ? '#aab0e8' : '#fff',
                max: this.lane - 10,
            });
            if (d.sealed || d.days == null || !(d.days > 0)) continue;
            const gap = d.days - n.shownDays;
            if (this.reduced || !Number.isFinite(gap) || Math.abs(gap) < 0.05) n.shownDays = d.days;
            else {
                n.shownDays += gap * 0.18;
                busy = true;
            }
            const goal = dockY - 26 - clamp(n.shownDays / maxDays, 0, 1) * laneLen;
            const lands = n.born + Math.ceil((n.shown || 0) / slab) * SLAB_GAP + FALL * 0.6;
            const p = this.reduced ? 1 : clamp((now - lands) / DRIVE, 0, 1);
            if (p < 1) busy = true;
            const y = lerp(baseY + 12, goal, easeOut(p));
            this.truck(this.spread(n.x, y), y, d.status === 'REJECTED' ? '#7f86cf' : d.status === 'ACCEPTED' ? MINT : d.mine ? GOLD : '#fff');
            this.text(`${d.days} d`, this.spread(n.x, y) + 17, y + 7, { size: 13, weight: 800, align: 'left', color: d.status === 'REJECTED' ? '#aab0e8' : '#fff' });
        }
        return busy;
    }

    // Seen from above, nose pointing down towards the dock.
    truck(x, y, color) {
        const c = this.ctx;
        c.fillStyle = 'rgba(8,12,60,0.45)';
        c.fillRect(x - 9, y - 10, 24, 32);
        c.fillStyle = color;
        c.fillRect(x - 12, y - 14, 24, 22);
        c.fillRect(x - 9, y + 10, 18, 10);
        c.fillStyle = INK;
        c.fillRect(x - 7, y + 16, 14, 2);
        c.fillRect(x - 12, y - 4, 24, 1.5);
    }

    sealed(n, x, base, bw, depth, now) {
        const c = this.ctx;
        const p = this.reduced ? 1 : clamp((now - n.born) / FALL, 0, 1);
        if (now < n.born) return;
        const h = Math.min(bw, 74);
        const y = base + (1 - thud(p)) * -(base + 40);
        this.block(x, bw * 0.86, depth, y, y - h, GHOST, true);
        c.save();
        c.beginPath();
        c.rect(x - bw * 0.43, y - h, bw * 0.86, h);
        c.clip();
        c.strokeStyle = 'rgba(255,255,255,0.2)';
        c.lineWidth = 3;
        for (let k = -h; k < bw; k += 14) {
            c.beginPath();
            c.moveTo(x - bw * 0.43 + k, y);
            c.lineTo(x - bw * 0.43 + k + h, y - h);
            c.stroke();
        }
        c.restore();
        this.text('?', x, y - h / 2 + 11, { size: 30, weight: 850, stretch: 122 });
    }

    stamp(x, y, p, bw) {
        const c = this.ctx;
        const s = lerp(2.6, 1, easeOut(p));
        c.save();
        c.translate(x, y);
        c.rotate(-0.2);
        c.scale(s, s);
        c.globalAlpha = p;
        const w = Math.max(96, bw + 18);
        c.fillStyle = INK;
        c.fillRect(-w / 2, -15, w, 30);
        c.strokeStyle = MINT;
        c.lineWidth = 2;
        c.strokeRect(-w / 2 + 3, -12, w - 6, 24);
        this.text('AWARDED', 0, 5, { size: 13, weight: 850, color: MINT, stretch: 122 });
        c.restore();
    }
}
