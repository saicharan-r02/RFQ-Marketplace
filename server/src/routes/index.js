import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/core.js';
import {
    validate,
    registerSchema,
    loginSchema,
    rfqSchema,
    rfqUpdateSchema,
    rfqListQuery,
    quotationSchema,
    quotationDecisionSchema,
} from '../validators/index.js';
import { authController } from '../controllers/authController.js';
import { rfqController } from '../controllers/rfqController.js';
import { quotationController } from '../controllers/quotationController.js';

// Express 4 does not pass a rejected promise to the error handler by itself.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function buildApi({ config, prisma, realtime, auth }) {
    const api = Router();
    const { authenticate, optionalAuth } = auth;
    const authLimit = rateLimit('auth', { max: config.rateLimit.authPerMinute });
    const buyer = requireRole('BUYER');
    const supplier = requireRole('SUPPLIER');

    const authCtl = authController({ config, prisma });
    const rfqCtl = rfqController({ prisma, realtime });
    const quoteCtl = quotationController({ prisma, realtime });

    api.get('/health', (req, res) => res.json({ status: 'OK' }));

    api.post('/auth/register', authLimit, validate(registerSchema), ah(authCtl.register));
    api.post('/auth/login', authLimit, validate(loginSchema), ah(authCtl.login));
    api.get('/auth/me', authenticate, ah(authCtl.me));

    api.get('/rfqs', optionalAuth, validate(rfqListQuery, 'query'), ah(rfqCtl.list));
    // Registered before /:id so "buyer" is not read as an id.
    api.get('/rfqs/buyer/my-rfqs', authenticate, buyer, ah(rfqCtl.mine));
    api.get('/rfqs/:id', optionalAuth, ah(rfqCtl.get));
    api.post('/rfqs', authenticate, buyer, validate(rfqSchema), ah(rfqCtl.create));
    api.put('/rfqs/:id', authenticate, buyer, validate(rfqUpdateSchema), ah(rfqCtl.update));
    api.delete('/rfqs/:id', authenticate, buyer, ah(rfqCtl.remove));
    api.post('/rfqs/:rfqId/quotations', authenticate, supplier, validate(quotationSchema), ah(quoteCtl.submit));

    api.get('/quotations/my-quotes', authenticate, supplier, ah(quoteCtl.mine));
    api.patch('/quotations/:id/status', authenticate, buyer, validate(quotationDecisionSchema), ah(quoteCtl.decide));

    return api;
}
