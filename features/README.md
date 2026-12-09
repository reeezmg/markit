# Shared Storetools feature files

Start with [the page index](<../docs/ARCH-INDEX.md>) or read the
[directory contract](<../docs/architecture/ORGANIZATION.md>).

Tab-owned code lives under `apps/<app>/features/`; see [app ownership](../apps/README.md).
This root tree retains shared/public/login/settings features.
Find the matching route under the host or layer's `pages/`, then open its page
folder. Each generated `README.md` links the route to its UI, composables, utilities,
API references, and server dependencies. Section shells have a `shell/` guide;
index screens have an `index/` guide. Code shared by pages uses a shared feature
folder. Application-wide infrastructure stays in the conventional root folders.

HTTP routes live in the owning app's or host's `server/api/`; implementation helpers
are grouped separately in its `server/features/`. Keep server code outside client features.

Run `npm run docs:pages` after changing the source relationships. The generated
guides describe static dependencies rather than complete API contracts or grants.
