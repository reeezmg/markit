BEGIN;

CREATE TABLE item_stock_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id text NOT NULL,
    product_id text NOT NULL,
    variant_id text NOT NULL,
    item_id text NOT NULL,
    variant_name text NOT NULL,
    barcode text,
    size text,
    kind text NOT NULL,
    source_id text NOT NULL DEFAULT '',
    source_reference text,
    actor_id text,
    reason text,
    before_qty integer NOT NULL,
    after_qty integer NOT NULL,
    transaction_id text NOT NULL,
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT item_stock_movements_transaction_key UNIQUE
        (company_id, product_id, variant_id, item_id, transaction_id, kind, source_id)
);

CREATE INDEX item_stock_movements_product_idx
    ON item_stock_movements (company_id, product_id, created_at, id);

CREATE FUNCTION write_item_stock_movement(
    stock_item items, product_key text, variant_label text, prior_qty integer, next_qty integer,
    movement_kind text, source jsonb
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    movement_id uuid;
    net_zero boolean;
BEGIN
    IF product_key IS NULL OR prior_qty = next_qty THEN RETURN; END IF;

    INSERT INTO item_stock_movements (company_id, product_id, variant_id, item_id, variant_name,
        barcode, size, kind, source_id, source_reference, actor_id, reason, before_qty, after_qty,
        transaction_id, created_at)
    VALUES (stock_item.company_id, product_key, stock_item.variant_id, stock_item.id, COALESCE(variant_label, ''),
        stock_item.barcode, stock_item.size, movement_kind, COALESCE(source->>'id', ''),
        source->>'reference', source->>'actorId', source->>'reason', prior_qty, next_qty,
        pg_current_xact_id()::text, clock_timestamp())
    ON CONFLICT ON CONSTRAINT item_stock_movements_transaction_key DO UPDATE
        SET after_qty = EXCLUDED.after_qty, created_at = EXCLUDED.created_at
    RETURNING id, before_qty = after_qty INTO movement_id, net_zero;

    IF net_zero THEN
        DELETE FROM item_stock_movements WHERE id = movement_id;
    END IF;
END;
$$;

CREATE FUNCTION capture_item_stock_movement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source jsonb := NULLIF(current_setting('markit.stock_movement', true), '')::jsonb;
    prior_qty integer := 0;
    next_qty integer := 0;
    old_product text;
    old_variant text;
    new_product text;
    new_variant text;
    po_id text;
    po_number integer;
    movement_kind text;
    removal record;
    prior_row jsonb;
    next_row jsonb;
BEGIN
    -- Record catalog removals before cascades can hide the product or variant.
    IF TG_TABLE_NAME = 'products' OR TG_TABLE_NAME = 'variants' THEN
        FOR removal IN
            SELECT i AS stock_item, v.product_id, v.name
            FROM items i JOIN variants v ON v.id=i.variant_id AND v.company_id=i.company_id
            WHERE i.company_id=OLD.company_id AND COALESCE(i.qty,0)<>0
              AND CASE WHEN TG_TABLE_NAME='products' THEN v.product_id=OLD.id ELSE v.id=OLD.id END
            ORDER BY i.id FOR UPDATE OF i
        LOOP
            PERFORM write_item_stock_movement(removal.stock_item, removal.product_id, removal.name,
                COALESCE((removal.stock_item).qty,0), 0, 'catalog_removal', source);
        END LOOP;
        RETURN OLD;
    END IF;

    IF TG_OP <> 'INSERT' THEN prior_qty := COALESCE(OLD.qty,0); END IF;
    IF TG_OP <> 'DELETE' THEN next_qty := COALESCE(NEW.qty,0); END IF;
    IF TG_OP = 'UPDATE' AND prior_qty = next_qty
        AND OLD.company_id = NEW.company_id AND OLD.variant_id = NEW.variant_id THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' AND next_qty = 0 THEN RETURN NEW; END IF;
    IF TG_OP <> 'INSERT' THEN
        SELECT product_id,name INTO old_product,old_variant FROM variants WHERE id=OLD.variant_id;
    END IF;
    IF TG_OP = 'DELETE' THEN
        PERFORM write_item_stock_movement(OLD, old_product, old_variant, prior_qty, 0, 'catalog_removal', source);
        RETURN OLD;
    END IF;

    SELECT v.product_id,v.name,p.purchaseorder_id,po.purchase_order_no
    INTO new_product,new_variant,po_id,po_number
    FROM variants v JOIN products p ON p.id=v.product_id
    LEFT JOIN purchase_orders po ON po.id=p.purchaseorder_id AND po.company_id=NEW.company_id
    WHERE v.id=NEW.variant_id;

    IF TG_OP = 'UPDATE' AND (OLD.company_id <> NEW.company_id OR OLD.variant_id <> NEW.variant_id) THEN
        PERFORM write_item_stock_movement(OLD, old_product, old_variant, prior_qty, 0, 'reassignment_out', source);
        PERFORM write_item_stock_movement(NEW, new_product, new_variant, 0, next_qty, 'reassignment_in', source);
        RETURN NEW;
    END IF;
    IF prior_qty = next_qty THEN RETURN NEW; END IF;

    movement_kind := source->>'kind';
    IF movement_kind = 'bill' THEN
        movement_kind := CASE WHEN next_qty > prior_qty THEN 'customer_return' ELSE 'sale' END;
    ELSIF movement_kind = 'transfer' THEN
        movement_kind := CASE WHEN next_qty > prior_qty THEN 'transfer_in' ELSE 'transfer_out' END;
    ELSIF movement_kind IS NULL THEN
        IF TG_OP = 'UPDATE' THEN
            -- These counters can be absent until their own migrations are installed.
            prior_row := to_jsonb(OLD);
            next_row := to_jsonb(NEW);
        END IF;
        IF TG_OP = 'INSERT' THEN
            movement_kind := CASE WHEN po_id IS NULL THEN 'opening_stock' ELSE 'purchase' END;
        ELSIF NULLIF(current_setting('app.stock_sync',true),'') IS NOT NULL THEN
            movement_kind := 'correction';
        ELSIF next_row->>'transferred_in_qty' IS DISTINCT FROM prior_row->>'transferred_in_qty' THEN movement_kind := 'transfer_in';
        ELSIF next_row->>'transferred_out_qty' IS DISTINCT FROM prior_row->>'transferred_out_qty' THEN movement_kind := 'transfer_out';
        ELSIF next_row->>'adjusted_qty' IS DISTINCT FROM prior_row->>'adjusted_qty' THEN movement_kind := 'adjustment';
        ELSIF COALESCE(NEW.sold_qty,0) > COALESCE(OLD.sold_qty,0) THEN movement_kind := 'sale';
        ELSIF COALESCE(NEW.sold_qty,0) < COALESCE(OLD.sold_qty,0) THEN movement_kind := 'sale_reversal';
        ELSE movement_kind := 'correction';
        END IF;
    END IF;

    IF movement_kind = 'purchase' AND po_id IS NOT NULL THEN
        source := COALESCE(source,'{}'::jsonb) || jsonb_build_object('id',po_id,'reference','PO-' || po_number);
    END IF;
    PERFORM write_item_stock_movement(NEW, new_product, new_variant, prior_qty, next_qty, movement_kind, source);
    RETURN NEW;
END;
$$;

CREATE TRIGGER item_stock_movement_insert AFTER INSERT ON items
    FOR EACH ROW WHEN (COALESCE(NEW.qty,0) <> 0) EXECUTE FUNCTION capture_item_stock_movement();
CREATE TRIGGER item_stock_movement_update AFTER UPDATE ON items
    FOR EACH ROW WHEN (COALESCE(OLD.qty,0) <> COALESCE(NEW.qty,0)
        OR OLD.company_id <> NEW.company_id OR OLD.variant_id <> NEW.variant_id)
    FOR EACH ROW EXECUTE FUNCTION capture_item_stock_movement();
CREATE TRIGGER item_stock_movement_delete BEFORE DELETE ON items
    FOR EACH ROW EXECUTE FUNCTION capture_item_stock_movement();
CREATE TRIGGER variant_stock_movement_delete BEFORE DELETE ON variants
    FOR EACH ROW EXECUTE FUNCTION capture_item_stock_movement();
CREATE TRIGGER product_stock_movement_delete BEFORE DELETE ON products
    FOR EACH ROW EXECUTE FUNCTION capture_item_stock_movement();

COMMIT;
