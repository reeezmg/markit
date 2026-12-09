import { defineEventHandler, readBody } from 'h3'
import { prisma } from '~/server/prisma'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { saveAttendanceRequest } from '~/apps/payroll/server/features/users/shared/attendance-request'
export default defineEventHandler(async event => {
    const session = await useCompanyRequestSession(event)
    const body = await readBody(event)
    return prisma.$transaction(tx => saveAttendanceRequest(tx, session.data, body), { isolationLevel: 'Serializable' })
})
