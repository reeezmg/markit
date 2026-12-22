BEGIN;

CREATE TABLE erp_record_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id text NOT NULL,
    entity_type text NOT NULL,
    entity_id text NOT NULL,
    transaction_id text NOT NULL,
    operation text NOT NULL,
    changed_at timestamptz(3) NOT NULL DEFAULT now(),
    data jsonb NOT NULL,
    CONSTRAINT erp_record_snapshots_transaction_key
        UNIQUE (company_id, entity_type, entity_id, transaction_id)
);

CREATE INDEX erp_record_snapshots_history_idx
    ON erp_record_snapshots (company_id, entity_type, entity_id, changed_at, id);

CREATE INDEX products_po_company_idx ON products (purchaseorder_id, company_id);
CREATE INDEX items_variant_company_idx ON items (variant_id, company_id);
CREATE INDEX distributor_payments_po_company_idx ON distributor_payments (purchase_order_id, company_id);

-- Claim each document once. Deferred triggers see the completed header and lines,
-- including replacements and totals written later in the source transaction.
CREATE FUNCTION save_erp_record_snapshot(kind text, owner_id text, record_id text, action text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    snapshot_id uuid;
BEGIN
    IF record_id IS NULL THEN RETURN; END IF;

    INSERT INTO erp_record_snapshots (company_id, entity_type, entity_id, transaction_id, operation, changed_at, data)
    VALUES (owner_id, kind, record_id, pg_current_xact_id()::text, action, clock_timestamp(), '{}')
    ON CONFLICT ON CONSTRAINT erp_record_snapshots_transaction_key DO NOTHING
    RETURNING id INTO snapshot_id;

    IF snapshot_id IS NULL THEN
        IF action = 'INSERT' THEN
            UPDATE erp_record_snapshots SET operation = action
            WHERE company_id = owner_id AND entity_type = kind AND entity_id = record_id
              AND transaction_id = pg_current_xact_id()::text;
        END IF;
        RETURN;
    END IF;

    IF kind = 'PRODUCT' THEN
        UPDATE erp_record_snapshots SET data = (
            SELECT to_jsonb(p) || jsonb_build_object(
                'categoryName', c.name, 'brandName', b.name,
                'variants', COALESCE((
                    SELECT jsonb_agg(to_jsonb(v) || jsonb_build_object('items', COALESCE((
                        SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at, i.id)
                        FROM items i WHERE i.variant_id = v.id AND i.company_id = owner_id
                    ), '[]')) ORDER BY v.created_at, v.id)
                    FROM variants v WHERE v.product_id = p.id AND v.company_id = owner_id
                ), '[]')
            )
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id AND c.company_id = p.company_id
            LEFT JOIN brands b ON b.id = p.brand_id AND b.company_id = p.company_id
            WHERE p.id = record_id AND p.company_id = owner_id
        )
        WHERE id = snapshot_id AND EXISTS (
            SELECT 1 FROM products WHERE id = record_id AND company_id = owner_id
        );
    ELSE
        UPDATE erp_record_snapshots SET data = (
            SELECT to_jsonb(po) || jsonb_build_object(
                'supplierName', d.name,
                'lines', COALESCE((
                    SELECT jsonb_agg(jsonb_build_object(
                        'id', i.id, 'product', p.name, 'variant', v.name, 'size', i.size,
                        'barcode', i.barcode, 'qty', COALESCE(i.initial_qty, 0),
                        'unit', COALESCE(v.unit, 'Nos'), 'rate', COALESCE(v.p_price, 0)
                    ) ORDER BY p.created_at, p.id, v.created_at, v.id, i.created_at, i.id)
                    FROM products p
                    JOIN variants v ON v.product_id = p.id AND v.company_id = owner_id
                    JOIN items i ON i.variant_id = v.id AND i.company_id = owner_id
                    WHERE p.purchaseorder_id = po.id AND p.company_id = owner_id
                ), '[]'),
                'payments', COALESCE((
                    SELECT jsonb_agg(to_jsonb(payment) ORDER BY payment.date, payment.id)
                    FROM (
                        SELECT dp.id, dp.created_at AS date, dp.payment_type AS method, dp.amount, dp.remarks
                        FROM distributor_payments dp
                        WHERE dp.purchase_order_id = po.id AND dp.company_id = owner_id
                        UNION ALL
                        SELECT a.id, dp.created_at, dp.payment_type, a.amount, dp.remarks
                        FROM distributor_payment_allocations a
                        JOIN distributor_payments dp ON dp.id = a.payment_id AND dp.company_id = owner_id
                        WHERE a.purchase_order_id = po.id AND a.company_id = owner_id
                    ) payment
                ), '[]')
            )
            FROM purchase_orders po
            LEFT JOIN distributors d ON d.id = po.distributor_id
            WHERE po.id = record_id AND po.company_id = owner_id
        )
        WHERE id = snapshot_id AND EXISTS (
            SELECT 1 FROM purchase_orders WHERE id = record_id AND company_id = owner_id
        );
    END IF;

    -- A deleted source has no next version. Retain its earlier saved revisions.
    IF NOT FOUND THEN
        DELETE FROM erp_record_snapshots WHERE id = snapshot_id;
    END IF;
