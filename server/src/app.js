import http from 'node:http';
import express from 'express';
import { createAuth } from './middleware/auth.js';
import { corsPolicy, errorHandler, notFoundHandler, rateLimit, requestContext, securityHeaders } from './middleware/core.js';
import { createRealtime } from './sockets/index.js';
import { buildApi } from './routes/index.js';
import { expectedVersions } from './lib/migrate.js';

/**
 * Builds the HTTP server from its parts so tests can start it on a random
 * port against a throwaway database.
 */
export function createApp({ config, db, logger }) {
    const app = express();
    const server = http.createServer(app);
    const { prisma } = db;

    app.disable('x-powered-by');
    app.set('trust proxy', config.trustProxy);

    app.use(requestContext(logger));
    app.use(securityHeaders(config));

    // Health checks come before CORS, rate limits and the database-backed
    // middleware, so a deploy platform can probe them freely.
    app.get('/healthz', (req, res) => res.json({ status: 'ok' }));
    app.get('/readyz', async (req, res) => {
        try {
            await db.ping();
            const rows = await prisma.$queryRaw`SELECT version FROM schema_migrations`;
            const have = new Set(rows.map((r) => Number(r.version)));
            const missing = (await expectedVersions()).filter((v) => !have.has(v));
            if (missing.length) return res.status(503).json({ status: 'migrating' });
            return res.json({ status: 'ready' });
        } catch (err) {
            req.log.warn('readiness check failed', { error: err.message });
            return res.status(503).json({ status: 'database_unavailable' });
        }
    });

    app.use(corsPolicy(config));
    app.use(express.json({ limit: '50kb' }));

    const realtime = createRealtime({ httpServer: server, config, prisma, logger });
    const auth = createAuth({ config, prisma });

    app.get('/', (req, res) => {
        res.json({ name: 'RFQ Marketplace API', status: 'ok', docs: 'See README.md. Endpoints are under /api.' });
    });
    app.use('/api', rateLimit('api', { max: config.rateLimit.apiPerMinute }), buildApi({ config, prisma, realtime, auth }));

    app.use(notFoundHandler);
    app.use(errorHandler);

    return { app, server, realtime };
}
