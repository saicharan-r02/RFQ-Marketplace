/**
 * Adds a demo buyer, two demo suppliers and two open RFQs with a quotation
 * each, so a fresh database has something to look at.
 *
 * It only adds. It never deletes or changes existing data, so it is safe to
 * run twice. (The earlier version deleted every user, RFQ and quotation, and
 * the Render build ran it on every deploy.)
 *
 *   npm run seed                    local development
 *   ALLOW_DEMO_SEED=true DEMO_PASSWORD=... npm run seed    any other environment
 */
import bcrypt from 'bcryptjs';
import { loadDotEnv } from '../src/env.js';
import { loadConfig, ConfigError } from '../src/config.js';
import { createDb, createMigrationPool } from '../src/lib/db.js';
import { migrate } from '../src/lib/migrate.js';

loadDotEnv();

let config;
try {
    config = loadConfig();
} catch (err) {
    if (err instanceof ConfigError) {
        console.error(err.message);
        process.exit(1);
    }
    throw err;
}

if (config.isProd && process.env.ALLOW_DEMO_SEED !== 'true') {
    console.error('Refusing to add demo accounts in production. Set ALLOW_DEMO_SEED=true (and DEMO_PASSWORD) if you really mean it.');
    process.exit(1);
}
const password = process.env.DEMO_PASSWORD || (config.isProd ? '' : 'Password123!');
if (password.length < 12 && config.isProd) {
    console.error('DEMO_PASSWORD must be set to at least 12 characters when seeding in production.');
    process.exit(1);
}

const db = createDb(config);
const { prisma } = db;

const daysFromNow = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

async function main() {
    const pool = createMigrationPool(config);
    try {
        await migrate(pool);
    } finally {
        await pool.end();
    }

    const hash = await bcrypt.hash(password, config.auth.bcryptCost);
    const person = (email, name, companyName, role, phone) =>
        prisma.user.upsert({ where: { email }, update: {}, create: { email, name, companyName, role, phone, password: hash } });

    const buyer = await person('buyer@apexind.com', 'Sarah Jenkins', 'Apex Industrial Corp', 'BUYER', '+1 555-0199');
    const supplier1 = await person('supplier1@globaltech.com', 'Michael Chang', 'Global Tech Components Ltd', 'SUPPLIER', '+1 555-0245');
    const supplier2 = await person('supplier2@primepack.com', 'Elena Rostova', 'Prime Logistics & Packaging', 'SUPPLIER', '+1 555-0378');

    if ((await prisma.rFQ.count({ where: { buyerId: buyer.id } })) === 0) {
        const flanges = await prisma.rFQ.create({
            data: {
                title: '500 Units - Industrial Stainless Steel Flanges (ANSI 150#)',
                description:
                    'Require ASTM A182 F316/316L forged stainless steel weld neck flanges. Must include mill test certificates and third-party inspection reports.',
                category: 'Industrial Machinery',
                quantity: 500,
                unit: 'Units',
                deliveryLocation: 'Houston Port Logistics Hub, TX',
                deadline: daysFromNow(14),
                targetBudget: 15000,
                buyerId: buyer.id,
            },
        });
        const cartons = await prisma.rFQ.create({
            data: {
                title: '10,000 Custom Corrugated Heavy-Duty Shipping Cartons',
                description:
                    'Double-wall corrugated shipping boxes (ECT-48 or 275# test), custom printed with single-color company branding. Moisture-resistant coating preferred.',
                category: 'Packaging',
                quantity: 10000,
                unit: 'Boxes',
                deliveryLocation: 'Distribution Center 4, Chicago, IL',
                deadline: daysFromNow(7),
                targetBudget: 8500,
                buyerId: buyer.id,
            },
        });
        await prisma.quotation.create({
            data: {
                rfqId: flanges.id,
                supplierId: supplier1.id,
                price: 13800,
                deliveryDays: 12,
                notes: 'Direct factory pricing with full ISO 9001 compliance and 100% PMI testing before dispatch.',
            },
        });
        await prisma.quotation.create({
            data: {
                rfqId: cartons.id,
                supplierId: supplier2.id,
                price: 7950,
                deliveryDays: 6,
                notes: 'Includes free plate printing for logos and pallets shrink-wrapped for safe transit.',
            },
        });
    }

    console.log('Demo data is in place. Accounts (same password for all three):');
    for (const u of [buyer, supplier1, supplier2]) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
    console.log(config.isProd ? '  Password: the DEMO_PASSWORD you set.' : `  Password: ${password}`);
}

main()
    .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => db.close());