END;
$$;

CREATE FUNCTION capture_erp_record_snapshot()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    prior jsonb;
    current_row jsonb;
    source_row jsonb;
    product_source products%ROWTYPE;
    order_id text;
    owner_id text;
    ignored text[] := ARRAY['updated_at', 'write_id'];
BEGIN
    IF TG_OP <> 'INSERT' THEN prior := to_jsonb(OLD); END IF;
    IF TG_OP <> 'DELETE' THEN current_row := to_jsonb(NEW); END IF;

    IF TG_TABLE_NAME = 'items' THEN
        ignored := ignored || ARRAY['qty', 'sold_qty', 'transferred_in_qty', 'transferred_out_qty'];
    ELSIF TG_TABLE_NAME = 'variants' THEN
        ignored := ignored || ARRAY['sold'];
    END IF;
    IF TG_OP = 'UPDATE' AND prior - ignored = current_row - ignored THEN RETURN NULL; END IF;

    -- Visit both owners when a product or payment moves to a different order.
    FOR source_row IN SELECT DISTINCT value FROM jsonb_array_elements(jsonb_build_array(prior, current_row))
                      WHERE jsonb_typeof(value) = 'object'
    LOOP
        owner_id := source_row->>'company_id';
        IF TG_TABLE_NAME = 'purchase_orders' THEN
            PERFORM save_erp_record_snapshot('PURCHASE_ORDER', owner_id, source_row->>'id', TG_OP);
        ELSIF TG_TABLE_NAME IN ('distributor_payments', 'distributor_payment_allocations') THEN
            PERFORM save_erp_record_snapshot('PURCHASE_ORDER', owner_id, source_row->>'purchase_order_id', 'UPDATE');
            IF TG_TABLE_NAME = 'distributor_payments' AND source_row->>'purchase_order_id' IS NULL THEN
                FOR order_id IN SELECT purchase_order_id FROM distributor_payment_allocations
                                WHERE payment_id = source_row->>'id' AND company_id = owner_id
                LOOP
                    PERFORM save_erp_record_snapshot('PURCHASE_ORDER', owner_id, order_id, 'UPDATE');
                END LOOP;
            END IF;
        ELSE
            IF TG_TABLE_NAME = 'products' THEN
                PERFORM save_erp_record_snapshot('PRODUCT', owner_id, source_row->>'id',
                    CASE WHEN TG_OP = 'INSERT' THEN 'INSERT' ELSE 'UPDATE' END);
                order_id := source_row->>'purchaseorder_id';
            ELSE
                SELECT p.* INTO product_source FROM products p
                WHERE p.company_id = owner_id AND p.id = CASE WHEN TG_TABLE_NAME = 'variants'
                    THEN source_row->>'product_id' ELSE (
                        SELECT v.product_id FROM variants v
                        WHERE v.id = source_row->>'variant_id' AND v.company_id = owner_id
                    ) END;
                PERFORM save_erp_record_snapshot('PRODUCT', owner_id, product_source.id, 'UPDATE');
                order_id := product_source.purchaseorder_id;
            END IF;
            PERFORM save_erp_record_snapshot('PURCHASE_ORDER', owner_id, order_id, 'UPDATE');
        END IF;
    END LOOP;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER erp_product_snapshot
AFTER INSERT OR UPDATE OR DELETE ON products DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION capture_erp_record_snapshot();

CREATE CONSTRAINT TRIGGER erp_variant_snapshot
AFTER INSERT OR UPDATE OR DELETE ON variants DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION capture_erp_record_snapshot();

CREATE CONSTRAINT TRIGGER erp_item_snapshot
AFTER INSERT OR DELETE ON items DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION capture_erp_record_snapshot();

CREATE CONSTRAINT TRIGGER erp_item_edit_snapshot
AFTER UPDATE ON items DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (
    to_jsonb(OLD) - ARRAY['updated_at', 'write_id', 'qty', 'sold_qty', 'transferred_in_qty', 'transferred_out_qty']
    IS DISTINCT FROM
    to_jsonb(NEW) - ARRAY['updated_at', 'write_id', 'qty', 'sold_qty', 'transferred_in_qty', 'transferred_out_qty']
) EXECUTE FUNCTION capture_erp_record_snapshot();

CREATE CONSTRAINT TRIGGER erp_purchase_order_snapshot
AFTER INSERT OR UPDATE ON purchase_orders DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION capture_erp_record_snapshot();

CREATE CONSTRAINT TRIGGER erp_purchase_payment_snapshot
AFTER INSERT OR UPDATE OR DELETE ON distributor_payments DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION capture_erp_record_snapshot();

CREATE CONSTRAINT TRIGGER erp_purchase_allocation_snapshot
AFTER INSERT OR UPDATE OR DELETE ON distributor_payment_allocations DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION capture_erp_record_snapshot();

COMMIT;
