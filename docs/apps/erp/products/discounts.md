# Discounts

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## `POST /api/discount/apply` — Bulk Discount Tool

Bulk-applies a discount percentage to variants using raw SQL (`pg` pool).

- Updates `variants.discount` and `variants.d_price = sprice - (sprice * discountPercentage / 100)`
- Filters: categoryId, subcategoryId, status, date range, brand, minRating, maxSprice, minMargin
- Returns `{ success, updatedCount }`

---
