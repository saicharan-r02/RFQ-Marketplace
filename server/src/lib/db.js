import dns from 'node:dns';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

/**
 * Opt-in workaround for networks whose resolver cannot find the database
 * host (set DNS_FALLBACK=true). It retries failed lookups against public
 * resolvers. It is off by default because it patches dns.lookup globally.
 */
function installDnsFallback() {
    const resolver = new dns.promises.Resolver();
    resolver.setServers(['8.8.8.8', '1.1.1.1']);
    const original = dns.lookup;
    dns.lookup = function patchedLookup(hostname, options, callback) {
        if (typeof options === 'function') {
            callback = options;
            options = {};
        }
        original(hostname, options, (err, address, family) => {
            if (!err && address) return callback(null, address, family);
            resolver
                .resolve4(hostname)
                .then((ips) => {
                    if (!ips?.length) return callback(err || new Error('No address found'));
                    if (options?.all) return callback(null, ips.map((ip) => ({ address: ip, family: 4 })));
                    return callback(null, ips[0], 4);
                })
                .catch(() => callback(err));
        });
    };
}

/**
 * pg lets values inside the connection string win over the options we pass,
 * so sslmode is removed from the URL and TLS is configured in one place
 * (DATABASE_SSL) instead.
 */
export function connectionOptions(dbConfig) {
    const url = new URL(dbConfig.url);
    for (const param of ['sslmode', 'uselibpqcompat', 'channel_binding', 'schema', 'connection_limit', 'pgbouncer']) {
        url.searchParams.delete(param);
    }
    let ssl = false;
    if (dbConfig.ssl === 'require') ssl = { rejectUnauthorized: true };
    else if (dbConfig.ssl === 'no-verify') ssl = { rejectUnauthorized: false };
    return { connectionString: url.toString(), ssl };
}

/**
 * Builds the Prisma client on top of the node-postgres driver (Prisma's
 * "client" engine). That means no native query-engine binary to download,
 * which keeps the Docker image small and the install working on any host.
 */
export function createDb(config) {
    if (config.db.dnsFallback) installDnsFallback();

    const options = connectionOptions(config.db);
    const adapter = new PrismaPg({ ...options, max: config.db.poolMax, connectionTimeoutMillis: 10000 });
    const prisma = new PrismaClient({
        adapter,
        log: config.isProd ? ['error'] : ['error', 'warn'],
    });

    return {
        prisma,
        options,
        async ping() {
            await prisma.$queryRaw`SELECT 1`;
        },
        async close() {
            await prisma.$disconnect();
        },
    };
}

/** A short-lived plain pool, used for migrations (which are raw SQL files). */
export function createMigrationPool(config) {
    return new pg.Pool({ ...connectionOptions(config.db), max: 1, connectionTimeoutMillis: 10000 });
}
