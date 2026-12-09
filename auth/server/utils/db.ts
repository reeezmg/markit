import type { Address } from '@prisma/client';
import { prisma } from '~/server/prisma';
import type { Prisma } from '@prisma/client';
import { initializeNewCompanyAccounts } from '~/apps/finance/server/features/accountant/shared/company-account-defaults';
import { normalizeEmail } from '~/apps/payroll/features/users/index/utils/email';
import { lockUserEmail } from '~/apps/payroll/server/features/users/shared/user-email';
import { createError } from 'h3';


export async function findUserByEmail(email: string) {
    return prisma.user.findFirst({
        where: { email: { equals: normalizeEmail(email), mode: 'insensitive' } },
        include:{ 
                companies:{ 
                        include:{ 
                            company: {
                                include:{
                                    pipeline:true,
                                    productinput: true,
                                    variantinput: true,
                                    address:true,
                                }
                            } 

                        } 
                    } 
            },
    });
}

export async function findUserById(id: string) {
    return prisma.user.findUnique({
        where: { id },
    });
}

/**
 * Creates a company plus everything a new company needs (owner CompanyUser link,
 * default 'Purchase' expense category, pipeline) in a single transaction.
 * If any step fails, nothing is persisted — no orphan company or user is left behind.
 */
export async function registerCompanyWithOwner(params: {
    company: Prisma.CompanyCreateInput;
    email: string;
    hashedPassword: string;
    name: string;
}) {
    const { company, hashedPassword, name } = params;

    return prisma.$transaction(
        async (tx) => {
            const email = await lockUserEmail(tx, params.email);
            // Recheck after the lock: a simultaneous staff/registration request may have created it.
            const existingUser = await tx.user.findFirst({
                where: { email: { equals: email, mode: 'insensitive' } },
                select: { id: true, password: true },
            });
            if (existingUser && existingUser.password !== hashedPassword) {
                throw createError({ statusCode: 401, message: "Password doesn't match." });
            }
            const createdCompany = await tx.company.create({
                data: company,
            });

            const companyUser = {
                company: { connect: { id: createdCompany.id } },
                role: 'admin' as const,
                code: 1,
                name,
            };

            if (existingUser) {
                await tx.user.update({
                    where: { id: existingUser.id },
                    data: { companies: { create: [companyUser] } },
                });
            } else {
                await tx.user.create({
                    data: {
                        email,
                        password: hashedPassword,
                        companies: { create: [companyUser] },
                    },
                });
            }

            await tx.expenseCategory.create({
                data: {
                    name: 'Purchase',
                    companyId: createdCompany.id,
                    status: true,
                },
            });

            await tx.pipeline.create({
                data: { company: { connect: { id: createdCompany.id } } },
            });
            const owner = await tx.companyUser.findFirst({ where: { companyId: createdCompany.id, role: 'admin' }, select: { userId: true } });
            await initializeNewCompanyAccounts(tx, createdCompany.id, owner!.userId);

            return createdCompany;
        },
        { maxWait: 10000, timeout: 20000 },
    );
}

export async function updatePassword(id: string,password:string) {
    return prisma.user.update({
        where: { id },
            data: {
               password: password,
            },
    });
}

export async function createAddress(address: Omit<Address, 'id'>) {
    return prisma.address.create({
        data: address,
    });
}

export async function getPurchaseExpenseCategoryId(companyId: string) {
  const category = await prisma.expenseCategory.findFirst({
    where: {
      name: 'Purchase',
      companyId,
    },
    select: {
      id: true,
    },
  });

  if (!category) {
    throw new Error('Purchase expense category not found for company');
  }

  return category.id;
}
