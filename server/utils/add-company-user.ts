import { createHash } from 'node:crypto';
import { createError } from 'h3';
import type { PrismaClient, UserRole } from '@prisma/client';
import { lockUserEmail } from '../../apps/payroll/server/features/users/shared/user-email';

export async function addCompanyUser(db: PrismaClient, input: {
    companyId: string; email: string; name: string; role: UserRole;
    phone?: string; openingBalance: number;
}) {
    return db.$transaction(async tx => {
        // Serialize code allocation with other staff additions to this company.
        const company = await tx.company.update({
            where: { id: input.companyId }, data: { userCodeCounter: { increment: 1 } },
            select: { userCodeCounter: true },
        });
        const email = await lockUserEmail(tx, input.email);
        const existing = await tx.user.findFirst({
            where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true },
        });
        const user = existing ?? await tx.user.create({
            data: { email, password: createHash('sha512').update(email).digest('hex') }, select: { id: true },
        });
        const where = { companyId_userId: { companyId: input.companyId, userId: user.id } };
        const membership = await tx.companyUser.findUnique({ where });
        if (membership && !membership.deleted) {
            throw createError({ statusCode: 409, statusMessage: 'This email already belongs to a user in this company. Edit the existing user.' });
        }
        const fields = { name: input.name, phone: input.phone || null, role: input.role };
        if (membership) {
            // Restore the same membership and its ledger identity; retain code/opening balance.
            await tx.companyUser.update({ where, data: { ...fields, deleted: false, status: true } });
        } else {
            await tx.companyUser.create({ data: {
                ...fields, companyId: input.companyId, userId: user.id,
                code: company.userCodeCounter - 1, openingBalance: input.openingBalance,
            } });
        }
        return { userId: user.id, reused: !!existing, restored: !!membership };
    }, { maxWait: 10000, timeout: 20000 });
}
