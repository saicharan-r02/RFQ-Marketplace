import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { parseId } from '../validators/index.js';

const SUPPLIER_CONTACT = { id: true, name: true, companyName: true, email: true, phone: true };
const RFQ_BRIEF = { id: true, title: true, buyerId: true, status: true };
const MAX_SUPPLIER_QUOTES = 500;

const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function quotationController({ prisma, realtime }) {
    return {
        async submit(req, res) {
            const rfqId = parseId(req.params.rfqId, 'RFQ ID');
            const supplierId = req.user.id;
            const { price, deliveryDays, validUntil, notes } = req.body;

            const rfq = await prisma.rFQ.findUnique({ where: { id: rfqId } });
            if (!rfq) throw notFound('RFQ');
            if (rfq.status !== 'OPEN') throw badRequest(`Cannot submit quote. This RFQ is ${rfq.status.toLowerCase()}.`);
            if (Date.now() > rfq.deadline.getTime()) {
                throw badRequest('The deadline for submitting quotations on this RFQ has expired.');
            }
            if (rfq.buyerId === supplierId) throw badRequest('You cannot submit a quote for your own RFQ.');

            let quotation;
            try {
                quotation = await prisma.quotation.create({
                    data: { rfqId, supplierId, price, deliveryDays, validUntil: validUntil ? new Date(validUntil) : null, notes, status: 'PENDING' },
                    include: { supplier: { select: SUPPLIER_CONTACT }, rfq: { select: RFQ_BRIEF } },
                });
            } catch (err) {
                // The unique (rfqId, supplierId) index is what really prevents a second bid,
                // including two requests arriving at the same moment.
                if (err?.code === 'P2002') {
                    throw conflict('You already submitted a quotation for this RFQ. Open the RFQ to review it.');
                }
                throw err;
            }

            realtime.sendToUser(rfq.buyerId, 'new_quotation', {
                message: `New quotation of ${money(price)} received for "${rfq.title}" from ${req.user.companyName}`,
                quotationId: quotation.id,
                rfqId,
                quotation,
            });
            res.status(201).json({ success: true, message: 'Quotation submitted successfully.', data: { quotation } });
        },

        /**
         * Accepts or rejects a quotation.
         *  - Only a pending quotation can be decided; a decision is final.
         *  - Accepting awards the RFQ and rejects every other pending quotation,
         *    all in one transaction while the RFQ row is locked, so two buyers'
         *    clicks (or two tabs) can never award it twice.
         */
        async decide(req, res) {
            const id = parseId(req.params.id, 'quotation ID');
            const { status } = req.body;

            const found = await prisma.quotation.findUnique({ where: { id }, include: { rfq: { select: { id: true, buyerId: true } } } });
            if (!found) throw notFound('Quotation');
            if (found.rfq.buyerId !== req.user.id) throw forbidden('You do not own the RFQ for this quotation.');

            const outcome = await prisma.$transaction(async (tx) => {
                await tx.$queryRaw`SELECT "id" FROM "RFQ" WHERE "id" = ${found.rfqId} FOR UPDATE`;
                const current = await tx.quotation.findUnique({ where: { id }, include: { rfq: true } });
                if (!current) throw notFound('Quotation');
                if (current.status !== 'PENDING') {
                    throw conflict(`This quotation was already ${current.status.toLowerCase()}.`);
                }

                if (status === 'REJECTED') {
                    const quotation = await tx.quotation.update({
                        where: { id },
                        data: { status: 'REJECTED' },
                        include: { supplier: { select: SUPPLIER_CONTACT }, rfq: { select: RFQ_BRIEF } },
                    });
                    return { quotation, rfq: current.rfq, autoRejected: [] };
                }

                if (current.rfq.status !== 'OPEN') {
                    throw conflict(`This RFQ is ${current.rfq.status.toLowerCase()}. Only an open RFQ can award a quotation.`);
                }
                const others = await tx.quotation.findMany({
                    where: { rfqId: current.rfqId, id: { not: id }, status: 'PENDING' },
                    select: { id: true, supplierId: true },
                });
                const quotation = await tx.quotation.update({
                    where: { id },
                    data: { status: 'ACCEPTED' },
                    include: { supplier: { select: SUPPLIER_CONTACT }, rfq: { select: RFQ_BRIEF } },
                });
                if (others.length) {
                    await tx.quotation.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { status: 'REJECTED' } });
                }
                const rfq = await tx.rFQ.update({ where: { id: current.rfqId }, data: { status: 'AWARDED' } });
                return { quotation, rfq, autoRejected: others };
            });

            const { quotation, rfq, autoRejected } = outcome;
            const accepted = quotation.status === 'ACCEPTED';
            realtime.sendToUser(quotation.supplierId, 'quotation_status_updated', {
                message: accepted ? `Your quotation for "${rfq.title}" was accepted.` : `Your quotation for "${rfq.title}" was rejected.`,
                quotationId: quotation.id,
                rfqId: rfq.id,
                status: quotation.status,
                rfqStatus: rfq.status,
            });
            for (const other of autoRejected) {
                realtime.sendToUser(other.supplierId, 'quotation_status_updated', {
                    message: `"${rfq.title}" was awarded to another supplier, so your quotation was closed.`,
                    quotationId: other.id,
                    rfqId: rfq.id,
                    status: 'REJECTED',
                    rfqStatus: rfq.status,
                });
            }

            res.status(200).json({
                success: true,
                message: `Quotation ${quotation.status.toLowerCase()} successfully.`,
                data: { quotation, rfq, autoRejected: autoRejected.length },
            });
        },

        async mine(req, res) {
            const quotations = await prisma.quotation.findMany({
                where: { supplierId: req.user.id },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: MAX_SUPPLIER_QUOTES,
                include: {
                    rfq: { include: { buyer: { select: { id: true, companyName: true, name: true, email: true } } } },
                },
            });
            res.status(200).json({ success: true, data: { quotations } });
        },
    };
}
