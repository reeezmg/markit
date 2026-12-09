# Shared companies, branches and scope

Company scope belongs to the Storetools host, outside individual app docs. A local app is not a new company, tenant, database or deployment.

| Contract | Source / maintained guide |
|---|---|
| Accessible company memberships and head-office branch access | [organizationAccess.ts](<../../../server/utils/organizationAccess.ts>) |
| Resolve a stored record's owning company without switching the login | [organization/context.get.ts](<../../../server/api/organization/context.get.ts>) |
| Switch the authenticated company | [switch-company.post.ts](<../../../auth/server/api/auth/switch-company.post.ts>), [auth/session guide](<../auth/AUTH.md>) |
| Shared staff membership creation | [add-company-user.ts](<../../../server/utils/add-company-user.ts>), [Users](<../identity/USERS.md>) |
| Company and branch settings | [Settings](<../settings/SETTINGS.md>), [branch settings page](<../../../pages/settings/branches.vue>) |
| Shared filters and authorized list scope | [organizationReadScope.ts](<../../../server/utils/organizationReadScope.ts>), [companyListHandler.ts](<../../../server/utils/companyListHandler.ts>), [patterns](<../../architecture/PATTERNS.md>) |

`listAccessibleCompanies` reads active memberships for active companies and includes permitted branches for head-office administrators. `getHeadOfficeAdmin` requires an active, nondeleted admin membership on an active head office without a parent. Preserve those server-side checks; choosing a sidebar app or hiding a menu item does not authorize company data access. Inspect the route-specific authorization before changing a mutation.

Use [internal app docs](<../../apps/README.md>) for the business workflow using a company. Preserve the authoritative `schema.zmodel` and the separate approval requirement for database application.
