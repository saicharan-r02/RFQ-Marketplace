import { loadDotEnv } from './env.js';
import { loadConfig, ConfigError } from './config.js';
import { createLogger, serializeError } from './logger.js';
import { createDb, createMigrationPool } from './lib/db.js';
import { migrate } from './lib/migrate.js';
import { createApp } from './app.js';

loadDotEnv();

let config;
try {
    config = loadConfig();
} catch (err) {
    if (err instanceof ConfigError) {
        process.stderr.write(`${err.message}\n`);
        process.exit(1);
    }
    throw err;
}

const logger = createLogger(config.logLevel);
const db = createDb(config);

async function main() {
    if (config.runMigrations) {
        const pool = createMigrationPool(config);
        try {
            await migrate(pool, { logger });
        } finally {
            await pool.end();
        }
    }

    const { server, realtime } = createApp({ config, db, logger });
    // Keep sockets open longer than the platform's load balancer does.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;

    await new Promise((resolve) => server.listen(config.port, '0.0.0.0', resolve));
    logger.info('listening', { port: config.port, env: config.env, origins: config.clientOrigins });

    let stopping = false;
    const shutdown = async (signal) => {
        if (stopping) return;
        stopping = true;
        logger.info('shutting down', { signal });
        const force = setTimeout(() => {
            logger.error('shutdown timed out, forcing exit');
            process.exit(1);
        }, config.shutdownTimeoutMs);
        force.unref();
        try {
            await realtime.close();
            await new Promise((resolve) => {
                server.close(() => resolve());
                server.closeIdleConnections?.();
            });
            await db.close();
            process.exit(0);
        } catch (err) {
            logger.error('error during shutdown', { error: serializeError(err) });
            process.exit(1);
        }
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
    logger.error('unhandled rejection', { error: serializeError(reason) });
});

main().catch((err) => {
    logger.error('failed to start', { error: serializeError(err) });
    process.exit(1);
});
