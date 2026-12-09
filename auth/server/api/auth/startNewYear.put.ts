import { createError, defineEventHandler } from 'h3';

export default defineEventHandler(async event => {
  await useAuthSession(event);
  throw createError({ statusCode: 410, statusMessage: 'Use Finance year-end closing. The legacy closing-date setting is retired.' });
});
