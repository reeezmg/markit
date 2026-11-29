import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { timestampTargets, renderTimestampMigration, migrationName } from '../scripts/prepare-row-timestamps.mjs';

const meta = JSON.parse(fs.readFileSync('docs/database/dbMeta.json', 'utf8'));
const targets = timestampTargets(meta);
const sql = fs.readFileSync(`prisma/migrations/${migrationName}/migration.sql`, 'utf8');

test('every concrete model and both implicit relationships have timestamp targets', () => {
    const models = Object.entries(meta.models).filter(([, m]) => !m.abstract);
    assert.equal(targets.length, models.length + 2);
    assert.equal(new Set(targets.map(t => t.table)).size, targets.length);
    for (const [name, model] of models) {
        const target = targets.find(t => t.model === name);
        assert.ok(target, name);
        for (const fieldName of ['createdAt', 'updatedAt']) {
            const field = model.fields[fieldName];
            assert.equal(field.type, 'DateTime');
            assert.equal(target[fieldName === 'createdAt' ? 'createdColumn' : 'updatedColumn'], field.column || fieldName);
            if (fieldName === 'updatedAt') {
                assert.ok(field.attributes.includes('@updatedAt'), `${name} must also support Prisma writes`);
                assert.equal(field.default, 'now()');
            }
        }
    }
    for (const name of ['_prisma_migrations', 'spatial_ref_sys']) assert.ok(!targets.some(t => t.table === name));
});

test('legacy timestamp mappings, required document dates and unknown historic user dates are preserved', () => {
    assert.equal(targets.find(t => t.model === 'Notification').updatedColumn, 'updatedAt');
    assert.equal(targets.find(t => t.model === 'CouponClient').createdColumn, 'createdAt');
    assert.equal(targets.find(t => t.model === 'Bill').createdDefault, false);
    assert.equal(meta.models.User.fields.createdAt.required, false);
    assert.equal(meta.models.User.fields.updatedAt.required, false);
    assert.equal(targets.find(t => t.model === 'User').createdType, 'timestamp(3) with time zone');
    assert.equal(targets.find(t => t.model === 'EditSession').createdType, 'timestamp(6) with time zone');
});

test('prepared SQL matches the source manifest and does not backfill or rewrite business records', () => {
    assert.equal(sql, renderTimestampMigration(targets));
    const manifest = JSON.parse(fs.readFileSync(`prisma/migrations/${migrationName}/targets.json`, 'utf8'));
    assert.deepEqual(manifest, targets);
    assert.match(sql, /BEGIN;[\s\S]*COMMIT;/);
    assert.match(sql, /ADD COLUMN %I %s/);
    assert.doesNotMatch(sql, /ADD COLUMN[^\n]*DEFAULT/);
    assert.doesNotMatch(sql, /(?:UPDATE\s+(?:public\.|["a-z_]+)\s+SET|DISABLE TRIGGER|session_replication_role|DROP TABLE|TRUNCATE)/i);
    assert.match(sql, /to_jsonb\(NEW\) IS DISTINCT FROM to_jsonb\(OLD\)/);
    assert.match(sql, /AT TIME ZONE 'UTC'/);
    assert.match(sql, /BEFORE UPDATE/);
    assert.match(sql, /RAISE EXCEPTION 'Timestamp prerequisite table missing/);
});
