import crypto from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { createDb, createMigrationPool } from '../src/lib/db.js';
import { migrate } from '../src/lib/migrate.js';
import { createApp } from '../src/app.js';

export const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) throw new Error('Set TEST_DATABASE_URL to a throwaway database before running the API tests.');

export const SECRET = 'test-secret-that-is-long-enough-0123456789';
export const ORIGIN = 'http://localhost:5173';

export function testConfig(extra = {}) {
    return loadConfig({
        NODE_ENV: 'test',
        TEST_DATABASE_URL: TEST_DB,
        JWT_SECRET: SECRET,
        CLIENT_URL: ORIGIN,
        ...extra,
    });
}

/**
 * Starts the real server on a random port against the test database. Every
 * test file gets its own prefix, and cleanup deletes only that prefix's users
 * (their RFQs, quotations and notifications go with them).
 */
export async function startServer({ env = {}, db: dbOverride } = {}) {
    const config = testConfig(env);
    const db = dbOverride ?? createDb(config);
    const pool = createMigrationPool(config);
    await migrate(pool);
    await pool.end();

    const { server, realtime } = createApp({ config, db, logger: createLogger('silent') });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const prefix = `t${crypto.randomBytes(4).toString('hex')}`;
    const prisma = db.prisma;

    async function api(method, path, { body, token, headers = {}, raw } = {}) {
        const res = await fetch(base + path, {
            method,
            headers: {
                ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...headers,
            },
            body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
        });
        const text = await res.text();
        let json = null;
        try {
            json = text ? JSON.parse(text) : null;
        } catch {
            json = { raw: text };
        }
        return { status: res.status, body: json, headers: res.headers };
    }

    let counter = 0;
    async function signUp(role, name = role.toLowerCase()) {
        counter += 1;
        const email = `${name}${counter}@${prefix}.test`;
        const res = await api('POST', '/api/auth/register', {
            body: { email, password: 'CorrectHorse9', name: `Test ${name}`, companyName: `${name} Co ${counter}`, role },
        });
        if (res.status !== 201) throw new Error(`signUp failed: ${JSON.stringify(res.body)}`);
        return { ...res.body.data.user, token: res.body.data.token, email };
    }

    const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();
    const rfqBody = (over = {}) => ({
        title: 'Stainless steel flanges',
        description: 'ASTM A182 F316 weld neck flanges with mill certificates.',
        category: 'Industrial Machinery',
        quantity: 500,
        unit: 'Units',
        deliveryLocation: 'Houston, TX',
        deadline: inDays(10),
        targetBudget: 15000,
        ...over,
    });
    async function createRfq(buyer, over = {}) {
        const res = await api('POST', '/api/rfqs', { token: buyer.token, body: rfqBody(over) });
        if (res.status !== 201) throw new Error(`createRfq failed: ${JSON.stringify(res.body)}`);
        return res.body.data.rfq;
    }
    const quoteBody = (over = {}) => ({ price: 12000, deliveryDays: 10, notes: 'Factory direct pricing with inspection.', ...over });
    async function quote(supplier, rfqId, over = {}) {
        return api('POST', `/api/rfqs/${rfqId}/quotations`, { token: supplier.token, body: quoteBody(over) });
    }

    async function close() {
        if (!dbOverride) await prisma.user.deleteMany({ where: { email: { endsWith: `@${prefix}.test` } } });
        await realtime.close();
        await new Promise((resolve) => {
            server.close(() => resolve());
            server.closeAllConnections?.();
        });
        if (!dbOverride) await db.close();
    }

    return { base, config, db, prisma, api, signUp, createRfq, rfqBody, quote, quoteBody, inDays, prefix, close };
}
