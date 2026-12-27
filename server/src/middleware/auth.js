import jwt from 'jsonwebtoken';
import { forbidden, unauthorized } from '../errors.js';

const USER_FIELDS = { id: true, email: true, name: true, companyName: true, role: true, phone: true };

export function signToken(user, auth) {
    return jwt.sign({ sub: String(user.id), role: user.role }, auth.jwtSecret, {
        algorithm: 'HS256',
        expiresIn: auth.tokenTtl,
    });
}

/**
 * Returns the user id inside a valid token, or throws. Tokens issued by the
 * earlier version carried the id as `id`, so both shapes are accepted.
 */
export function verifyToken(token, auth) {
    const payload = jwt.verify(token, auth.jwtSecret, { algorithms: ['HS256'] });
    const id = Number(payload.sub ?? payload.id);
    if (!Number.isInteger(id) || id < 1) throw new Error('token has no user');
    return { id, role: payload.role };
}

const bearer = (req) => {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');
    return scheme?.toLowerCase() === 'bearer' && token ? token : null;
};

/**
 * Reads the user from the database on every request, so a deleted account or
 * a changed role takes effect straight away instead of when the token expires.
 */
export function createAuth({ config, prisma }) {
    const load = async (req, { required }) => {
        const token = bearer(req);
        if (!token) {
            if (required) throw unauthorized('Access denied. No token provided.');
            return;
        }
        let claims;
        try {
            claims = verifyToken(token, config.auth);
        } catch (err) {
            if (!required) return;
            throw err.name === 'TokenExpiredError'
                ? unauthorized('Your session has expired. Sign in again.', 'token_expired')
                : unauthorized('Invalid token. Sign in again.', 'invalid_token');
        }
        const user = await prisma.user.findUnique({ where: { id: claims.id }, select: USER_FIELDS });
        if (!user) {
            if (required) throw unauthorized('This account no longer exists.', 'invalid_token');
            return;
        }
        req.user = user;
    };

    return {
        authenticate: (req, res, next) => load(req, { required: true }).then(() => next(), next),
        optionalAuth: (req, res, next) => load(req, { required: false }).then(() => next(), next),
    };
}

export const requireRole =
    (...roles) =>
    (req, res, next) => {
        if (!req.user) return next(unauthorized('Authentication required.'));
        if (!roles.includes(req.user.role)) return next(forbidden(`This action is only available to: ${roles.join(', ')}.`));
        return next();
    };

export { USER_FIELDS };
