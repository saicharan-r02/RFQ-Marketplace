const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

/**
 * One JSON object per line on stdout (stderr for warnings and errors), which
 * is what Render, Docker and most log shippers expect. Request bodies,
 * tokens and passwords are never passed to the logger.
 */
export function createLogger(level = 'info', bindings = {}, sink = null) {
    const threshold = LEVELS[level] ?? LEVELS.info;

    const write = (name, message, fields) => {
        if (LEVELS[name] < threshold) return;
        const line = JSON.stringify({
            time: new Date().toISOString(),
            level: name,
            msg: message,
            ...bindings,
            ...fields,
        });
        if (sink) sink(line);
        else (name === 'error' || name === 'warn' ? process.stderr : process.stdout).write(`${line}\n`);
    };

    return {
        level,
        debug: (msg, fields) => write('debug', msg, fields),
        info: (msg, fields) => write('info', msg, fields),
        warn: (msg, fields) => write('warn', msg, fields),
        error: (msg, fields) => write('error', msg, fields),
        child: (extra) => createLogger(level, { ...bindings, ...extra }, sink),
    };
}

export const serializeError = (err) => ({
    name: err?.name,
    message: err?.message,
    code: err?.code,
    stack: err?.stack,
});
