import { createError, defineEventHandler } from 'h3';
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';

/** Retired: issued bill numbers must never be rewritten by a year-end action. */
export default defineEventHandler(async event => {
  await useCompanyRequestSession(event);
  throw createError({ statusCode: 410, statusMessage: 'Use Finance year-end closing. Existing bill numbers and counters are preserved.' });
});
