import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { pool } from '../server/db'
import { prisma } from '../server/prisma'

export function mockCompanySettings(test: TestContext, companyId: string) {
  const company = prisma.company
  const expenseCategory = prisma.expenseCategory
  const findCompany = company.findUniqueOrThrow
  const findCategory = expenseCategory.findFirst
  company.findUniqueOrThrow = (async ({ where }: any) => {
    assert.equal(where.id, companyId)
    return { id: companyId, currency: 'INR', generalPreferences: [] }
  }) as typeof findCompany
  expenseCategory.findFirst = (async () => null) as typeof findCategory
  test.after(() => {
    company.findUniqueOrThrow = findCompany
    expenseCategory.findFirst = findCategory
  })
  test.mock.method(pool, 'query', async (sql: string, values: unknown[]) => {
    assert.match(sql, /accountant_v2_accountant_audit|accountant_v2_erp_settings/)
    assert.deepEqual(values, [companyId])
    return { rows: [] }
  })
}
