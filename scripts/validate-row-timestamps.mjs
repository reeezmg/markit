// Offline schema validation: never generate active clients or contact the database.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { timestampTargets } from './prepare-row-timestamps.mjs';

const require = createRequire(import.meta.url);
const { loadDocument } = require('zenstack/cli/cli-util');
const { PrismaSchemaGenerator } = require('zenstack/plugins/prisma/schema-generator');
const { getDMMF } = require('@prisma/internals');
const root = path.resolve(import.meta.dirname, '..');
const schemaPath = path.join(root, 'schema.zmodel');
const output = path.join(root, '.data/timestamps/schema.prisma');
fs.mkdirSync(path.dirname(output), { recursive: true });
const model = await loadDocument(schemaPath);
await new PrismaSchemaGenerator(model).generate({ schemaPath, output });
const generated = fs.readFileSync(output, 'utf8');
const dmmf = await getDMMF({ datamodel: generated });
const meta = JSON.parse(fs.readFileSync(path.join(root, 'docs/database/dbMeta.json'), 'utf8'));
const targets = timestampTargets(meta).filter(t => t.model);
assert.equal(dmmf.datamodel.models.length, targets.length);
for (const target of targets) {
    const actual = dmmf.datamodel.models.find(m => m.name === target.model);
    assert.ok(actual, target.model);
    for (const fieldName of ['createdAt', 'updatedAt']) {
        const field = actual.fields.find(f => f.name === fieldName);
        assert.equal(field?.type, 'DateTime', `${target.model}.${fieldName}`);
        assert.equal(field.dbName || field.name, target[fieldName === 'createdAt' ? 'createdColumn' : 'updatedColumn']);
        if (fieldName === 'updatedAt') assert.ok(field.isUpdatedAt, `${target.model}.updatedAt must update through Prisma too`);
    }
}
console.log(`Validated isolated Prisma schema and timestamp mappings for ${targets.length} models. Active schema/client and database unchanged.`);
