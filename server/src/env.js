/**
 * Loads variables from a local .env file when there is one. Variables that
 * are already set in the environment win, so a deployment platform's
 * settings are never overridden by a stray file.
 */
export function loadDotEnv() {
    if (typeof process.loadEnvFile !== 'function') return;
    try {
        process.loadEnvFile();
    } catch (err) {
        if (err.code !== 'ENOENT') throw err;
    }
}
