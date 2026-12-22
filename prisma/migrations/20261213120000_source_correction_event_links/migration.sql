-- Application removals retain the source event and its reverses_id link.
-- The original application's journal is withdrawn in the same transaction.
ALTER TABLE retainer_events ALTER COLUMN journal_id DROP NOT NULL;
ALTER TABLE retainer_events ADD CONSTRAINT retainer_events_posting_required
  CHECK (journal_id IS NOT NULL OR kind = 'UNAPPLY');

-- Instalments whose principal is already classified can have no GL movement.
ALTER TABLE accountant_v2_loan_events ALTER COLUMN journal_id DROP NOT NULL;
ALTER TABLE accountant_v2_loan_events ADD CONSTRAINT accountant_loan_events_posting_required
  CHECK (journal_id IS NOT NULL OR kind = 'INSTALMENT');
