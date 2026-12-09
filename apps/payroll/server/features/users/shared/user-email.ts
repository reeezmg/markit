import { normalizeEmail } from '../../../../features/users/index/utils/email';

/** Shared by every account-creation flow; hold until the surrounding transaction commits. */
export async function lockUserEmail(db: any, value: string) {
    const email = normalizeEmail(value);
    await db.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `user-email:${email}`);
    return email;
}
