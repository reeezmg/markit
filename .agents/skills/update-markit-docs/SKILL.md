---
name: update-markit-docs
description: Check documentation impact and update affected Storetools guides after implementation or during a documentation correction, using verified source evidence and focused validation.
---

# Update Storetools documentation

Paths below are relative to `storetools/`. Continue from the code, documentation and findings already checked during this task. Do not restart discovery or audit unrelated domains.

## Decide what needs updating

Review the task's diff and directly affected contracts: behavior, routes, request/response shapes, permissions/company scope, data meaning, integrations, configuration and operations. Include verified pre-existing errors found in that same scope. Do not turn incidental imports into a repository-wide review.

If no maintained contract changed and no verified error was found, leave prose alone and report that documentation impact was checked. A correction-only task can update documentation without changing code to match old prose.

Use **`docs/ARCH-INDEX.md` as the master index** if the destination is unknown. Read only the relevant section and owning guide; reuse prior reads. Do not add another mandatory global index.

## Put each fact in its owner

| Change | Update |
|---|---|
| App business behavior | Existing topic in `docs/apps/<app>/<sidebar-group>/` |
| Filter, preference, drawer or form behavior | Owning topic, using `docs/standards/TABLES.md` or `docs/standards/FORMS.md` for the relevant change notes |
| Reusable implementation standard or durable company design choice | `update-storetools-design-docs` skill and the relevant guide under `docs/standards/` |
| Request flow or app ownership boundary | App `ARCHITECTURE.md` |
| New/moved topic, group or app | Owning group/app README and relevant master-index entry; adjust referring links |
| Shared auth, identity, companies, settings, notifications or AI | Relevant topic under `docs/shared/`, linked from its README |
| Cross-app navigation, patterns, components, composables, APIs or runtime structure | Existing topic under `docs/architecture/` |
| Source relationships, routes or file ownership | Existing generator: `docs/apps/<app>/PAGES.md`, `docs/shared/PAGES.md`, `docs/generated/page-map.json` and source-adjacent feature READMEs |
| Schema meaning or database catalog | Relevant `docs/database/SCHEMA.md` section; follow `docs/database/README.md` for affected generated metadata |
| App-wide API/component/internal contract | Relevant section of the app's `reference/` guide |

Use one master index and one canonical topic per contract. Do not recreate the retired `docs/pages/` global route list or a second app-wide master index.

Keep the sidebar-aligned structure: ERP Sales and Expense belong in `sales/` and `expense/`, alongside `coupons/` and the other groups. Shared settings and identity stay outside app business folders. Do not duplicate a guide because a plan flattens its navigation.

## Make a small, coherent edit

- State current behavior and link the source that proves it. Include the trigger, result and relevant boundary; avoid repeating implementation detail already documented elsewhere.
- Replace stale statements in the owning section. Resolve nearby contradictions and update affected links; avoid appending another status note that leaves conflicting instructions active.
- Keep business rules in one topic. Indexes provide purpose, keywords and destinations; READMEs provide local contents. Update those only when discoverability or ownership changes.
- Preserve useful history, clearly labelled as history. An old deployment/approval note is neither current behavior nor authorization for another operation.
- Update a consumer guide only when the changed contract affects that consumer and its repository is available and in scope. Storefront-agent changes belong in the maintained runtime specification, not only an obsolete comment.
- Exclude credentials, customer data and temporary debugging transcripts. Do not rewrite unrelated guides or generated files by hand.

## Validate only what changed

1. Re-read edited sections against the source/diff and check affected local links and anchors. Use scoped searches for old paths after a rename; no full-document reload is needed.
2. For source-map changes, run `npm run docs:pages`, inspect its changes, then `npm run docs:pages:check`. If a generated output moves, update the generator and its consumers as well as the links. Prose-only edits do not require regeneration or application builds; use the check if inventory consistency is in doubt.
3. For database metadata changes, use the documented catalog generator/checker. Local file generation does not authorize database application. Start schema/posting contracts in `schema.zmodel`; never manually edit `prisma/schema.prisma`, apply DDL or run schema-changing fixtures under this skill.
4. Report changed guides, relevant evidence, checks actually run and material uncertainty. Do not imply an app, database or cloud workflow was tested because documentation checks passed.

Stop once affected contracts and their navigation are accurate. Correctness takes priority over an arbitrary token limit; expand reads when evidence requires it, not by default.
