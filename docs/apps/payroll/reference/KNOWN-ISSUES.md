# Payroll Known Issues

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Bugs

| File | Bug |
|---|---|
| `getuser.get.ts` | **FIXED** — calls `assertCompanyAccess` before returning active staff in the requested company. |
