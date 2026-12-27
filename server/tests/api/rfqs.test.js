import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../helpers.js';

let s;
let buyer;
let other;
let supplier;
before(async () => {
    s = await startServer();
    buyer = await s.signUp('BUYER');
    other = await s.signUp('BUYER', 'other');
    supplier = await s.signUp('SUPPLIER');
});
after(() => s.close());

test('only buyers can create RFQs', async () => {
    assert.equal((await s.api('POST', '/api/rfqs', { body: s.rfqBody() })).status, 401);
    assert.equal((await s.api('POST', '/api/rfqs', { token: supplier.token, body: s.rfqBody() })).status, 403);
    const rfq = await s.createRfq(buyer);
    assert.equal(rfq.status, 'OPEN');
    assert.equal(rfq.buyerId, buyer.id);
});

test('the buyer id and status in the body are not trusted', async () => {
    const res = await s.api('POST', '/api/rfqs', { token: buyer.token, body: s.rfqBody({ buyerId: other.id, status: 'AWARDED' }) });
    assert.equal(res.status, 422);
});

test('bad RFQ input is refused with field errors', async () => {
    const res = await s.api('POST', '/api/rfqs', {
        token: buyer.token,
        body: s.rfqBody({ title: 'x', quantity: -5, deadline: '2001-01-01', targetBudget: 0 }),
    });
    assert.equal(res.status, 422);
    const fields = res.body.errors.map((e) => e.field).sort();
    assert.deepEqual(fields, ['deadline', 'quantity', 'targetBudget', 'title']);
});

test('the public list pages, searches without regard to case, and sorts on a whitelist', async () => {
    const tag = `Zork${s.prefix}`;
    for (let i = 1; i <= 5; i++) await s.createRfq(buyer, { title: `${tag} item ${i}`, quantity: i * 10 });

    const page1 = await s.api('GET', `/api/rfqs?search=${tag.toLowerCase()}&limit=2&sortBy=quantity&order=asc`);
    assert.equal(page1.status, 200);
    assert.equal(page1.body.data.pagination.total, 5);
    assert.equal(page1.body.data.pagination.totalPages, 3);
    assert.deepEqual(page1.body.data.rfqs.map((r) => r.quantity), [10, 20]);

    const page3 = await s.api('GET', `/api/rfqs?search=${tag}&limit=2&sortBy=quantity&order=asc&page=3`);
    assert.deepEqual(page3.body.data.rfqs.map((r) => r.quantity), [50]);

    for (const bad of ['sortBy=buyer', 'sortBy=password', 'limit=5000', 'page=0', 'status=WHATEVER']) {
        assert.equal((await s.api('GET', `/api/rfqs?${bad}`)).status, 422, bad);
    }
});

test('anonymous visitors do not get the buyer contact details; signed-in users do', async () => {
    const rfq = await s.createRfq(buyer);
    const anon = await s.api('GET', `/api/rfqs/${rfq.id}`);
    assert.equal(anon.status, 200);
    assert.equal(anon.body.data.rfq.buyer.companyName, buyer.companyName);
    assert.equal('email' in anon.body.data.rfq.buyer, false);
    assert.equal('phone' in anon.body.data.rfq.buyer, false);
    assert.deepEqual(anon.body.data.quotations, []);

    const signedIn = await s.api('GET', `/api/rfqs/${rfq.id}`, { token: supplier.token });
    assert.equal(signedIn.body.data.rfq.buyer.email, buyer.email);
});

test('quotations are visible to the RFQ owner only', async () => {
    const rfq = await s.createRfq(buyer);
    await s.quote(supplier, rfq.id);
    const ownerView = await s.api('GET', `/api/rfqs/${rfq.id}`, { token: buyer.token });
    assert.equal(ownerView.body.data.quotations.length, 1);
    const otherView = await s.api('GET', `/api/rfqs/${rfq.id}`, { token: other.token });
    assert.equal(otherView.body.data.quotations.length, 0);
    const supplierView = await s.api('GET', `/api/rfqs/${rfq.id}`, { token: supplier.token });
    assert.equal(supplierView.body.data.quotations.length, 0);
    assert.equal(supplierView.body.data.myQuotation.price, 12000);
});

test('a supplier sees their own bid marker on the list', async () => {
    const rfq = await s.createRfq(buyer, { title: `Marked ${s.prefix}` });
    await s.quote(supplier, rfq.id);
    const res = await s.api('GET', `/api/rfqs?search=${encodeURIComponent(`Marked ${s.prefix}`)}`, { token: supplier.token });
    assert.equal(res.body.data.rfqs[0].myQuotation.status, 'PENDING');
    assert.equal(res.body.data.rfqs[0]._count.quotations, 1);
});

test('unknown and malformed ids', async () => {
    assert.equal((await s.api('GET', '/api/rfqs/99999999')).status, 404);
    assert.equal((await s.api('GET', '/api/rfqs/abc')).status, 400);
    assert.equal((await s.api('GET', '/api/rfqs/1;DROP TABLE')).status, 400);
});

test('only the owner can edit or delete, and AWARDED cannot be set by hand', async () => {
    const rfq = await s.createRfq(buyer);
    assert.equal((await s.api('PUT', `/api/rfqs/${rfq.id}`, { token: other.token, body: { title: 'Hijacked' } })).status, 403);
    assert.equal((await s.api('DELETE', `/api/rfqs/${rfq.id}`, { token: other.token })).status, 403);
    assert.equal((await s.api('PUT', `/api/rfqs/${rfq.id}`, { token: buyer.token, body: { status: 'AWARDED' } })).status, 422);
    assert.equal((await s.api('PUT', `/api/rfqs/${rfq.id}`, { token: buyer.token, body: {} })).status, 422);

    const edited = await s.api('PUT', `/api/rfqs/${rfq.id}`, { token: buyer.token, body: { title: 'Better title', status: 'CLOSED' } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.data.rfq.title, 'Better title');
    assert.equal(edited.body.data.rfq.status, 'CLOSED');
    assert.equal((await s.api('DELETE', `/api/rfqs/${rfq.id}`, { token: buyer.token })).status, 200);
    assert.equal((await s.api('GET', `/api/rfqs/${rfq.id}`)).status, 404);
});

test('an awarded RFQ can be neither edited nor deleted', async () => {
    const rfq = await s.createRfq(buyer);
    const q = (await s.quote(supplier, rfq.id)).body.data.quotation;
    assert.equal((await s.api('PATCH', `/api/quotations/${q.id}/status`, { token: buyer.token, body: { status: 'ACCEPTED' } })).status, 200);
    const edit = await s.api('PUT', `/api/rfqs/${rfq.id}`, { token: buyer.token, body: { title: 'Changed after award' } });
    assert.equal(edit.status, 409);
    const del = await s.api('DELETE', `/api/rfqs/${rfq.id}`, { token: buyer.token });
    assert.equal(del.status, 409);
});

test('my-rfqs lists only my own, with quotation counts', async () => {
    const mine = await s.createRfq(other, { title: `Mine ${s.prefix}` });
    await s.quote(supplier, mine.id);
    const res = await s.api('GET', '/api/rfqs/buyer/my-rfqs', { token: other.token });
    assert.equal(res.status, 200);
    assert.ok(res.body.data.rfqs.every((r) => r.buyerId === other.id));
    assert.equal(res.body.data.rfqs.find((r) => r.id === mine.id)._count.quotations, 1);
    assert.equal((await s.api('GET', '/api/rfqs/buyer/my-rfqs', { token: supplier.token })).status, 403);
});
