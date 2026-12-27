import { loadDotEnv } from '../src/env.js';
import { loadConfig, ConfigError } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { createMigrationPool } from '../src/lib/db.js';
import { migrate } from '../src/lib/migrate.js';

loadDotEnv();

try {
    const config = loadConfig();
    const pool = createMigrationPool(config);
    try {
        const applied = await migrate(pool, { logger: createLogger('info') });
        console.log(applied.length ? `Applied ${applied.length} migration(s).` : 'Database is up to date.');
    } finally {
        await pool.end();
    }
} catch (err) {
    console.error(err instanceof ConfigError ? err.message : err);
    process.exit(1);
}
