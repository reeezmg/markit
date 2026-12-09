import { defineEventHandler, readBody, createError } from 'h3';
import { z } from 'zod';
import { prisma } from '~/server/prisma';
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { addCompanyUser } from '~/server/utils/add-company-user';
import { normalizeEmail } from '~/apps/payroll/features/users/index/utils/email';

const schema = z.object({
    email: z.preprocess(normalizeEmail, z.string().email()),
    name: z.string().trim().min(1).max(150),
    role: z.enum(['admin', 'manager', 'biller', 'accountant', 'investor', 'user']),
    phone: z.string().trim().max(50).optional(),
    openingBalance: z.number().finite().default(0),
});

export default defineEventHandler(async event => {
    const session = await useCompanyRequestSession(event);
    if (!['admin', 'manager'].includes(session.data.role)) {
        throw createError({ statusCode: 403, statusMessage: 'Staff management access required' });
    }
    const parsed = schema.safeParse(await readBody(event));
    if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Enter a valid email, name and staff details' });
    if (parsed.data.role === 'admin' && session.data.role !== 'admin') {
        throw createError({ statusCode: 403, statusMessage: 'Only an admin can add an admin' });
    }
    return addCompanyUser(prisma, { ...parsed.data, companyId: session.data.companyId });
});
