import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { TEST_DB, startServer } from '../helpers.js';
import { connectionOptions } from '../../src/lib/db.js';
import { migrate, listMigrations } from '../../src/lib/migrate.js';

const REAL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');
const SCHEMA = `mig_${Date.now().toString(36)}`;
let admin;

// A scratch schema, so this test can build the "old" database from nothing
// without touching the tables the other tests use.
function poolFor(schema) {
    const opts = connectionOptions({ url: TEST_DB, ssl: 'disable' });
    return new pg.Pool({ ...opts, max: 1, options: `-c search_path=${schema}` });
}

before(async () => {
    admin = new pg.Pool({ ...connectionOptions({ url: TEST_DB, ssl: 'disable' }), max: 1 });
    await admin.query(`CREATE SCHEMA "${SCHEMA}"`);
});
after(async () => {
    await admin.query(`DROP SCHEMA "${SCHEMA}" CASCADE`);
    await admin.end();
});

test('migration files are numbered without gaps', async () => {
    const files = await listMigrations();
    assert.deepEqual(files.map((f) => f.version), files.map((_, i) => i + 1));
});

test('upgrading a database that already has the old schema and awkward data', async () => {
    const pool = poolFor(SCHEMA);
    try {
        // Build the schema as the earlier version had it (baseline only).
        const only001 = await fs.mkdtemp(path.join(os.tmpdir(), 'mig-'));
        await fs.copyFile(path.join(REAL_DIR, '001_baseline.sql'), path.join(only001, '001_baseline.sql'));
        assert.deepEqual(await migrate(pool, { dir: only001 }), ['001_baseline.sql']);

        // Data the old API allowed: a made-up status, and two accepted quotations on one RFQ.
        await pool.query(`INSERT INTO "User"(email,password,name,"companyName",role,"updatedAt") VALUES
            ('b@x.test','h','B','B Co','BUYER',now()), ('s1@x.test','h','S1','S1 Co','SUPPLIER',now()), ('s2@x.test','h','S2','S2 Co','SUPPLIER',now())`);
        await pool.query(`INSERT INTO "RFQ"(title,description,category,quantity,unit,"deliveryLocation",deadline,status,"buyerId","updatedAt")
            VALUES ('r1','d','c',1,'u','l',now(),'whatever',1,now()), ('r2','d','c',1,'u','l',now(),'AWARDED',1,now())`);
        await pool.query(`INSERT INTO "Quotation"("rfqId","supplierId",price,"deliveryDays",notes,status,"updatedAt")
            VALUES (2,2,10,1,'n','ACCEPTED',now()), (2,3,11,1,'n','ACCEPTED',now())`);

        // The full set now runs and must cope with that data.
        const applied = await migrate(pool);
        assert.deepEqual(applied, ['002_integrity.sql']);
        assert.equal((await pool.query(`SELECT status FROM "RFQ" WHERE id=1`)).rows[0].status, 'CLOSED');
        assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "Quotation" WHERE status='ACCEPTED'`)).rows[0].n, 2, 'old data is left alone');
        assert.equal((await pool.query(`SELECT 1 FROM pg_indexes WHERE schemaname=$1 AND indexname='Quotation_one_accepted_per_rfq'`, [SCHEMA])).rowCount, 0);

        // Running it again changes nothing.
        assert.deepEqual(await migrate(pool), []);
    } finally {
        await pool.end();
    }
});

test('a fresh database gets everything, including the one-accepted index and the rules', async () => {
    const schema = `${SCHEMA}_fresh`;
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const pool = poolFor(schema);
    try {
        assert.equal((await migrate(pool)).length, 2);
        assert.equal((await pool.query(`SELECT 1 FROM pg_indexes WHERE schemaname=$1 AND indexname='Quotation_one_accepted_per_rfq'`, [schema])).rowCount, 1);

        await pool.query(`INSERT INTO "User"(email,password,name,"companyName",role,"updatedAt") VALUES ('b@x.test','h','B','C','BUYER',now())`);
        const badRfq = (over) =>
            pool.query(`INSERT INTO "RFQ"(title,description,category,quantity,unit,"deliveryLocation",deadline,status,"buyerId","updatedAt")
                VALUES ('t','d','c',${over.quantity ?? 1},'u','l',now(),'${over.status ?? 'OPEN'}',1,now())`);
        await assert.rejects(badRfq({ status: 'NOPE' }), /RFQ_status_known/);
        await assert.rejects(badRfq({ quantity: 0 }), /RFQ_quantity_positive/);
        await assert.rejects(pool.query(`INSERT INTO "User"(email,password,name,"companyName",role,"updatedAt") VALUES ('c@x.test','h','B','C','ADMIN',now())`), /User_role_known/);
        await badRfq({});
        await assert.rejects(
            pool.query(`INSERT INTO "Quotation"("rfqId","supplierId",price,"deliveryDays",notes,"updatedAt") VALUES (1,1,0,1,'n',now())`),
            /Quotation_price_positive/,
        );

        // Deleting a user removes their RFQs and everything under them.
        await pool.query(`DELETE FROM "User" WHERE id=1`);
        assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "RFQ"`)).rows[0].n, 0);
    } finally {
        await pool.end();
    }
});

test('two servers starting together apply each migration once', async () => {
    const schema = `${SCHEMA}_race`;
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const [a, b] = [poolFor(schema), poolFor(schema)];
    try {
        const [ra, rb] = await Promise.all([migrate(a), migrate(b)]);
        assert.equal(ra.length + rb.length, 2);
        assert.equal((await a.query('SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n, 2);
    } finally {
        await Promise.all([a.end(), b.end()]);
    }
});

test('the running app reports ready once migrations are in', async () => {
    const s = await startServer();
    try {
        assert.equal((await s.api('GET', '/readyz')).status, 200);
    } finally {
        await s.close();
    }
});
