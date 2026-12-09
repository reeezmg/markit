---
name: write-storetools-code
description: Apply Storetools design and implementation standards when building or changing internal tables, filters, preferences, forms, UI controls, APIs or data access.
---

# Write Storetools code

Paths are relative to `storetools/`. Follow `AGENTS.md` and use `read-markit-docs` to locate the owning app or shared topic and source. Reuse findings already checked in this task.

Open [the standards index](../../../docs/standards/README.md) and load only the matching guide. A table, its preference drawer and filter persistence share one guide. Use the backend guide when changing the data contract, endpoint or query behavior. Check `docs/standards/COMPANY.md` if present and the owning topic for a relevant local convention.

Treat the guides as defaults. Follow an explicit company design request within its scope. Inspect the cited examples and reuse compatible components, helpers and endpoints. Preserve the owning implementation's authorization, company scope and business contracts. For visible filter, preference, form or API changes, update the owning topic with `update-markit-docs`. Use `update-storetools-design-docs` for reusable defaults or durable company conventions.
