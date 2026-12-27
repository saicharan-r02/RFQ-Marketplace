import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');
const FILE_PATTERN = /^(\d{3})_[a-z0-9_]+\.sql$/;
// Any fixed number will do; it only has to be the same in every instance.
const LOCK_KEY = 727275;

export async function listMigrations(dir = MIGRATIONS_DIR) {
    const names = (await fs.readdir(dir)).filter((n) => FILE_PATTERN.test(n)).sort();
    return Promise.all(
        names.map(async (name) => ({
            version: Number(name.slice(0, 3)),
            name,
            sql: await fs.readFile(path.join(dir, name), 'utf8'),
        })),
    );
}

/**
 * Applies every migration file that has not run yet, in order. Each file runs
 * in its own transaction under an advisory lock, so two instances starting at
 * the same time never apply the same file twice. Safe to call on every boot.
 *
 * The first migration only creates what is missing, so it also works on a
 * database that Prisma's `db push` created earlier.
 */
export async function migrate(pool, { logger, dir } = {}) {
    const migrations = await listMigrations(dir);
    const applied = [];
    const client = await pool.connect();
    try {
        // CREATE TABLE IF NOT EXISTS can itself race when two servers start together,
        // so the table is created under the same lock as the migrations.
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
        await client.query(
            `CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )`,
        );
        await client.query('COMMIT');
        for (const m of migrations) {
            await client.query('BEGIN');
            try {
                // A transaction-level lock also works through connection poolers.
                await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
                const done = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [m.version]);
                if (done.rowCount === 0) {
                    await client.query(m.sql);
                    await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [m.version, m.name]);
                    applied.push(m.name);
                    logger?.info('migration applied', { migration: m.name });
                }
                await client.query('COMMIT');
            } catch (err) {
                await client.query('ROLLBACK');
                throw new Error(`Migration ${m.name} failed: ${err.message}`);
            }
        }
    } finally {
        client.release();
    }
    return applied;
}

/** The version numbers this build expects to find in schema_migrations. Used by /readyz. */
export async function expectedVersions() {
    return (await listMigrations()).map((m) => m.version);
}
