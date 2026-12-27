import bcrypt from 'bcryptjs';
import { conflict, unauthorized } from '../errors.js';
import { USER_FIELDS, signToken } from '../middleware/auth.js';

export function authController({ config, prisma }) {
    // Compared against when the email is unknown, so a wrong email and a wrong
    // password take about the same time and cannot be told apart that way.
    const decoyHash = bcrypt.hashSync('decoy-password-for-timing', config.auth.bcryptCost);

    return {
        async register(req, res) {
            const { email, password, name, companyName, role, phone } = req.body;
            const exists = await prisma.user.findUnique({ where: { email }, select: { id: true } });
            if (exists) throw conflict('A user with this email already exists.');

            const hashed = await bcrypt.hash(password, config.auth.bcryptCost);
            const user = await prisma.user.create({
                data: { email, password: hashed, name, companyName, role, phone: phone || null },
                select: { ...USER_FIELDS, createdAt: true },
            });
            res.status(201).json({
                success: true,
                message: 'Account created successfully.',
                data: { user, token: signToken(user, config.auth) },
            });
        },

        async login(req, res) {
            const { email, password } = req.body;
            const found = await prisma.user.findUnique({ where: { email } });
            const ok = await bcrypt.compare(password, found?.password ?? decoyHash);
            if (!found || !ok) throw unauthorized('Invalid email or password.', 'invalid_credentials');

            const { password: _omit, createdAt: _c, updatedAt: _u, ...user } = found;
            res.status(200).json({
                success: true,
                message: 'Logged in successfully.',
                data: { user, token: signToken(user, config.auth) },
            });
        },

        async me(req, res) {
            const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { ...USER_FIELDS, createdAt: true } });
            res.status(200).json({ success: true, data: { user } });
        },
    };
}
