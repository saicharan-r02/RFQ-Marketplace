// Used by the Docker HEALTHCHECK. Exits 0 when the server answers /healthz.
const port = process.env.PORT || 5000;
try {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(3000) });
    process.exit(res.ok ? 0 : 1);
} catch {
    process.exit(1);
}
