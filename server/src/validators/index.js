import { z } from 'zod';
import { badRequest, validation } from '../errors.js';

const MAX_MONEY = 1_000_000_000_000; // one trillion, far above any real order
const roundCents = (n) => Math.round(n * 100) / 100;

const text = (label, min, max) =>
    z
        .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
        .trim()
        .min(min, min <= 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
        .max(max, `${label} must be at most ${max} characters`);

const money = (label) =>
    z
        .number({ required_error: `${label} is required`, invalid_type_error: `${label} must be a number` })
        .positive(`${label} must be greater than 0`)
        .max(MAX_MONEY, `${label} is too large`)
        .transform(roundCents);

const futureDate = (label) =>
    z
        .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be a date` })
        .refine((v) => !Number.isNaN(Date.parse(v)), `${label} is not a valid date`)
        .refine((v) => Date.parse(v) > Date.now(), `${label} must be in the future`);

// --- Accounts -------------------------------------------------------------
const password = z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters long')
    .refine((v) => Buffer.byteLength(v) <= 72, 'Password must be at most 72 bytes long');

export const registerSchema = z
    .object({
        email: text('Email', 3, 254).toLowerCase().pipe(z.string().email('Enter a valid email address')),
        password,
        name: text('Name', 2, 100),
        companyName: text('Company name', 2, 120),
        role: z.enum(['BUYER', 'SUPPLIER'], { errorMap: () => ({ message: 'Role must be either BUYER or SUPPLIER' }) }),
        phone: z
            .string()
            .trim()
            .regex(/^[0-9+()\-.\s]{6,25}$/, 'Enter a valid phone number')
            .optional()
            .or(z.literal('').transform(() => undefined)),
    })
    .strict();

export const loginSchema = z
    .object({
        email: text('Email', 1, 254).toLowerCase(),
        // No minimum here: accounts made before the length rule must still sign in.
        password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required').max(200),
    })
    .strict();

// --- RFQs -----------------------------------------------------------------
const rfqFields = {
    title: text('Title', 3, 150),
    description: text('Description', 10, 4000),
    category: text('Category', 2, 60),
    quantity: z
        .number({ required_error: 'Quantity is required', invalid_type_error: 'Quantity must be a number' })
        .int('Quantity must be a whole number')
        .positive('Quantity must be greater than 0')
        .max(1_000_000_000, 'Quantity is too large'),
    unit: text('Unit of measurement', 1, 30),
    deliveryLocation: text('Delivery location', 2, 200),
    deadline: futureDate('Deadline'),
    targetBudget: money('Target budget').nullable().optional(),
};

export const rfqSchema = z.object(rfqFields).strict();

export const rfqUpdateSchema = z
    .object({
        ...Object.fromEntries(Object.entries(rfqFields).map(([k, v]) => [k, v.optional()])),
        // AWARDED is reached only by accepting a quotation.
        status: z.enum(['OPEN', 'CLOSED'], { errorMap: () => ({ message: 'Status must be OPEN or CLOSED' }) }).optional(),
    })
    .strict()
    .refine((v) => Object.keys(v).length > 0, 'Send at least one field to change');

export const rfqListQuery = z.object({
    search: z.string().trim().max(100).optional(),
    category: z.string().trim().max(60).optional(),
    status: z.enum(['ALL', 'OPEN', 'CLOSED', 'AWARDED']).optional(),
    sortBy: z.enum(['createdAt', 'deadline', 'quantity', 'targetBudget', 'title']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
});

// --- Quotations -------------------------------------------------------------
export const quotationSchema = z
    .object({
        price: money('Quoted price'),
        deliveryDays: z
            .number({ required_error: 'Delivery time is required', invalid_type_error: 'Delivery time must be a number' })
            .int('Delivery time must be a whole number of days')
            .min(1, 'Delivery time must be at least 1 day')
            .max(730, 'Delivery time cannot be more than 730 days'),
        validUntil: futureDate('Valid until').optional().nullable().or(z.literal('').transform(() => null)),
        notes: text('Notes', 5, 2000),
    })
    .strict();

export const quotationDecisionSchema = z
    .object({
        status: z.enum(['ACCEPTED', 'REJECTED'], { errorMap: () => ({ message: 'Status must be either ACCEPTED or REJECTED.' }) }),
    })
    .strict();

export const idParam = z.coerce.number().int().min(1).max(2_147_483_647);

/** Express middleware: replaces req[source] with the parsed value or answers 422. */
export const validate =
    (schema, source = 'body') =>
    (req, res, next) => {
        const result = schema.safeParse(req[source] ?? {});
        if (result.success) {
            if (source === 'query') Object.defineProperty(req, 'validatedQuery', { value: result.data, configurable: true });
            else req[source] = result.data;
            return next();
        }
        const errors = result.error.issues.map((issue) => ({
            field: issue.path.join('.') || source,
            message: issue.message,
        }));
        return next(validation(errors, errors[0]?.message ?? 'Some fields need attention.'));
    };

/** Parses a numeric :id route parameter or answers 400. */
export function parseId(value, label = 'ID') {
    const parsed = idParam.safeParse(value);
    if (!parsed.success) throw badRequest(`Invalid ${label}.`);
    return parsed.data;
}
