import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { createError } from 'h3';
import { Prisma } from '@prisma/client';
import { normalizeEmail } from '../apps/payroll/features/users/index/utils/email';
import { lockUserEmail } from '../apps/payroll/server/features/users/shared/user-email';
import { addCompanyUser } from '../server/utils/add-company-user';
import { appendCompanyWhere } from '../utils/companyWhere';
import { z } from 'zod';

function load(file: string, bindings: Record<string, unknown>, names: string) {
    const js = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText.replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?\r?\n/gm, '')
        .replace(/export (async )?function /g, '$1function ').replace(/export default /g, 'const defaultHandler = ');
    return new Function(...Object.keys(bindings), js + `;return {${names}};`)(...Object.values(bindings));
}

// In-memory transaction fixture: exercises real services without database access or DDL.
function fixture() {
    const users: any[] = [], members: any[] = [], companies: any[] = [];
    let counter = 1, tail = Promise.resolve();
    const db: any = {
        $executeRawUnsafe: async (_sql: string, key: string) => { assert.match(key, /^user-email:[a-z@.]+$/); },
        user: {
            findFirst: async ({ where }: any) => users.find(u => normalizeEmail(u.email) === where.email.equals) ?? null,
            create: async ({ data }: any) => { const user = { id: `user-${users.length + 1}`, ...data }; users.push(user); return user; },
            update: async ({ where, data }: any) => {
                members.push({ ...data.companies.create[0], userId: where.id });
            },
        },
        company: {
            update: async () => ({ userCodeCounter: ++counter }),
            create: async () => { const c = { id: `company-${companies.length + 1}` }; companies.push(c); return c; },
        },
        companyUser: {
            findUnique: async ({ where }: any) => members.find(m => m.companyId === where.companyId_userId.companyId && m.userId === where.companyId_userId.userId) ?? null,
            create: async ({ data }: any) => { members.push(data); return data; },
            update: async ({ where, data }: any) => Object.assign(members.find(m => m.companyId === where.companyId_userId.companyId && m.userId === where.companyId_userId.userId), data),
            findFirst: async () => ({ userId: users[0].id }),
        },
        expenseCategory: { create: async () => ({}) }, pipeline: { create: async () => ({}) },
    };
    db.$transaction = (run: any) => {
        const result = tail.then(async () => {
            const snapshot = structuredClone({ users, members, companies, counter });
            try { return await run(db); } catch (e) {
                users.splice(0, users.length, ...snapshot.users); members.splice(0, members.length, ...snapshot.members);
                companies.splice(0, companies.length, ...snapshot.companies); counter = snapshot.counter; throw e;
            }
        });
        tail = result.then(() => {}, () => {}); return result;
    };
    return { db, users, members, companies };
}
const input = { email: ' Person@Example.COM ', name: 'Person', role: 'user' as const, phone: '', openingBalance: 0, companyId: 'branch-a' };

test('normalization and advisory locks use one key for every casing', async () => {
    const keys: string[] = [];
    const db = { $executeRawUnsafe: async (_sql: string, key: string) => keys.push(key) };
    assert.equal(await lockUserEmail(db, ' Person@Example.COM '), 'person@example.com');
    await lockUserEmail(db, 'person@example.com');
    assert.deepEqual(keys, ['user-email:person@example.com', 'user-email:person@example.com']);
    assert.equal(normalizeEmail(null), '');
});

test('staff addition reuses a mixed-case global user without changing credentials', async () => {
    const f = fixture(); f.users.push({ id: 'existing', email: 'Person@Example.COM', password: 'unchanged' });
    const result = await addCompanyUser(f.db, input);
    assert.deepEqual(result, { userId: 'existing', reused: true, restored: false });
    assert.equal(f.users.length, 1); assert.equal(f.users[0].password, 'unchanged');
    assert.equal(f.members[0].companyId, 'branch-a');
});

test('simultaneous staff requests in different companies reuse one lowercase identity', async () => {
    const f = fixture();
    await Promise.all([addCompanyUser(f.db, input), addCompanyUser(f.db, { ...input, email: 'person@example.com', companyId: 'branch-b' })]);
    assert.equal(f.users.length, 1); assert.equal(f.users[0].email, 'person@example.com');
    assert.equal(f.members.length, 2); assert.equal(f.members[0].userId, f.members[1].userId);
});

