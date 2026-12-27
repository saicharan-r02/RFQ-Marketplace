import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ORIGIN } from '../helpers.js';

let s;
before(async () => {
    s = await startServer();
});
after(() => s.close());

test('security headers are set, and the server does not announce itself', async () => {
    const res = await s.api('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('CORS: the web app origin is allowed, others get no permission', async () => {
    const good = await s.api('GET', '/api/health', { headers: { Origin: ORIGIN } });
    assert.equal(good.headers.get('access-control-allow-origin'), ORIGIN);
    const evil = await s.api('GET', '/api/health', { headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.status, 200);
    assert.equal(evil.headers.get('access-control-allow-origin'), null);

    const preflight = await s.api('OPTIONS', '/api/rfqs', {
        headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
});

test('health and readiness answer without signing in', async () => {
    assert.deepEqual((await s.api('GET', '/healthz')).body, { status: 'ok' });
    const ready = await s.api('GET', '/readyz');
    assert.equal(ready.status, 200);
    assert.deepEqual(ready.body, { status: 'ready' });
});

test('malformed and oversized bodies get clean errors', async () => {
    const bad = await s.api('POST', '/api/auth/login', { raw: '{"email": ', headers: { 'Content-Type': 'application/json' } });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.code, 'bad_request');
    const big = await s.api('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'x'.repeat(80_000) } });
    assert.equal(big.status, 413);
});

test('unknown routes return the standard error shape', async () => {
    const res = await s.api('GET', '/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'not_found');
});

test('SQL-looking input is just text', async () => {
    const res = await s.api('GET', `/api/rfqs?search=${encodeURIComponent("'; DROP TABLE \"User\"; --")}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.rfqs.length, 0);
    assert.ok((await s.prisma.user.count()) >= 0);
});

test('a database outage is a 503 that leaks nothing', async () => {
    const down = Object.assign(new Error('Server has closed the connection. (host=ep-secret-123.neon.tech)'), { code: 'P1017' });
    const fake = {
        prisma: { user: { findUnique: async () => { throw down; } }, $queryRaw: async () => { throw down; } },
        ping: async () => { throw down; },
        close: async () => {},
    };
    const broken = await startServer({ db: fake });
    try {
        const login = await broken.api('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'whatever1' } });
        assert.equal(login.status, 503);
        assert.equal(login.body.code, 'unavailable');
        assert.ok(!JSON.stringify(login.body).includes('neon'));
        assert.ok(login.headers.get('retry-after'));
        assert.equal((await broken.api('GET', '/readyz')).status, 503);
        assert.equal((await broken.api('GET', '/healthz')).status, 200);
    } finally {
        await broken.close().catch(() => {});
    }
});

test('an unexpected error returns a generic 500 with a request id', async () => {
    const fake = {
        prisma: { user: { findUnique: async () => { throw new TypeError('secret internal detail'); } }, $queryRaw: async () => [] },
        ping: async () => {},
        close: async () => {},
    };
    const broken = await startServer({ db: fake });
    try {
        const res = await broken.api('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'whatever1' } });
        assert.equal(res.status, 500);
        assert.equal(res.body.code, 'internal_error');
        assert.ok(!JSON.stringify(res.body).includes('secret internal detail'));
        assert.ok(res.body.requestId);
    } finally {
        await broken.close().catch(() => {});
    }
});
