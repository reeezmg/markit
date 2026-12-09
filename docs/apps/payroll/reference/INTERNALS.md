# Payroll Internals

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

### `apps/payroll/stores/user.ts` — `useUserStore`

Fetches and caches company users/staff. **Persisted** (`users` key).

- `fetchUsers(companyId)` / `refreshUsers(companyId)` — `GET {prismaUrl}/api/getuser?companyId=`
- `getuserById(id)` — find by `id`
- `getuserByCode(code)` — find by `code`

State: `users: ProcessedUser[]` (`{ id, email, code?, name?, image? }`), `loading`, `error`

The handler is `apps/payroll/server/api/getuser.get.ts`. It calls
`assertCompanyAccess(event, companyId)` before reading memberships, then returns
active, non-deleted company staff whose shared user is not marked for cleanup.
