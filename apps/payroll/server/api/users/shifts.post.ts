import { defineEventHandler, readBody, createError } from 'h3'
import { prisma } from '~/server/prisma'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { validateShiftSettings, appendShiftVersion } from '~/apps/payroll/server/features/users/shared/shift-settings'
import { localDateKey } from '~/apps/payroll/features/users/shared/utils/shift-policy'

export default defineEventHandler(async event => {
    const session = await useCompanyRequestSession(event)
    if (!['admin', 'manager', 'accountant'].includes(session.data.role)) throw createError({ statusCode: 403, statusMessage: 'Shift management access required' })
    const body = await readBody(event)
    const data = validateShiftSettings(body)
    const policyHistory = appendShiftVersion(null, data, body.effectiveFrom ?? localDateKey(new Date()))
    const shift = await prisma.shift.create({ data: { ...data, companyId: session.data.companyId, policyHistory } })
    return { shift }
})
