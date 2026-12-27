import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../helpers.js';

let s;
let buyer;
let other;
before(async () => {
    s = await startServer();
    buyer = await s.signUp('BUYER');
    other = await s.signUp('BUYER', 'other');
});
after(() => s.close());

const decide = (user, id, status) => s.api('PATCH', `/api/quotations/${id}/status`, { token: user.token, body: { status } });

test('a supplier can quote once; price is rounded to cents', async () => {
    const supplier = await s.signUp('SUPPLIER');
    const rfq = await s.createRfq(buyer);
    const first = await s.quote(supplier, rfq.id, { price: 1234.567 });
    assert.equal(first.status, 201);
    assert.equal(first.body.data.quotation.price, 1234.57);
    assert.equal(first.body.data.quotation.status, 'PENDING');

    const second = await s.quote(supplier, rfq.id);
    assert.equal(second.status, 409);
    assert.match(second.body.message, /already submitted/);
});

test('two identical submissions at the same moment create one quotation', async () => {
    const supplier = await s.signUp('SUPPLIER');
    const rfq = await s.createRfq(buyer);
    const results = await Promise.all([s.quote(supplier, rfq.id), s.quote(supplier, rfq.id), s.quote(supplier, rfq.id)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
    assert.equal(await s.prisma.quotation.count({ where: { rfqId: rfq.id } }), 1);
});

test('who may quote, and on what', async () => {
    const supplier = await s.signUp('SUPPLIER');
    const rfq = await s.createRfq(buyer);
    assert.equal((await s.api('POST', `/api/rfqs/${rfq.id}/quotations`, { body: s.quoteBody() })).status, 401);
    assert.equal((await s.api('POST', `/api/rfqs/${rfq.id}/quotations`, { token: buyer.token, body: s.quoteBody() })).status, 403);
    assert.equal((await s.quote(supplier, 99999999)).status, 404);
    assert.equal((await s.quote(supplier, rfq.id, { price: 0 })).status, 422);
    assert.equal((await s.quote(supplier, rfq.id, { price: 'cheap' })).status, 422);
    assert.equal((await s.quote(supplier, rfq.id, { deliveryDays: 2.5 })).status, 422);
    assert.equal((await s.quote(supplier, rfq.id, { notes: '' })).status, 422);
});

test('a closed RFQ, or one past its deadline, takes no quotations', async () => {
    const supplier = await s.signUp('SUPPLIER');
    const closed = await s.createRfq(buyer);
    await s.api('PUT', `/api/rfqs/${closed.id}`, { token: buyer.token, body: { status: 'CLOSED' } });
    const res = await s.quote(supplier, closed.id);
    assert.equal(res.status, 400);
    assert.match(res.body.message, /closed/);

    const late = await s.createRfq(buyer);
    await s.prisma.rFQ.update({ where: { id: late.id }, data: { deadline: new Date(Date.now() - 60000) } });
    const expired = await s.quote(supplier, late.id);
    assert.equal(expired.status, 400);
    assert.match(expired.body.message, /expired/);
});

test('accepting a quotation awards the RFQ and closes every other pending quotation', async () => {
    const [a, b, c] = await Promise.all([s.signUp('SUPPLIER'), s.signUp('SUPPLIER'), s.signUp('SUPPLIER')]);
    const rfq = await s.createRfq(buyer);
    const qa = (await s.quote(a, rfq.id, { price: 100 })).body.data.quotation;
    const qb = (await s.quote(b, rfq.id, { price: 90 })).body.data.quotation;
    await s.quote(c, rfq.id, { price: 95 });

    const res = await decide(buyer, qa.id, 'ACCEPTED');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.quotation.status, 'ACCEPTED');
    assert.equal(res.body.data.rfq.status, 'AWARDED');
    assert.equal(res.body.data.autoRejected, 2);

    const rows = await s.prisma.quotation.findMany({ where: { rfqId: rfq.id }, orderBy: { price: 'asc' } });
    assert.deepEqual(rows.map((r) => r.status), ['REJECTED', 'REJECTED', 'ACCEPTED']);

    // A decision is final.
    assert.equal((await decide(buyer, qb.id, 'ACCEPTED')).status, 409);
    assert.equal((await decide(buyer, qa.id, 'REJECTED')).status, 409);
});

test('rejecting one quotation leaves the RFQ open for the others', async () => {
    const [a, b] = await Promise.all([s.signUp('SUPPLIER'), s.signUp('SUPPLIER')]);
    const rfq = await s.createRfq(buyer);
    const qa = (await s.quote(a, rfq.id)).body.data.quotation;
    await s.quote(b, rfq.id);
    const res = await decide(buyer, qa.id, 'REJECTED');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.rfq.status, 'OPEN');
    assert.equal((await decide(buyer, qa.id, 'ACCEPTED')).status, 409);
});

