import crypto from 'node:crypto';

export class ConfigError extends Error {
    constructor(problems) {
        super(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
        this.name = 'ConfigError';
        this.problems = problems;
    }
}

const TRUE = new Set(['1', 'true', 'yes', 'on']);
const FALSE = new Set(['0', 'false', 'no', 'off']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '']);
// The value that used to be hard-coded in this project and printed in its
// .env.example. Anyone who has seen the repository knows it.
const KNOWN_PUBLIC_SECRETS = new Set(['super_secret_jwt_key_rfq_marketplace_2026']);

function parseDatabaseUrl(raw, problems, label) {
    if (!raw) return null;
    try {
        const url = new URL(raw);
        if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
            problems.push(`${label} must start with postgres:// or postgresql://`);
            return null;
        }
        return url;
    } catch {
        problems.push(`${label} is not a valid URL`);
        return null;
    }
}

/**
 * Reads and validates every setting the app needs. Nothing else in the code
 * base reads process.env, so a bad deployment fails here, at boot, with one
 * message that lists every problem.
 */
export function loadConfig(env = process.env) {
    const problems = [];

    const int = (name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
        const raw = env[name];
        if (raw == null || raw === '') return fallback;
        const n = Number(raw);
        if (!Number.isInteger(n) || n < min || n > max) {
            problems.push(`${name} must be a whole number between ${min} and ${max}`);
            return fallback;
        }
        return n;
    };

    const bool = (name, fallback) => {
        const raw = env[name];
        if (raw == null || raw === '') return fallback;
        const v = String(raw).toLowerCase();
        if (TRUE.has(v)) return true;
        if (FALSE.has(v)) return false;
        problems.push(`${name} must be true or false`);
        return fallback;
    };

    const nodeEnv = env.NODE_ENV || 'development';
    if (!['development', 'test', 'production'].includes(nodeEnv)) {
        problems.push('NODE_ENV must be development, test or production');
    }
    const isProd = nodeEnv === 'production';
    const isTest = nodeEnv === 'test';

    // Database -------------------------------------------------------------
    let databaseUrl;
    if (isTest) {
        databaseUrl = env.TEST_DATABASE_URL;
        if (!databaseUrl) {
            problems.push('TEST_DATABASE_URL is required when NODE_ENV=test (tests never fall back to DATABASE_URL)');
        } else if (env.DATABASE_URL && env.DATABASE_URL === databaseUrl) {
            problems.push('TEST_DATABASE_URL must not be the same database as DATABASE_URL');
        }
    } else {
        databaseUrl = env.DATABASE_URL;
        if (!databaseUrl) problems.push('DATABASE_URL is required');
    }
    const parsedDb = parseDatabaseUrl(databaseUrl, problems, isTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL');

    const sslModes = ['require', 'no-verify', 'disable'];
    const sslDefault = parsedDb && LOCAL_HOSTS.has(parsedDb.hostname) ? 'disable' : 'require';
    const databaseSsl = env.DATABASE_SSL || sslDefault;
    if (!sslModes.includes(databaseSsl)) problems.push(`DATABASE_SSL must be one of: ${sslModes.join(', ')}`);

    // Sessions ---------------------------------------------------------------
    let jwtSecret = env.JWT_SECRET;
    if (isProd) {
        if (!jwtSecret) problems.push('JWT_SECRET is required in production');
        else if (jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters in production');
        else if (KNOWN_PUBLIC_SECRETS.has(jwtSecret) || /^(replace|change|secret|dev-only|super_secret)/i.test(jwtSecret)) {
            problems.push(
                'JWT_SECRET is a placeholder or a published value. Generate a real one: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"',
            );
        }
    } else if (!jwtSecret || KNOWN_PUBLIC_SECRETS.has(jwtSecret)) {
        // Development and tests get a random per-process secret instead of a
        // hard-coded one. Sessions simply end when the process restarts.
        jwtSecret = crypto.randomBytes(48).toString('base64url');
    }

    const tokenTtl = env.JWT_EXPIRES_IN || '7d';
    if (!/^\d+(s|m|h|d)$/.test(tokenTtl)) problems.push('JWT_EXPIRES_IN must look like 30m, 12h or 7d');

    // Browser origins ---------------------------------------------------------
    const clientOrigins = (env.CLIENT_URL || (isProd ? '' : 'http://localhost:5173'))
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
    if (isProd && clientOrigins.length === 0) {
        problems.push('CLIENT_URL is required in production: the web app address(es), comma separated');
    }
    for (const origin of clientOrigins) {
        try {
            const u = new URL(origin);
            if (!['http:', 'https:'].includes(u.protocol) || u.origin !== origin) throw new Error('bad');
        } catch {
            problems.push(`CLIENT_URL contains "${origin}", which is not an origin like https://app.example.com`);
        }
    }

    // Network --------------------------------------------------------------------
    let trustProxy = isProd ? 1 : false;
    const trustRaw = env.TRUST_PROXY;
    if (trustRaw != null && trustRaw !== '') {
        if (/^\d+$/.test(trustRaw)) trustProxy = Number(trustRaw);
        else if (TRUE.has(trustRaw.toLowerCase())) trustProxy = true;
        else if (FALSE.has(trustRaw.toLowerCase())) trustProxy = false;
        else problems.push('TRUST_PROXY must be a hop count (for example 1), true or false');
    }

    const logLevel = env.LOG_LEVEL || (isTest ? 'silent' : 'info');
    if (!['debug', 'info', 'warn', 'error', 'silent'].includes(logLevel)) {
        problems.push('LOG_LEVEL must be debug, info, warn, error or silent');
    }

    const config = {
        env: nodeEnv,
        isProd,
        isTest,
        port: int('PORT', 5000, { min: 0, max: 65535 }),
        logLevel,
        trustProxy,
        clientOrigins,
        runMigrations: bool('RUN_MIGRATIONS', true),
        db: {
            url: databaseUrl,
            ssl: databaseSsl,
            poolMax: int('DB_POOL_MAX', isTest ? 5 : 10, { min: 1, max: 100 }),
            dnsFallback: bool('DNS_FALLBACK', false),
        },
        auth: {
            jwtSecret,
            tokenTtl,
            bcryptCost: int('BCRYPT_COST', isTest ? 4 : 12, { min: isTest ? 4 : 10, max: 14 }),
        },
        rateLimit: {
            authPerMinute: int('RATE_LIMIT_AUTH_PER_MINUTE', isTest ? 1000 : 10, { min: 1, max: 100000 }),
            apiPerMinute: int('RATE_LIMIT_API_PER_MINUTE', isTest ? 100000 : 300, { min: 10, max: 1000000 }),
        },
        shutdownTimeoutMs: int('SHUTDOWN_TIMEOUT_MS', 10000, { min: 1000, max: 60000 }),
    };

    if (problems.length) throw new ConfigError(problems);
    return config;
}
