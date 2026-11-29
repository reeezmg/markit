// Task-specific data repair. No schema changes. Default mode only inspects/backups.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import assert from 'node:assert/strict';

const emails = ['irshadshah666@gmail.com', 'shahina@cc.com', 'shailaja@gmail.com'];
const apply = process.argv.includes('--apply');
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 20000 });
const directory = path.resolve('.data/maintenance/user-emails-' + new Date().toISOString().replaceAll(':', '-'));
const report = { apply, backup: directory, changes: [] };
await db.connect();
try {
    await db.query(apply ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query("SET LOCAL statement_timeout='30s'");
    await db.query("SET LOCAL lock_timeout='10s'");
    if (apply) await db.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const users = (await db.query('SELECT * FROM users ORDER BY id')).rows;
    const groups = new Map();
    for (const user of users) {
        const email = user.email.trim().toLowerCase();
        groups.set(email, [...(groups.get(email) || []), user]);
    }
    const duplicates = [...groups].filter(([, rows]) => rows.length > 1);
    assert.deepEqual(duplicates.map(([email]) => email).sort(), [...emails].sort(), 'Duplicate groups changed; inspect before proceeding');
    const mappings = duplicates.map(([email, rows]) => {
        assert.equal(rows.length, 2);
        const keep = rows.find(user => user.email === email);
        assert.ok(keep, 'Must have one already-lowercase survivor');
        return { email, keep: keep.id, remove: rows.find(user => user.id !== keep.id).id };
    });
    const affectedIds = mappings.flatMap(row => [row.keep, row.remove]);
    // Include both declared FK targets and logical actor/owner/push-token references.
    const columns = (await db.query(`SELECT table_name,column_name FROM information_schema.columns
        WHERE table_schema='public' AND data_type='text' AND
        (column_name ~* 'user.?id$' OR column_name ~* '(created_by|updated_by|actor_id|owner_id|from_id)$')
        ORDER BY table_name,column_name`)).rows;
    const backup = { at: new Date().toISOString(), mappings, users, references: [] };
    for (const column of columns) {
        const rows = (await db.query(`SELECT * FROM ${quote(column.table_name)} WHERE ${quote(column.column_name)}=ANY($1::text[])`, [affectedIds])).rows;
        if (rows.length) backup.references.push({ ...column, rows });
    }
    const companies = [...new Set(backup.references.filter(r => r.table_name === 'company_users').flatMap(r => r.rows.map(row => row.company_id)))];
    const financialTables = ['accountant_v2_erp_sources', 'accountant_v2_manual_journals', 'accountant_v2_manual_journal_lines', 'accountant_v2_user_sources'];
    const sourceKeys = [...new Set(backup.references.flatMap(r => r.rows.flatMap(row => {
        if (r.table_name === 'entries') return [`bill:${row.bill_id}`];
        if (r.table_name === 'bills') return [`bill:${row.id}`];
        if (r.table_name === 'expenses') return [`expense:${row.id}`];
        return [];
    })))];
    async function financialSnapshot() {
        const result = {};
        for (const table of financialTables) result[table] = (await db.query(`SELECT count(*)::int AS count FROM ${quote(table)} WHERE company_id=ANY($1::text[])`, [companies])).rows;
        result.sources = (await db.query('SELECT * FROM accountant_v2_erp_sources WHERE company_id=ANY($1::text[]) AND source_key=ANY($2::text[]) ORDER BY company_id,source_key', [companies, sourceKeys])).rows;
        return result;
    }
    backup.financial = await financialSnapshot();
    backup.accountingIdentity = {
        sources: (await db.query("SELECT * FROM accountant_v2_erp_sources WHERE signature #>> '{parties,user,id}'=ANY($1::text[]) ORDER BY company_id,source_key", [affectedIds])).rows,
        lines: (await db.query("SELECT * FROM accountant_v2_manual_journal_lines WHERE source_parties #>> '{user,id}'=ANY($1::text[]) ORDER BY id", [affectedIds])).rows,
    };
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'before.json'), JSON.stringify(backup, null, 2), { mode: 0o600, flag: 'wx' });
    report.mappings = mappings;
    report.normalizedEmails = users.filter(user => user.email !== user.email.trim().toLowerCase() && !mappings.some(m => m.remove === user.id)).length;
    if (!apply) {
        await db.query('ROLLBACK');
        console.log(JSON.stringify(report, null, 2));
    } else {
        // Backups are durably written before the first mutation. Never disable triggers.
        // Retarget the cached identity before deferred ERP hooks compare their signatures.
        // Otherwise an identity-only change would reverse/repost the same expense.
        for (const mapping of mappings) {
            const sources = await db.query("UPDATE accountant_v2_erp_sources SET signature=jsonb_set(signature,'{parties,user,id}',to_jsonb($1::text)) WHERE signature #>> '{parties,user,id}'=$2", [mapping.keep, mapping.remove]);
            const lines = await db.query("UPDATE accountant_v2_manual_journal_lines SET source_parties=jsonb_set(source_parties,'{user,id}',to_jsonb($1::text)) WHERE source_parties #>> '{user,id}'=$2", [mapping.keep, mapping.remove]);
            report.changes.push({ table: 'accountant_v2_erp_sources', rows: sources.rowCount }, { table: 'accountant_v2_manual_journal_lines', rows: lines.rowCount });
        }
        for (const mapping of mappings) {
            const memberships = (await db.query('SELECT * FROM company_users WHERE user_id=$1', [mapping.remove])).rows;
            for (const member of memberships) {
                const retained = await db.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [member.company_id, mapping.keep]);
                if (!retained.rowCount) {
                    // Existing ON UPDATE CASCADE relations preserve composite membership history.
                    await db.query('UPDATE company_users SET user_id=$1 WHERE company_id=$2 AND user_id=$3', [mapping.keep, member.company_id, mapping.remove]);
                }
            }
            for (const column of columns.filter(c => c.table_name !== 'company_users')) {
                const result = await db.query(`UPDATE ${quote(column.table_name)} SET ${quote(column.column_name)}=$1 WHERE ${quote(column.column_name)}=$2`, [mapping.keep, mapping.remove]);
                if (result.rowCount) report.changes.push({ table: column.table_name, column: column.column_name, rows: result.rowCount });
            }
            await db.query('DELETE FROM company_users WHERE user_id=$1', [mapping.remove]);
            const deleted = await db.query('DELETE FROM users WHERE id=$1 RETURNING id', [mapping.remove]);
            assert.equal(deleted.rowCount, 1);
        }
        const normalized = await db.query('UPDATE users SET email=lower(btrim(email)) WHERE email<>lower(btrim(email))');
        assert.equal(normalized.rowCount, report.normalizedEmails);
        // Fire deferred source hooks now and reject any unintended financial rewrite.
        await db.query('SET CONSTRAINTS ALL IMMEDIATE');
        function remapIdentity(row, key) {
            const result = structuredClone(row);
            const user = key === 'signature' ? result.signature?.parties?.user : result.source_parties?.user;
            const mapping = mappings.find(m => m.remove === user?.id);
            if (mapping) user.id = mapping.keep;
            return result;
        }
        const expectedFinancial = { ...backup.financial, sources: backup.financial.sources.map(row => remapIdentity(row, 'signature')) };
        assert.deepEqual(await financialSnapshot(), expectedFinancial, 'Financial history changed; rolling back the repair');
        const actualSources = (await db.query("SELECT * FROM accountant_v2_erp_sources WHERE signature #>> '{parties,user,id}'=ANY($1::text[]) ORDER BY company_id,source_key", [mappings.map(m => m.keep)])).rows;
        const actualLines = (await db.query("SELECT * FROM accountant_v2_manual_journal_lines WHERE source_parties #>> '{user,id}'=ANY($1::text[]) ORDER BY id", [mappings.map(m => m.keep)])).rows;
        assert.deepEqual(actualSources, backup.accountingIdentity.sources.map(row => remapIdentity(row, 'signature')));
        assert.deepEqual(actualLines, backup.accountingIdentity.lines.map(row => remapIdentity(row, 'source_parties')));
        // Check every original dependent row still exists with only the requested user ID changed.
        for (const reference of backup.references.filter(r => r.table_name !== 'company_users')) {
            const actual = (await db.query(`SELECT * FROM ${quote(reference.table_name)} WHERE ${quote(reference.column_name)}=ANY($1::text[])`, [mappings.map(m => m.keep)])).rows;
            const expected = reference.rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => {
                const mapping = columns.some(c => c.table_name === reference.table_name && c.column_name === key) && mappings.find(m => m.remove === value);
                return [key, mapping ? mapping.keep : value];
            })));
            const ordered = rows => rows.map(row => JSON.stringify(Object.fromEntries(Object.entries(row).sort(([a], [b]) => a.localeCompare(b))))).sort();
            assert.deepEqual(ordered(actual), ordered(expected), `History mismatch in ${reference.table_name}`);
        }
        const remaining = (await db.query(`SELECT lower(btrim(email)) FROM users GROUP BY lower(btrim(email)) HAVING count(*)>1`)).rowCount;
        const uppercase = (await db.query('SELECT 1 FROM users WHERE email<>lower(btrim(email))')).rowCount;
        assert.equal(remaining, 0); assert.equal(uppercase, 0);
        assert.equal(Number((await db.query('SELECT count(*) AS n FROM users')).rows[0].n), users.length - mappings.length);
        const originalMembers = backup.references.find(r => r.table_name === 'company_users').rows;
        for (const mapping of mappings) {
            const before = originalMembers.filter(row => [mapping.keep, mapping.remove].includes(row.user_id));
            for (const companyId of new Set(before.map(row => row.company_id))) {
                const expected = before.find(row => row.company_id === companyId && row.user_id === mapping.keep)
                    ?? { ...before.find(row => row.company_id === companyId), user_id: mapping.keep };
                const actual = (await db.query('SELECT * FROM company_users WHERE company_id=$1 AND user_id=$2', [companyId, mapping.keep])).rows[0];
                assert.deepEqual(actual, expected, 'Company membership fields must be preserved');
            }
        }
        for (const mapping of mappings) {
            const retained = (await db.query('SELECT * FROM users WHERE id=$1', [mapping.keep])).rows[0];
            assert.deepEqual(retained, users.find(user => user.id === mapping.keep), 'Surviving credentials/profile must stay unchanged');
            for (const column of columns) assert.equal((await db.query(`SELECT 1 FROM ${quote(column.table_name)} WHERE ${quote(column.column_name)}=$1 LIMIT 1`, [mapping.remove])).rowCount, 0);
        }
        await db.query('COMMIT');
        report.verified = { users: users.length - mappings.length, duplicateEmails: 0, nonCanonicalEmails: 0, financialHistoryUnchanged: true, dependentRowsPreserved: true };
        fs.writeFileSync(path.join(directory, 'result.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
        console.log(JSON.stringify(report, null, 2));
    }
} catch (error) {
    await db.query('ROLLBACK');
    console.error(JSON.stringify({ error: error.message, code: error.code, backup: directory, committed: false }));
    process.exitCode = 1;
} finally { await db.end(); }
