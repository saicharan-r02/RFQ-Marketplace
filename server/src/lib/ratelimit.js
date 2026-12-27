/**
 * Fixed-window counter per key, held in memory. Good for a single instance.
 * With several instances each one counts separately, so the real limit is
 * roughly max x instances; use a shared store (Redis) if that matters.
 */
export class RateLimiter {
    constructor({ windowMs, max, maxKeys = 10000, now = Date.now }) {
        this.windowMs = windowMs;
        this.max = max;
        this.maxKeys = maxKeys;
        this.now = now;
        this.buckets = new Map();
    }

    hit(key) {
        const now = this.now();
        let bucket = this.buckets.get(key);
        if (!bucket || bucket.resetAt <= now) {
            if (!bucket && this.buckets.size >= this.maxKeys) this.#makeRoom(now);
            bucket = { count: 0, resetAt: now + this.windowMs };
            this.buckets.set(key, bucket);
        }
        bucket.count += 1;
        return {
            allowed: bucket.count <= this.max,
            limit: this.max,
            remaining: Math.max(0, this.max - bucket.count),
            resetSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        };
    }

    #makeRoom(now) {
        for (const [key, bucket] of this.buckets) {
            if (bucket.resetAt <= now) this.buckets.delete(key);
        }
        // Still full: drop the oldest keys (Map keeps insertion order).
        while (this.buckets.size >= this.maxKeys) {
            this.buckets.delete(this.buckets.keys().next().value);
        }
    }
}
