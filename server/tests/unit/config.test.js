import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, ConfigError } from '../../src/config.js';

const prod = (over = {}) => ({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://u:p@db.example.com:5432/app',
    JWT_SECRET: 'x'.repeat(40),
    CLIENT_URL: 'https://app.example.com',
    ...over,
});

const problemsOf = (env) => {
    try {
        loadConfig(env);
    } catch (err) {
        assert.ok(err instanceof ConfigError);
        return err.problems;
    }
    return [];
};

test('a complete production environment loads with safe defaults', () => {
    const c = loadConfig(prod());
    assert.equal(c.isProd, true);
    assert.equal(c.db.ssl, 'require');
    assert.equal(c.trustProxy, 1);
    assert.equal(c.auth.bcryptCost, 12);
    assert.deepEqual(c.clientOrigins, ['https://app.example.com']);
});

test('production refuses to start without a real JWT secret', () => {
    assert.match(problemsOf(prod({ JWT_SECRET: undefined })).join('\n'), /JWT_SECRET is required/);
    assert.match(problemsOf(prod({ JWT_SECRET: 'short' })).join('\n'), /at least 32/);
});

test('the secret that used to be hard-coded in the project is rejected', () => {
    const old = 'super_secret_jwt_key_rfq_marketplace_2026';
    assert.match(problemsOf(prod({ JWT_SECRET: old })).join('\n'), /placeholder or a published/);
    assert.match(problemsOf(prod({ JWT_SECRET: 'replace_with_something_long_and_random_0000' })).join('\n'), /placeholder/);
});

test('development gets a random secret and never the published one', () => {
    const a = loadConfig({ DATABASE_URL: 'postgresql://u@localhost/app' });
    const b = loadConfig({ DATABASE_URL: 'postgresql://u@localhost/app', JWT_SECRET: 'super_secret_jwt_key_rfq_marketplace_2026' });
    assert.ok(a.auth.jwtSecret.length >= 48);
    assert.notEqual(b.auth.jwtSecret, 'super_secret_jwt_key_rfq_marketplace_2026');
    assert.notEqual(a.auth.jwtSecret, b.auth.jwtSecret);
    assert.equal(a.db.ssl, 'disable');
});

test('every problem is reported in one go', () => {
    const problems = problemsOf({ NODE_ENV: 'production', PORT: 'abc', CLIENT_URL: 'not a url', DATABASE_URL: 'mysql://x' });
    assert.ok(problems.length >= 4, problems.join('\n'));
    assert.ok(problems.some((p) => p.startsWith('PORT')));
    assert.ok(problems.some((p) => p.startsWith('CLIENT_URL')));
    assert.ok(problems.some((p) => p.startsWith('DATABASE_URL')));
    assert.ok(problems.some((p) => p.startsWith('JWT_SECRET')));
});

test('tests may only use a separate TEST_DATABASE_URL', () => {
    assert.match(problemsOf({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://u@h/prod' }).join('\n'), /TEST_DATABASE_URL is required/);
    assert.match(
        problemsOf({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://u@h/x', TEST_DATABASE_URL: 'postgresql://u@h/x' }).join('\n'),
        /must not be the same/,
    );
});

test('client origins must be bare origins', () => {
    assert.match(problemsOf(prod({ CLIENT_URL: 'https://app.example.com/path' })).join('\n'), /not an origin/);
    assert.deepEqual(loadConfig(prod({ CLIENT_URL: 'https://a.example.com/, https://b.example.com' })).clientOrigins, [
        'https://a.example.com',
        'https://b.example.com',
    ]);
});

test('numbers and flags are validated', () => {
    assert.match(problemsOf(prod({ BCRYPT_COST: '4' })).join('\n'), /BCRYPT_COST/);
    assert.match(problemsOf(prod({ RUN_MIGRATIONS: 'maybe' })).join('\n'), /RUN_MIGRATIONS/);
    assert.match(problemsOf(prod({ JWT_EXPIRES_IN: 'forever' })).join('\n'), /JWT_EXPIRES_IN/);
    assert.equal(loadConfig(prod({ RUN_MIGRATIONS: 'false' })).runMigrations, false);
});
