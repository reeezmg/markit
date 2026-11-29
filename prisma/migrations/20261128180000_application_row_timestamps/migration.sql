-- LOCAL PREPARATION ONLY. Requires separate explicit approval before application.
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
      ('_try_n_buy_company', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('_try_n_buy_company_locations', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('account_ledger_entries', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('account_transfers', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_account_opening_balances', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_account_transfers', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accountant_audit', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accountant_clients', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accountant_contact', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accountant_preferences', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accountant_project', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accounting_accounts', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_accounting_budgets', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_asset_depreciations', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_asset_disposals', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_currency_adjustments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_distributor_mappings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_distributor_settings', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_distributor_sources', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_ecommerce_settings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_erp_settings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_erp_sources', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_fixed_asset_categories', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_fixed_assets', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_investor_events', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_investor_terms', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_investors', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_journal_templates', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_loan_events', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_loans', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_manual_journal_lines', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_manual_journals', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_recurring_journal_profiles', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_stock_control', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_transaction_locks', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('accountant_v2_user_settings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accountant_v2_user_sources', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('accounts', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('addresses', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ai_chat_messages', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ai_chats', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ai_memories', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ai_provider_credentials', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(6) with time zone', true),
      ('ai_usage_events', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(6) with time zone', true),
      ('attendance_adjustments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('attendance_logs', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('attendances', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('bank_accounts', 'createdAt', 'updatedAt', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('bill_history', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('bills', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', false),
      ('brands', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('cap_push_token', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('cart', 'createdAt', 'updatedAt', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('cart_company_client', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('cash_accounts', 'createdAt', 'updatedAt', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('categories', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('client_conversations', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('client_credits', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('clients', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('collections', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('companies', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('company_clients', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('company_holidays', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('company_penalties', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('company_users', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('connect_whatsapp_connections', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('connect_whatsapp_messages', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('conversations', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('coupon_clients', 'createdAt', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('coupon_usages', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('coupons', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('crm_activities', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('crm_audit', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('crm_deals', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('crm_document_links', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('crm_settings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('custom_fields', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('custom_objects', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('custom_records', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('custom_relationships', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('custom_values', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('customer_product_numbering', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) without time zone', true),
      ('customer_products', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('customer_service_agreements', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('delivery_notifications', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('delivery_partner_bonuses', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('delivery_partner_earnings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('delivery_partner_payouts', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('delivery_partner_penalties', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('delivery_partner_wallet_transactions', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('delivery_partners', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('dispatch_assignments', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('dispatch_attempts', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('distributor_companies', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('distributor_credits', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('distributor_payment_allocations', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('distributor_payments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('distributors', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('document_status_history', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('ecomm_blogs', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_carts', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_checkouts', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_contact_messages', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_crm_activities', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ecomm_faqs', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_feedback', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_gallery', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_marketing_audit', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ecomm_marketing_automations', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) without time zone', true),
      ('ecomm_marketing_campaigns', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_marketing_jobs', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ecomm_marketing_verifications', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('ecomm_order_requests', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_order_status_history', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ecomm_orders', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_payment_intents', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(6) with time zone', true),
      ('ecomm_payment_verifications', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('ecomm_pickup_locations', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_pickup_requests', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_product_reviews', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('ecomm_wishlists', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('edit_environment', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('edit_session', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(3) with time zone', true),
      ('edit_session_message', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(3) with time zone', true),
      ('edit_turn', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(3) with time zone', true),
      ('email_otp', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('entries', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('expense_categories', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('expenses', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('general_preferences', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('investments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('items', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('leave_applications', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('like_company_client', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('likes', 'createdAt', 'updatedAt', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('maintenance_occurrences', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('markit_bills', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('messages', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('money_transactions', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('notifications', 'createdAt', 'updatedAt', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('order_status_events', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('payments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('payroll_adjustments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('payroll_cycle_lines', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('payroll_cycles', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('pipelines', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('product_custom_fields', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('product_inputs', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('product_service_links', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('products', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('project_tasks', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('project_users', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('projects', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('purchase_orders', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('purchase_return_items', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('purchase_returns', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('push_token', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('quote_custom_field_values', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('quote_items', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('quotes', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('recurring_expense_occurrences', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('recurring_expenses', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('recurring_invoice_occurrences', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('recurring_invoices', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('retainer_events', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('retainer_invoices', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('salary_configs', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('salary_payments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('sales_order_items', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('sales_orders', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('save_error_requests', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('service_audit', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('service_charges', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('service_configuration_revisions', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('service_configurations', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('service_jobs', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('service_readings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('service_reminders', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('shift_assignments', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('shifts', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('shipping_boxes', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('statement_batches', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('statement_mappings', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', true),
      ('statement_rows', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('storefront_agent_sessions', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(6) with time zone', true),
      ('storefront_design_profiles', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(6) with time zone', true),
      ('storefront_memory', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('storefront_pages', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('storefront_sources', 'created_at', 'updated_at', 'timestamp(6) with time zone', 'timestamp(6) with time zone', true),
      ('subcategories', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('token_entries', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) with time zone', false),
      ('trynbuy_cart_items', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('trynbuy_returned_items', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('trynbuys', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('user_clients', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('user_conversations', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('user_credit_transactions', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('user_ledger_entries', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('users', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('variant_inputs', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('variant_size_barcodes', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('variants', 'created_at', 'updated_at', 'timestamp(3) without time zone', 'timestamp(3) without time zone', true),
      ('whatsapp_installation_appointments', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('whatsapp_notification_contacts', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('whatsapp_notification_outbox', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('whatsapp_notification_settings', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true),
      ('whatsapp_notification_sources', 'created_at', 'updated_at', 'timestamp(3) with time zone', 'timestamp(3) with time zone', true)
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
