import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { ORIGIN, startServer } from '../helpers.js';

let s;
before(async () => {
    s = await startServer();
});
after(() => s.close());

const sockets = [];
after(() => sockets.forEach((c) => c.close()));

function open(token) {
    return new Promise((resolve, reject) => {
        const client = connect(s.base, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
        sockets.push(client);
        client.on('connect', () => resolve(client));
        client.on('connect_error', reject);
    });
}
const nextEvent = (client, name, ms = 3000) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no ${name} within ${ms}ms`)), ms);
        client.once(name, (data) => {
            clearTimeout(timer);
            resolve(data);
        });
    });
const silent = (client, name, ms = 400) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        client.once(name, () => {
            clearTimeout(timer);
            reject(new Error(`unexpected ${name}`));
        });
    });

test('a socket without a valid token is refused', async () => {
    await assert.rejects(open(null), /Authentication error/);
    await assert.rejects(open('not-a-token'), /Authentication error/);
});

test('suppliers hear about new RFQs; buyers do not', async () => {
    const buyer = await s.signUp('BUYER');
    const supplier = await s.signUp('SUPPLIER');
    const [buyerSocket, supplierSocket] = await Promise.all([open(buyer.token), open(supplier.token)]);

    const heard = nextEvent(supplierSocket, 'rfq_created');
    const quiet = silent(buyerSocket, 'rfq_created');
    const rfq = await s.createRfq(buyer, { title: 'Realtime flanges' });
    const event = await heard;
    assert.equal(event.rfq.id, rfq.id);
    assert.match(event.message, /Realtime flanges/);
    await quiet;
});

test('the buyer hears about a new quotation, and only the buyer who owns the RFQ', async () => {
    const buyer = await s.signUp('BUYER');
    const stranger = await s.signUp('BUYER', 'stranger');
    const supplier = await s.signUp('SUPPLIER');
    const [buyerSocket, strangerSocket] = await Promise.all([open(buyer.token), open(stranger.token)]);
    const rfq = await s.createRfq(buyer);

    const heard = nextEvent(buyerSocket, 'new_quotation');
    const quiet = silent(strangerSocket, 'new_quotation');
    await s.quote(supplier, rfq.id, { price: 5000 });
    const event = await heard;
    assert.equal(event.rfqId, rfq.id);
    assert.match(event.message, /5,000\.00/);
    await quiet;
});

test('the winner and the losing bidders each hear their own result', async () => {
    const buyer = await s.signUp('BUYER');
    const winner = await s.signUp('SUPPLIER');
    const loser = await s.signUp('SUPPLIER');
    const [winnerSocket, loserSocket] = await Promise.all([open(winner.token), open(loser.token)]);
    const rfq = await s.createRfq(buyer);
    const winningQuote = (await s.quote(winner, rfq.id)).body.data.quotation;
    await s.quote(loser, rfq.id);

    const won = nextEvent(winnerSocket, 'quotation_status_updated');
    const lost = nextEvent(loserSocket, 'quotation_status_updated');
    await s.api('PATCH', `/api/quotations/${winningQuote.id}/status`, { token: buyer.token, body: { status: 'ACCEPTED' } });
    assert.equal((await won).status, 'ACCEPTED');
    const lostEvent = await lost;
    assert.equal(lostEvent.status, 'REJECTED');
    assert.match(lostEvent.message, /awarded to another supplier/);
});

// Browsers send an Origin header on the polling transport and reject the
// response unless it names that origin. Credentials are not used (the token
// is sent in the handshake), so the server must not demand them either.
test('socket.io answers CORS for the web app origin and for no other', async () => {
    const url = `${s.base}/socket.io/?EIO=4&transport=polling`;
    const allowed = await fetch(url, { headers: { Origin: ORIGIN } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), ORIGIN);

    const other = await fetch(url, { headers: { Origin: 'https://evil.example' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
});