test('same-company duplicate rejects; a deleted membership is restored with history fields intact', async () => {
    const f = fixture(); await addCompanyUser(f.db, input);
    await assert.rejects(addCompanyUser(f.db, input), /already belongs/);
    assert.equal(f.members.length, 1);
    Object.assign(f.members[0], { deleted: true, code: 88, openingBalance: 400 });
    const result = await addCompanyUser(f.db, { ...input, openingBalance: 0 });
    assert.equal(result.restored, true); assert.equal(f.members.length, 1);
    assert.equal(f.members[0].code, 88); assert.equal(f.members[0].openingBalance, 400);
    assert.equal(f.members[0].deleted, false);
});

test('registration rechecks existing identity under the lock and rejects a different password before company creation', async () => {
    const f = fixture(); f.users.push({ id: 'existing', email: 'Person@Example.COM', password: 'correct-hash' });
    const { registerCompanyWithOwner, findUserByEmail } = load('auth/server/utils/db.ts', {
        prisma: f.db, normalizeEmail, lockUserEmail, createError, initializeNewCompanyAccounts: async () => {},
    }, 'registerCompanyWithOwner,findUserByEmail');
    assert.equal((await findUserByEmail(' PERSON@EXAMPLE.COM ')).id, 'existing');
    await assert.rejects(registerCompanyWithOwner({ company: {}, email: input.email, hashedPassword: 'wrong', name: 'Person' }), /Password doesn't match/);
    assert.equal(f.companies.length, 0);
    await registerCompanyWithOwner({ company: {}, email: input.email, hashedPassword: 'correct-hash', name: 'Person' });
    assert.equal(f.users.length, 1); assert.equal(f.members[0].userId, 'existing');
});

test('staff creation followed by registration shares the identity and verifies its password', async () => {
    const f = fixture(); await addCompanyUser(f.db, input);
    const { registerCompanyWithOwner } = load('auth/server/utils/db.ts', {
        prisma: f.db, normalizeEmail, lockUserEmail, createError, initializeNewCompanyAccounts: async () => {},
    }, 'registerCompanyWithOwner');
    await registerCompanyWithOwner({ company: {}, email: 'PERSON@EXAMPLE.COM', hashedPassword: createHash('sha512').update('person@example.com').digest('hex'), name: 'Person' });
    assert.equal(f.users.length, 1); assert.equal(f.companies.length, 1);
});

test('generated model writes cannot bypass email identity creation, including nested and bulk variants', async () => {
    const { scopeOrganizationModelReads } = load('server/utils/organizationModelScope.ts', {
        Prisma, createError, appendCompanyWhere, prisma: {}, prepareItemStockWrite: () => {},
    }, 'scopeOrganizationModelReads');
    const noWrite = async () => { throw Error('Unexpected unguarded write'); };
    const db: any = { user: { create: noWrite, createMany: noWrite, createManyAndReturn: noWrite, upsert: noWrite, update: noWrite }, companyUser: { create: noWrite } };
    db.$transaction = async (run: any) => run(db);
    const scoped = scopeOrganizationModelReads(db, 'branch-a', ['branch-a']);
    for (const op of ['create','createMany','createManyAndReturn','upsert']) await assert.rejects(scoped.user[op]({ data: { email: input.email } }), /create or reuse/);
    await assert.rejects(scoped.user.update({ where: { id: 'existing' }, data: { email: input.email } }), /create or reuse/);
    await assert.rejects(scoped.companyUser.create({ data: { companyId: 'branch-a', user: { create: { email: input.email } } } }), /create or reuse/);
});

test('staff API validates email/roles and uses the authorized form company', async () => {
    let role = 'admin', body: any = { ...input, companyId: 'untrusted-company' };
    const calls: any[] = [];
    const { defaultHandler: handler } = load('apps/payroll/server/api/users/add.post.ts', {
        z, normalizeEmail, createError, defineEventHandler: (fn: any) => fn,
        readBody: async () => body,
        useCompanyRequestSession: async () => ({ data: { role, companyId: 'authorized-company' } }),
        prisma: {}, addCompanyUser: async (_db: any, input: any) => { calls.push(input); return { userId: 'existing', reused: true }; },
    }, 'defaultHandler');
    await handler({});
    assert.equal(calls[0].email, 'person@example.com');
    assert.equal(calls[0].companyId, 'authorized-company');
    body = { ...input, email: 'invalid' };
    await assert.rejects(handler({}), (err: any) => err.statusCode === 400);
    body = { ...input, role: 'admin' }; role = 'manager';
    await assert.rejects(handler({}), (err: any) => err.statusCode === 403);
    role = 'user';
    await assert.rejects(handler({}), (err: any) => err.statusCode === 403);
    assert.equal(calls.length, 1);
});
