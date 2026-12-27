/** An error whose message is safe to show to the person using the app. */
export class AppError extends Error {
    constructor(status, code, message, errors) {
        super(message);
        this.name = 'AppError';
        this.status = status;
        this.code = code;
        if (errors) this.errors = errors;
    }
}

export const badRequest = (message) => new AppError(400, 'bad_request', message);
export const validation = (errors, message = 'Some fields need attention.') =>
    new AppError(422, 'validation_error', message, errors);
export const unauthorized = (message = 'Sign in to continue.', code = 'unauthorized') =>
    new AppError(401, code, message);
export const forbidden = (message = 'You do not have access to this.') => new AppError(403, 'forbidden', message);
export const notFound = (what = 'That item') => new AppError(404, 'not_found', `${what} was not found.`);
export const conflict = (message) => new AppError(409, 'conflict', message);
export const tooMany = (message = 'Too many requests. Try again shortly.') => new AppError(429, 'rate_limited', message);
export const unavailable = (message = 'The service is temporarily unavailable. Try again in a moment.') =>
    new AppError(503, 'unavailable', message);