test('ten buyers clicking Accept at once award exactly one quotation', async () => {
    const suppliers = await Promise.all(Array.from({ length: 6 }, () => s.signUp('SUPPLIER')));
    const rfq = await s.createRfq(buyer);
    const quotes = [];
    for (const [i, sup] of suppliers.entries()) quotes.push((await s.quote(sup, rfq.id, { price: 100 + i })).body.data.quotation);

    const results = await Promise.all(quotes.flatMap((q) => [decide(buyer, q.id, 'ACCEPTED'), decide(buyer, q.id, 'ACCEPTED')]));
    const ok = results.filter((r) => r.status === 200);
    assert.equal(ok.length, 1, results.map((r) => r.status).join(','));
    assert.ok(results.filter((r) => r.status !== 200).every((r) => r.status === 409));

    const accepted = await s.prisma.quotation.count({ where: { rfqId: rfq.id, status: 'ACCEPTED' } });
    const pending = await s.prisma.quotation.count({ where: { rfqId: rfq.id, status: 'PENDING' } });
    assert.equal(accepted, 1);
    assert.equal(pending, 0);
    assert.equal((await s.prisma.rFQ.findUnique({ where: { id: rfq.id } })).status, 'AWARDED');
});

test('the database itself refuses a second accepted quotation', async () => {
    const [a, b] = await Promise.all([s.signUp('SUPPLIER'), s.signUp('SUPPLIER')]);
    const rfq = await s.createRfq(buyer);
    const qa = (await s.quote(a, rfq.id)).body.data.quotation;
    const qb = (await s.quote(b, rfq.id)).body.data.quotation;
    await s.prisma.quotation.update({ where: { id: qa.id }, data: { status: 'ACCEPTED' } });
    await assert.rejects(s.prisma.quotation.update({ where: { id: qb.id }, data: { status: 'ACCEPTED' } }), (err) => err.code === 'P2002');
});

test('only the buyer who owns the RFQ can decide; suppliers cannot', async () => {
    const supplier = await s.signUp('SUPPLIER');
    const rfq = await s.createRfq(buyer);
    const q = (await s.quote(supplier, rfq.id)).body.data.quotation;
    assert.equal((await decide(other, q.id, 'ACCEPTED')).status, 403);
    assert.equal((await decide(supplier, q.id, 'ACCEPTED')).status, 403);
    assert.equal((await s.api('PATCH', `/api/quotations/${q.id}/status`, { body: { status: 'ACCEPTED' } })).status, 401);
    assert.equal((await decide(buyer, 99999999, 'ACCEPTED')).status, 404);
    assert.equal((await decide(buyer, q.id, 'PENDING')).status, 422);
    assert.equal((await decide(buyer, q.id, 'whatever')).status, 422);
    assert.equal((await s.prisma.quotation.findUnique({ where: { id: q.id } })).status, 'PENDING');
});

test('a supplier sees their own quotations with the RFQ and buyer', async () => {
    const supplier = await s.signUp('SUPPLIER');
    const rfq = await s.createRfq(buyer);
    await s.quote(supplier, rfq.id);
    const res = await s.api('GET', '/api/quotations/my-quotes', { token: supplier.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.quotations.length, 1);
    assert.equal(res.body.data.quotations[0].rfq.title, rfq.title);
    assert.equal(res.body.data.quotations[0].rfq.buyer.companyName, buyer.companyName);
    assert.equal((await s.api('GET', '/api/quotations/my-quotes', { token: buyer.token })).status, 403);
});
