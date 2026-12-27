import crypto from 'node:crypto';
import cors from 'cors';
import helmet from 'helmet';
import { serializeError } from '../logger.js';
import { AppError, tooMany } from '../errors.js';
import { RateLimiter } from '../lib/ratelimit.js';

const QUIET_PATHS = new Set(['/healthz', '/readyz', '/api/health']);

/** Gives every request an id, a child logger, and one access-log line. */
export const requestContext = (logger) => (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.id = incoming && /^[\w.-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    req.log = logger.child({ request_id: req.id });
    res.setHeader('X-Request-Id', req.id);
    const started = process.hrtime.bigint();
    res.on('finish', () => {
        if (QUIET_PATHS.has(req.path)) return;
        req.log.info('request', {
            method: req.method,
            path: req.path,
            status: res.statusCode,
            ms: Math.round(Number(process.hrtime.bigint() - started) / 1e5) / 10,
            user_id: req.user?.id,
        });
    });
    next();
};

export const securityHeaders = (config) => [
    helmet({
        // This process only serves JSON, so nothing is allowed to load.
        contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
        crossOriginResourcePolicy: { policy: 'cross-origin' },
        hsts: config.isProd ? { maxAge: 15552000, includeSubDomains: true } : false,
        referrerPolicy: { policy: 'no-referrer' },
    }),
    (req, res, next) => {
        if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
        next();
    },
];

/**
 * Only the configured web app origins get CORS headers. A request from any
 * other origin is not answered with an error, it just receives no permission,
 * which is what makes the browser block it.
 */
export const corsPolicy = (config) =>
    cors({
        origin: (origin, callback) => callback(null, !origin || config.clientOrigins.includes(origin)),
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
        exposedHeaders: ['X-Request-Id', 'Retry-After'],
        maxAge: 600,
    });

export const rateLimit = (name, { windowMs = 60_000, max, keyFn = (req) => req.ip }) => {
    const limiter = new RateLimiter({ windowMs, max });
    return (req, res, next) => {
        const result = limiter.hit(`${name}:${keyFn(req)}`);
        res.setHeader('RateLimit-Limit', String(result.limit));
        res.setHeader('RateLimit-Remaining', String(result.remaining));
        if (!result.allowed) {
            res.setHeader('Retry-After', String(result.resetSeconds));
            return next(tooMany(`Too many attempts. Try again in ${result.resetSeconds} seconds.`));
        }
        return next();
    };
};

const CONNECTION_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037']);
const CONNECTION_NAMES = new Set(['PrismaClientInitializationError', 'PrismaClientRustPanicError']);
const NODE_CONNECTION_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', '57P01', '53300', '08006', '08001']);

/** Final error handler. Messages of unexpected errors are logged, never sent. */
export const errorHandler = (err, req, res, _next) => {
    const log = req.log || console;
    const body = (status, code, message, extra = {}) => {
        res.status(status).json({ success: false, code, message, ...extra, requestId: req.id });
    };

    if (res.headersSent) return undefined;

    if (err instanceof AppError) {
        if (err.status === 429) res.setHeader('Retry-After', res.getHeader('Retry-After') || '60');
        return body(err.status, err.code, err.message, err.errors ? { errors: err.errors } : {});
    }
    if (err?.type === 'entity.parse.failed') return body(400, 'bad_request', 'The request body is not valid JSON.');
    if (err?.type === 'entity.too.large') return body(413, 'payload_too_large', 'The request body is too large.');

    // Prisma, by error code ----------------------------------------------------
    if (err?.code === 'P2002') return body(409, 'conflict', 'A record with this value already exists.');
    if (err?.code === 'P2025') return body(404, 'not_found', 'The requested record was not found.');
    if (err?.code === 'P2003') return body(409, 'conflict', 'This record is still referenced by another record.');
    if (CONNECTION_CODES.has(err?.code) || CONNECTION_NAMES.has(err?.name) || NODE_CONNECTION_CODES.has(err?.code) || NODE_CONNECTION_CODES.has(err?.cause?.code)) {
        log.error('database unavailable', { error: serializeError(err) });
        res.setHeader('Retry-After', '5');
        return body(503, 'unavailable', 'The service is temporarily unavailable. Try again in a moment.');
    }

    log.error('request failed', { error: serializeError(err), path: req.path, method: req.method });
    return body(500, 'internal_error', 'Something went wrong on our side. If it keeps happening, quote the request id.');
};

export const notFoundHandler = (req, res) => {
    res.status(404).json({ success: false, code: 'not_found', message: 'That route does not exist.', requestId: req.id });
};
