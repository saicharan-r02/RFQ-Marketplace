import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { startServer, SECRET } from '../helpers.js';

let s;
before(async () => {
    s = await startServer();
});
after(() => s.close());

const body = (email, over = {}) => ({ email, password: 'CorrectHorse9', name: 'Ann Lee', companyName: 'Acme Ltd', role: 'BUYER', ...over });

test('register returns the user and a token, never the password hash', async () => {
    const res = await s.api('POST', '/api/auth/register', { body: body(`Ann@${s.prefix}.test`) });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.email, `ann@${s.prefix}.test`);
    assert.equal(res.body.data.user.role, 'BUYER');
    assert.ok(res.body.data.token);
    assert.equal('password' in res.body.data.user, false);
    assert.ok(!JSON.stringify(res.body).includes('$2'));
});

test('the stored password is a bcrypt hash', async () => {
    const email = `hash@${s.prefix}.test`;
    await s.api('POST', '/api/auth/register', { body: body(email) });
    const row = await s.prisma.user.findUnique({ where: { email } });
    assert.match(row.password, /^\$2[aby]\$\d\d\$/);
});

test('duplicate email is a 409, in any letter case', async () => {
    const email = `dup@${s.prefix}.test`;
    assert.equal((await s.api('POST', '/api/auth/register', { body: body(email) })).status, 201);
    const again = await s.api('POST', '/api/auth/register', { body: body(email.toUpperCase()) });
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'conflict');
});

test('validation errors name the field and carry a request id', async () => {
    const res = await s.api('POST', '/api/auth/register', { body: { email: 'nope', password: 'short', role: 'ADMIN' } });
    assert.equal(res.status, 422);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'validation_error');
    const fields = res.body.errors.map((e) => e.field);
    for (const f of ['email', 'password', 'name', 'companyName', 'role']) assert.ok(fields.includes(f), `missing ${f}`);
    assert.ok(res.body.requestId);
    assert.equal(res.headers.get('x-request-id'), res.body.requestId);
});

test('nobody can register with extra fields such as an id or isAdmin', async () => {
    const res = await s.api('POST', '/api/auth/register', { body: body(`extra@${s.prefix}.test`, { id: 1, isAdmin: true }) });
    assert.equal(res.status, 422);
});

test('login works, and unknown email and wrong password look the same', async () => {
    const email = `login@${s.prefix}.test`;
    await s.api('POST', '/api/auth/register', { body: body(email) });
    const ok = await s.api('POST', '/api/auth/login', { body: { email: email.toUpperCase(), password: 'CorrectHorse9' } });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.data.token);
    assert.equal(ok.body.data.user.companyName, 'Acme Ltd');

    const wrong = await s.api('POST', '/api/auth/login', { body: { email, password: 'WrongHorse99' } });
    const unknown = await s.api('POST', '/api/auth/login', { body: { email: `ghost@${s.prefix}.test`, password: 'WrongHorse99' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.message, unknown.body.message);
    assert.equal(wrong.body.code, unknown.body.code);
});

test('a token opens /auth/me; no token, junk and forged tokens do not', async () => {
    const user = await s.signUp('BUYER');
    const me = await s.api('GET', '/api/auth/me', { token: user.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.id, user.id);

    assert.equal((await s.api('GET', '/api/auth/me')).status, 401);
    assert.equal((await s.api('GET', '/api/auth/me', { token: 'junk' })).status, 401);

    const forged = jwt.sign({ sub: String(user.id), role: 'BUYER' }, 'a-different-secret-that-is-long-enough-000');
    assert.equal((await s.api('GET', '/api/auth/me', { token: forged })).status, 401);

    // alg "none" must never be accepted.
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: String(user.id), role: 'BUYER' })).toString('base64url');
    assert.equal((await s.api('GET', '/api/auth/me', { token: `${header}.${payload}.` })).status, 401);
});

test('tokens from the earlier version (id in the payload) still work, expired ones do not', async () => {
    const user = await s.signUp('SUPPLIER');
    const legacy = jwt.sign({ id: user.id, role: 'SUPPLIER' }, SECRET, { expiresIn: '1h' });
    assert.equal((await s.api('GET', '/api/auth/me', { token: legacy })).status, 200);

    const expired = jwt.sign({ sub: String(user.id), role: 'SUPPLIER' }, SECRET, { expiresIn: -10 });
    const res = await s.api('GET', '/api/auth/me', { token: expired });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'token_expired');
});

test('a token for a deleted account stops working at once', async () => {
    const user = await s.signUp('BUYER');
    await s.prisma.user.delete({ where: { id: user.id } });
    assert.equal((await s.api('GET', '/api/auth/me', { token: user.token })).status, 401);
});

test('the role comes from the database, not from the token', async () => {
    const user = await s.signUp('SUPPLIER');
    const lying = jwt.sign({ sub: String(user.id), role: 'BUYER' }, SECRET, { expiresIn: '1h' });
    const res = await s.api('POST', '/api/rfqs', { token: lying, body: s.rfqBody() });
    assert.equal(res.status, 403);
});

test('sign-in attempts are rate limited', async () => {
    const limited = await startServer({ env: { RATE_LIMIT_AUTH_PER_MINUTE: '3' } });
    try {
        const statuses = [];
        for (let i = 0; i < 5; i++) {
            statuses.push((await limited.api('POST', '/api/auth/login', { body: { email: 'x@y.co', password: 'whatever1' } })).status);
        }
        assert.deepEqual(statuses, [401, 401, 401, 429, 429]);
        const res = await limited.api('POST', '/api/auth/login', { body: { email: 'x@y.co', password: 'whatever1' } });
        assert.ok(Number(res.headers.get('retry-after')) > 0);
    } finally {
        await limited.close();
    }
});
