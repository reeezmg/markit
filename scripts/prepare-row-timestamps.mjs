// Generates local review artifacts only. This script never connects to a database.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const migrationName = '20261128180000_application_row_timestamps';
const root = path.resolve(import.meta.dirname, '..');
const sqlString = value => "'" + value.replaceAll("'", "''") + "'";

function timestampType(field) {
    const native = (field.attributes || []).find(a => /^@db\.Timestamp/.test(a));
    if (!native) return 'timestamp(3) without time zone';
    const precision = native.match(/\((\d+)\)/)?.[1] || '6';
    return `timestamp(${precision}) ${native.startsWith('@db.Timestamptz') ? 'with' : 'without'} time zone`;
}

export function timestampTargets(meta) {
    const targets = Object.entries(meta.models).filter(([, model]) => !model.abstract).map(([name, model]) => {
        for (const field of ['createdAt', 'updatedAt']) {
            if (model.fields[field]?.type !== 'DateTime') throw new Error(`${name}.${field} is missing`);
        }
        const created = model.fields.createdAt, updated = model.fields.updatedAt;
        return {
            model: name, table: model.table,
            createdColumn: created.column || 'createdAt', updatedColumn: updated.column || 'updatedAt',
            createdType: timestampType(created), updatedType: timestampType(updated),
            createdDefault: created.default === 'now()',
        };
    });
    // Database-only audit columns on Prisma's implicit many-to-many relations.
    for (const table of ['_try_n_buy_company', '_try_n_buy_company_locations']) targets.push({
        model: null, table, createdColumn: 'created_at', updatedColumn: 'updated_at',
        createdType: 'timestamp(3) with time zone', updatedType: 'timestamp(3) with time zone', createdDefault: true,
    });
    return targets.sort((a, b) => a.table.localeCompare(b.table, 'en'));
}

export function renderTimestampMigration(targets) {
    const values = targets.map(t => '      (' + [t.table, t.createdColumn, t.updatedColumn, t.createdType, t.updatedType].map(sqlString).join(', ') + `, ${t.createdDefault})`).join(',\n');
    return `-- LOCAL PREPARATION ONLY. Requires separate explicit approval before application.
-- Source: storetools/schema.zmodel row timestamp contract.
-- Existing dates/types/mappings are retained. Unknown historic dates stay NULL.
-- Add columns WITHOUT a default first; set defaults separately for future inserts.
-- No UPDATE/backfill, financial repost, trigger disabling or runtime DDL is involved.
-- Apply this complete migration transactionally before regenerating/deploying clients.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE FUNCTION public.markit_touch_row_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  -- Do not advance an unchanged row. Respect business fields, including any existing
  -- createdAt used as an editable document date; only updatedAt is maintained here.
  IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
    IF TG_ARGV[1] = 'with time zone' THEN
      NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], statement_timestamp()));
    ELSE
      NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], statement_timestamp() AT TIME ZONE 'UTC'));
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

DO $migration$
DECLARE
  target record;
  column_name text;
  column_type text;
  existing_type oid;
  updated_zone text;
BEGIN
  -- An explicit table manifest prevents modifying framework, extension or archive tables.
  FOR target IN SELECT * FROM (VALUES
${values}
    ) AS application_tables(table_name, created_column, updated_column, created_type, updated_type, created_default)
  LOOP
    IF to_regclass(format('public.%I', target.table_name)) IS NULL THEN
      RAISE EXCEPTION 'Timestamp prerequisite table missing: public.%', target.table_name;
    END IF;

    FOR column_name, column_type IN
      SELECT target.created_column, target.created_type UNION ALL SELECT target.updated_column, target.updated_type
    LOOP
      SELECT a.atttypid INTO existing_type FROM pg_attribute a
        WHERE a.attrelid=to_regclass(format('public.%I',target.table_name))
          AND a.attname=column_name AND a.attnum>0 AND NOT a.attisdropped;
      IF existing_type IS NULL THEN
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN %I %s',target.table_name,column_name,column_type);
      ELSIF existing_type NOT IN ('timestamp'::regtype,'timestamptz'::regtype) THEN
        RAISE EXCEPTION 'Refusing non-timestamp column: %.%',target.table_name,column_name;
      END IF;
    END LOOP;

    IF target.created_default THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I SET DEFAULT CURRENT_TIMESTAMP',target.table_name,target.created_column);
    END IF;
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I SET DEFAULT CURRENT_TIMESTAMP',target.table_name,target.updated_column);
    SELECT CASE WHEN a.atttypid='timestamptz'::regtype THEN 'with time zone' ELSE 'without time zone' END
      INTO updated_zone FROM pg_attribute a
      WHERE a.attrelid=to_regclass(format('public.%I',target.table_name)) AND a.attname=target.updated_column;
    EXECUTE format('CREATE TRIGGER zz_markit_touch_row_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.markit_touch_row_updated_at(%L,%L)',target.table_name,target.updated_column,updated_zone);
  END LOOP;
END
$migration$;

COMMIT;
`;
}

export function prepareTimestampMigration({ check = false } = {}) {
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'docs/database/dbMeta.json'), 'utf8'));
    const targets = timestampTargets(meta);
    const directory = path.join(root, 'prisma/migrations', migrationName);
    const artifacts = { 'targets.json': JSON.stringify(targets, null, 2) + '\n', 'migration.sql': renderTimestampMigration(targets) };
    if (!check) fs.mkdirSync(directory, { recursive: true });
    for (const [file, contents] of Object.entries(artifacts)) {
        const target = path.join(directory, file);
        if (check) {
            if (fs.readFileSync(target, 'utf8') !== contents) throw new Error(`${file} differs from the authoritative timestamp contract`);
        } else fs.writeFileSync(target, contents);
    }
    console.log(`Timestamp migration ${check ? 'verified' : 'prepared'} locally for ${targets.length} application tables. No database accessed.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    prepareTimestampMigration({ check: process.argv.includes('--check') });
}
