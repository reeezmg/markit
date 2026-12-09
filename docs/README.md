# Maintaining Storetools documentation

Use [ARCH-INDEX.md](ARCH-INDEX.md) to find a feature or technical topic. This file covers documentation maintenance rather than repeating the contents.

```text
docs/
  ARCH-INDEX.md        Single master contents, app purposes and keyword lookup
  README.md           Maintenance and generator commands
  apps/<app>/<group>/ Sidebar-aligned business guides and local contents
  shared/             Auth, identity, companies, settings, AI, public features
  architecture/       Cross-app structure and shared technical contracts
  database/           Schema meaning, workflows and database catalogs
  standards/          Editable frontend and backend implementation defaults
  generated/          Machine-readable source map
```

## One owner for each fact

Update the existing topic for a behavior change. Update app request-flow guides when ownership or orchestration changes. Keep local READMEs as contents and this master as routing; do not copy business rules into indexes. New or moved topics need links from their local contents and the relevant master entry. Historical notes must remain labelled as history.

## Generated source inventories

From Storetools:

```powershell
npm run docs:pages
npm run docs:pages:check
```

The generator owns `apps/<app>/PAGES.md`, `shared/PAGES.md`, `generated/page-map.json`, and source-adjacent feature READMEs marked as generated. It produces each owner's route/API table without a duplicate global page list. Edit source relationships and regenerate; never hand-edit its inventories. Maintained business guides are not generator outputs.

For source-organization changes requiring route/component/auto-import verification, the existing `test:page-organization` command prepares isolated Nuxt metadata and checks the preserved contracts. It is separate from a documentation check and does not prove live business behavior.

For database catalog changes, follow [database/README.md](database/README.md). Local generation does not authorize applying schema changes or running schema-changing fixtures.

## Validation

For prose-only changes, check the edited sections against evidence and validate affected links/anchors. For moved files, update callers, agent instructions and generator destinations, then check the generated inventory. Keep credentials, environment values and customer data out of docs. Preserve one canonical topic instead of leaving obsolete forwarding files.
