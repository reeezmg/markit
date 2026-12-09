# ERP Ai Tools

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

### PO Amount Recalculation

When `create_product` is called, it recalculates the parent PO's `subtotal_amount` (SUM of `p_price * qty` across all items) and `total_amount` (`subtotal - discount + tax + adjustment`) within the same transaction.

---
