import { conflict, forbidden, notFound } from '../errors.js';
import { parseId } from '../validators/index.js';

const BUYER_PUBLIC = { id: true, companyName: true, name: true };
const BUYER_CONTACT = { id: true, companyName: true, name: true, email: true, phone: true };
const SUPPLIER_CONTACT = { id: true, companyName: true, name: true, email: true, phone: true };
const MAX_BUYER_RFQS = 500;

export function rfqController({ prisma, realtime }) {
    /** Loads an RFQ and checks the signed-in buyer owns it. */
    async function ownedRfq(req) {
        const id = parseId(req.params.id, 'RFQ ID');
        const rfq = await prisma.rFQ.findUnique({ where: { id } });
        if (!rfq) throw notFound('RFQ');
        if (rfq.buyerId !== req.user.id) throw forbidden('You do not own this RFQ.');
        return rfq;
    }

    return {
        async list(req, res) {
            const { search, category, status, sortBy, order, page, limit } = req.validatedQuery;

            const where = {};
            if (status && status !== 'ALL') where.status = status;
            if (category && category !== 'ALL') where.category = category;
            if (search) {
                where.OR = ['title', 'description', 'deliveryLocation'].map((field) => ({
                    [field]: { contains: search, mode: 'insensitive' },
                }));
            }

            const [total, rfqs] = await Promise.all([
                prisma.rFQ.count({ where }),
                prisma.rFQ.findMany({
                    where,
                    skip: (page - 1) * limit,
                    take: limit,
                    // `id` breaks ties so pages never repeat or skip a row.
                    orderBy: [{ [sortBy]: order }, { id: 'desc' }],
                    include: { buyer: { select: BUYER_PUBLIC }, _count: { select: { quotations: true } } },
                }),
            ]);

            let items = rfqs;
            if (req.user?.role === 'SUPPLIER' && rfqs.length) {
                const mine = await prisma.quotation.findMany({
                    where: { supplierId: req.user.id, rfqId: { in: rfqs.map((r) => r.id) } },
                    select: { id: true, rfqId: true, status: true, price: true },
                });
                const byRfq = new Map(mine.map((q) => [q.rfqId, q]));
                items = rfqs.map((r) => ({ ...r, myQuotation: byRfq.get(r.id) || null }));
            }

            res.status(200).json({
                success: true,
                data: { rfqs: items, pagination: { total, page, limit, totalPages: Math.ceil(total / limit) } },
            });
        },

        async get(req, res) {
            const id = parseId(req.params.id, 'RFQ ID');
            const rfq = await prisma.rFQ.findUnique({
                where: { id },
                include: {
                    // Contact details are for signed-in users only.
                    buyer: { select: req.user ? BUYER_CONTACT : BUYER_PUBLIC },
                    _count: { select: { quotations: true } },
                },
            });
            if (!rfq) throw notFound('RFQ');

            let quotations = [];
            let myQuotation = null;
            if (req.user?.id === rfq.buyerId) {
                quotations = await prisma.quotation.findMany({
                    where: { rfqId: id },
                    include: { supplier: { select: SUPPLIER_CONTACT } },
                    orderBy: [{ price: 'asc' }, { id: 'asc' }],
                });
            } else if (req.user?.role === 'SUPPLIER') {
                myQuotation = await prisma.quotation.findUnique({
                    where: { rfqId_supplierId: { rfqId: id, supplierId: req.user.id } },
                });
            }

            res.status(200).json({ success: true, data: { rfq, quotations, myQuotation } });
        },

        async create(req, res) {
            const { deadline, ...rest } = req.body;
            const rfq = await prisma.rFQ.create({
                data: { ...rest, targetBudget: rest.targetBudget ?? null, deadline: new Date(deadline), status: 'OPEN', buyerId: req.user.id },
                include: { buyer: { select: BUYER_PUBLIC } },
            });
            realtime.broadcastRole('SUPPLIER', 'rfq_created', {
                message: `New RFQ posted: "${rfq.title}" in ${rfq.category}`,
                rfq,
            });
            res.status(201).json({ success: true, message: 'RFQ created successfully.', data: { rfq } });
        },

        async update(req, res) {
            const existing = await ownedRfq(req);
            if (existing.status === 'AWARDED') throw conflict('An awarded RFQ can no longer be edited.');

            const { deadline, ...rest } = req.body;
            const rfq = await prisma.rFQ.update({
                where: { id: existing.id },
                data: { ...rest, ...(deadline ? { deadline: new Date(deadline) } : {}) },
            });
            realtime.broadcastAll('rfq_updated', { id: rfq.id, title: rfq.title, status: rfq.status });
            res.status(200).json({ success: true, message: 'RFQ updated successfully.', data: { rfq } });
        },

        async remove(req, res) {
            const existing = await ownedRfq(req);
            if (existing.status === 'AWARDED') {
                throw conflict('An awarded RFQ is part of your purchasing record and cannot be deleted. Close it instead.');
            }
            await prisma.rFQ.delete({ where: { id: existing.id } });
            realtime.broadcastAll('rfq_deleted', { id: existing.id });
            res.status(200).json({ success: true, message: 'RFQ deleted successfully.' });
        },

        async mine(req, res) {
            const rfqs = await prisma.rFQ.findMany({
                where: { buyerId: req.user.id },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: MAX_BUYER_RFQS,
                include: {
                    _count: { select: { quotations: true } },
                    quotations: { select: { id: true, price: true, status: true } },
                },
            });
            res.status(200).json({ success: true, data: { rfqs } });
        },
    };
}
