CREATE TABLE rental_units (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  catalog_item_id text NOT NULL,
  product_id text NOT NULL,
  product_name text NOT NULL,
  label text NOT NULL,
  barcode text NOT NULL CHECK (barcode <> '' AND barcode = upper(barcode)),
  currency text NOT NULL,
  purchase_cost numeric(18,2) NOT NULL CHECK (purchase_cost >= 0),
  rental_fee numeric(18,2) NOT NULL CHECK (rental_fee >= 0),
  deposit numeric(18,2) NOT NULL CHECK (deposit >= 0),
  condition text NOT NULL DEFAULT 'AVAILABLE' CHECK (condition IN ('AVAILABLE','CLEANING','REPAIR','RETIRED')),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  UNIQUE (company_id, id),
  UNIQUE (company_id, barcode)
);
CREATE INDEX rental_units_company_product_idx ON rental_units(company_id, product_id);

CREATE TABLE rental_orders (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  client_id text NOT NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  currency text NOT NULL,
  income_account_id text NOT NULL,
  deposit_account_id text,
  payment_account_id text NOT NULL,
  payment_reference text NOT NULL DEFAULT '',
  issued_at timestamptz(3) NOT NULL DEFAULT now(),
  due_at timestamptz(3) NOT NULL CHECK (due_at > issued_at),
  created_by text NOT NULL,
  UNIQUE (company_id, id),
  UNIQUE (company_id, number)
);
CREATE INDEX rental_orders_company_due_idx ON rental_orders(company_id, due_at);

CREATE TABLE rental_lines (
  id text PRIMARY KEY,
  company_id text NOT NULL,
  order_id text NOT NULL,
  unit_id text NOT NULL,
  rental_fee numeric(18,2) NOT NULL CHECK (rental_fee >= 0),
  tax numeric(18,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  deposit numeric(18,2) NOT NULL CHECK (deposit >= 0),
  returned_at timestamptz(3),
  returned_by text,
  return_notes text NOT NULL DEFAULT '',
  return_condition text CHECK (return_condition IN ('AVAILABLE','CLEANING','REPAIR','RETIRED')),
  retained numeric(18,2) NOT NULL DEFAULT 0 CHECK (retained >= 0 AND retained <= deposit),
  refunded_at timestamptz(3),
  refunded_by text,
  refund_account_id text,
  refund_reference text NOT NULL DEFAULT '',
  FOREIGN KEY (company_id, order_id) REFERENCES rental_orders(company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, unit_id) REFERENCES rental_units(company_id, id) ON DELETE RESTRICT,
  UNIQUE (company_id, order_id, unit_id),
  CHECK ((returned_at IS NULL AND returned_by IS NULL AND return_condition IS NULL AND retained = 0)
    OR (returned_at IS NOT NULL AND returned_by IS NOT NULL AND return_condition IS NOT NULL)),
  CHECK ((refunded_at IS NULL AND refunded_by IS NULL AND refund_account_id IS NULL)
    OR (refunded_at >= returned_at AND returned_at IS NOT NULL AND refunded_by IS NOT NULL
      AND refund_account_id IS NOT NULL AND deposit > retained))
);
CREATE INDEX rental_lines_company_unit_idx ON rental_lines(company_id, unit_id);
CREATE UNIQUE INDEX rental_lines_one_open_unit_idx ON rental_lines(company_id, unit_id) WHERE returned_at IS NULL;

CREATE TABLE rental_costs (
  id text PRIMARY KEY,
  company_id text NOT NULL,
  unit_id text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  kind text NOT NULL CHECK (kind IN ('CLEANING','REPAIR')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  FOREIGN KEY (company_id, unit_id) REFERENCES rental_units(company_id, id) ON DELETE RESTRICT
);
CREATE INDEX rental_costs_company_unit_idx ON rental_costs(company_id, unit_id);
