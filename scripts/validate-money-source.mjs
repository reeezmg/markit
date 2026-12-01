// Offline only: no active Prisma generation and no database connection.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {loadDocument}=require('zenstack/cli/cli-util');
const {PrismaSchemaGenerator}=require('zenstack/plugins/prisma/schema-generator');
const {getDMMF}=require('@prisma/internals');
const root=path.resolve(import.meta.dirname,'..'),schemaPath=path.join(root,'schema.zmodel');
const output=path.join(root,'.data/money-source/schema.prisma');
fs.mkdirSync(path.dirname(output),{recursive:true});
await new PrismaSchemaGenerator(await loadDocument(schemaPath)).generate({schemaPath,output});
const dmmf=await getDMMF({datamodel:fs.readFileSync(output,'utf8')});
const source=dmmf.datamodel.models.find(model=>model.name==='AccountantMoneySource');
assert.equal(source?.dbName,'accountant_v2_money_sources');
assert.ok(source.fields.some(field=>field.name==='journal' && field.relationFromFields.includes('id')));
assert.ok(source.fields.some(field=>field.name==='company' && field.relationFromFields.includes('companyId')));
console.log('PASS offline money-source zmodel/Prisma validation. Active generated files and database unchanged.');
