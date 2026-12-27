import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSchema, loginSchema, rfqSchema, rfqUpdateSchema, quotationSchema, rfqListQuery, parseId } from '../../src/validators/index.js';
import { RateLimiter } from '../../src/lib/ratelimit.js';

const future = () => new Date(Date.now() + 86400000).toISOString();
const errorsOf = (schema, value) => {
    const r = schema.safeParse(value);
    assert.equal(r.success, false);
    return r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
};

test('register trims, lowercases the email and refuses unknown fields', () => {
    const ok = registerSchema.parse({ email: '  Boss@Example.COM ', password: 'longenough1', name: ' Ann ', companyName: 'Acme', role: 'BUYER' });
    assert.equal(ok.email, 'boss@example.com');
    assert.equal(ok.name, 'Ann');
    assert.ok(errorsOf(registerSchema, { email: 'a@b.co', password: 'longenough1', name: 'Ann', companyName: 'Acme', role: 'ADMIN' }).some((e) => e.startsWith('role')));
    assert.ok(errorsOf(registerSchema, { email: 'a@b.co', password: 'longenough1', name: 'Ann', companyName: 'Acme', role: 'BUYER', isAdmin: true }).length > 0);
});

test('passwords: at least 8, at most 72 bytes', () => {
    const base = { email: 'a@b.co', name: 'Ann', companyName: 'Acme', role: 'BUYER' };
    assert.ok(errorsOf(registerSchema, { ...base, password: 'short' }).some((e) => e.includes('at least 8')));
    assert.ok(errorsOf(registerSchema, { ...base, password: 'x'.repeat(73) }).some((e) => e.includes('72')));
});

test('login keeps no minimum length so older accounts still work', () => {
    assert.equal(loginSchema.parse({ email: 'A@B.co', password: 'abc' }).password, 'abc');
});

test('RFQ: quantity must be a whole positive number, deadline in the future', () => {
    const body = { title: 'Flanges', description: 'Ten characters at least.', category: 'Steel', quantity: 5, unit: 'Units', deliveryLocation: 'Dallas', deadline: future() };
    assert.equal(rfqSchema.parse(body).quantity, 5);
    assert.ok(errorsOf(rfqSchema, { ...body, quantity: 1.5 }).some((e) => e.includes('whole number')));
    assert.ok(errorsOf(rfqSchema, { ...body, quantity: -2 }).length);
    assert.ok(errorsOf(rfqSchema, { ...body, deadline: '2001-01-01' }).some((e) => e.includes('future')));
    assert.ok(errorsOf(rfqSchema, { ...body, targetBudget: 0 }).length);
    assert.equal(rfqSchema.parse({ ...body, targetBudget: 10.456 }).targetBudget, 10.46);
});

test('RFQ update: partial, status limited to OPEN or CLOSED, never empty', () => {
    assert.equal(rfqUpdateSchema.parse({ status: 'CLOSED' }).status, 'CLOSED');
    assert.ok(errorsOf(rfqUpdateSchema, { status: 'AWARDED' }).length);
    assert.ok(errorsOf(rfqUpdateSchema, {}).length);
    assert.ok(errorsOf(rfqUpdateSchema, { buyerId: 9 }).length);
});

test('quotation: price is rounded to cents and must be positive', () => {
    const body = { price: 99.999, deliveryDays: 7, notes: 'Includes freight.' };
    assert.equal(quotationSchema.parse(body).price, 100);
    assert.ok(errorsOf(quotationSchema, { ...body, price: 0 }).length);
    assert.ok(errorsOf(quotationSchema, { ...body, deliveryDays: 0 }).length);
    assert.ok(errorsOf(quotationSchema, { ...body, price: '12' }).length);
    assert.equal(quotationSchema.parse({ ...body, validUntil: '' }).validUntil, null);
});

test('list query: bounded paging and a whitelist for sorting', () => {
    assert.deepEqual(
        { ...rfqListQuery.parse({}) },
        { sortBy: 'createdAt', order: 'desc', page: 1, limit: 12 },
    );
    assert.ok(errorsOf(rfqListQuery, { sortBy: 'buyer.password' }).length);
    assert.ok(errorsOf(rfqListQuery, { limit: '5000' }).length);
});

test('ids must be positive integers', () => {
    assert.equal(parseId('42'), 42);
    for (const bad of ['0', '-1', 'abc', '1.5', '99999999999']) assert.throws(() => parseId(bad), /Invalid/);
});

test('rate limiter counts per key and resets after the window', () => {
    let now = 1000;
    const rl = new RateLimiter({ windowMs: 1000, max: 2, now: () => now });
    assert.equal(rl.hit('a').allowed, true);
    assert.equal(rl.hit('a').allowed, true);
    assert.equal(rl.hit('a').allowed, false);
    assert.equal(rl.hit('b').allowed, true);
    now += 1001;
    assert.equal(rl.hit('a').allowed, true);
});

test('rate limiter never holds more keys than its cap', () => {
    const rl = new RateLimiter({ windowMs: 60000, max: 1, maxKeys: 5 });
    for (let i = 0; i < 50; i++) rl.hit(`k${i}`);
    assert.ok(rl.buckets.size <= 5);
});
