import { z } from 'zod';
import { accountantPrisma as db, context } from './context';

export const partyKindSchema = z.enum(['client', 'investor', 'distributor', 'user', 'contact']);
export type PartyKind = z.infer<typeof partyKindSchema>;
export const statementPartyKindSchema = z.enum([...partyKindSchema.options, 'creditAccount']);
type PartyDirectoryEntry = { id: string; kind: z.infer<typeof statementPartyKindSchema>; name: string; detail: string | null };

export async function findCompanyParties({ kind = null, id = null, search = '', limit = null }: {
  kind?: PartyDirectoryEntry['kind'] | null; id?: string | null; search?: string; limit?: number | null;
} = {}): Promise<PartyDirectoryEntry[]> {
  return db.$queryRawUnsafe(`SELECT id,name,kind,detail FROM (
    SELECT cl.id,cl.name,'client' AS kind,cl.phone AS detail FROM clients cl
    JOIN company_clients cc ON cc.client_id=cl.id WHERE cc.company_id=$1
    UNION ALL SELECT id,name,'investor',COALESCE(NULLIF(profile->>'email',''),profile->>'phone')
      FROM accountant_v2_investors WHERE company_id=$1
    UNION ALL SELECT d.id,d.name,'distributor',d.gstin FROM distributors d
    JOIN distributor_companies dc ON dc.distributor_id=d.id WHERE dc.company_id=$1
    UNION ALL SELECT user_id,COALESCE(NULLIF(name,''),user_id),'user',COALESCE(NULLIF(phone,''),code::text)
      FROM company_users WHERE company_id=$1 AND NOT deleted
    UNION ALL SELECT id,name,'contact',COALESCE(NULLIF(phone,''),email) FROM accountant_v2_accountant_contact
      WHERE company_id=$1 AND deleted_at IS NULL
    UNION ALL SELECT id,name,'creditAccount',COALESCE(NULLIF(phone,''),account_number::text) FROM accounts
      WHERE company_id=$1 AND $2::text='creditAccount'
    ) AS parties
    WHERE ($2::text IS NULL OR kind=$2) AND ($3::text IS NULL OR id=$3)
      AND ($4::text='' OR strpos(lower(name),lower($4))>0 OR strpos(lower(detail),lower($4))>0)
    ORDER BY lower(name),id,kind LIMIT $5::int`, context().companyId, kind, id, search, limit);
}

export async function searchCompanyParties(input: unknown, kindSchema: z.ZodType<PartyDirectoryEntry['kind']> = partyKindSchema) {
  const { kind, search } = z.object({ kind: kindSchema, search: z.string().trim().max(100).default('') }).parse(input);
  const pageSize = 50;
  const matches = await findCompanyParties({ kind, search, limit: pageSize + 1 });
  return { data: matches.slice(0, pageSize), more: matches.length > pageSize };
}
