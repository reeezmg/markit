import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { createError, defineEventHandler, readBody } from 'h3';
import { prisma } from '~/server/prisma';
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { printPreference } from '~/apps/erp/server/features/print-design/shared/printTemplateSettings';
import { MAX_PRINT_SETTINGS_BYTES, printSettingsSchema } from '~/apps/erp/features/print-design/shared/utils/print-templates';

export default defineEventHandler(async event => {
  const session = await useCompanyRequestSession(event);
  await requireSalesAction(event, session.data.companyId, 'managePrinterSettings');
  const body = await readBody(event);
  if (Buffer.byteLength(JSON.stringify(body) ?? '') > MAX_PRINT_SETTINGS_BYTES) throw createError({ statusCode: 413, statusMessage: 'Print designs are too large. Use smaller logos.' });
  const parsed = printSettingsSchema.safeParse(body);
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message || 'Invalid print design' });
  const preference = printPreference(session.data.companyId);
  await prisma.$transaction(async tx => {
    const previous = await tx.generalPreference.findUnique({ where: { companyId_pageName_key: preference } });
    if (previous) {
      const backup = printPreference(session.data.companyId, 'templates-backup');
      await tx.generalPreference.upsert({ where: { companyId_pageName_key: backup }, create: { ...backup, value: previous.value! }, update: { value: previous.value! } });
    }
    await tx.generalPreference.upsert({ where: { companyId_pageName_key: preference }, create: { ...preference, value: parsed.data }, update: { value: parsed.data, active: true } });
  });
  return parsed.data;
});
