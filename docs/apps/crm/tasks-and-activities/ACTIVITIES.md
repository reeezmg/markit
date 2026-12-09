## Activities table

`/crm/activities` uses `apps/crm/features/crm/shared/components/CRMActivitiesTable.vue` inside the existing workspace,
following `/erp/sales`: compact page heading, underlined view tabs, a Nuxt UI card,
search/filter header, rows-per-page selector, column chooser, CSV export, a selectable
`UTable` and numbered pagination with the current result range. All/Open/Overdue/
Completed views map to the existing status/due API filters. Search waits 250ms;
Enter runs immediately. Owner/due shortcuts and detailed type, priority, segment,
due-date and archive filters use the existing company-scoped list API. Changing a
view/filter/page size resets pagination, and out-of-range pages clamp after mutations.
Dates display in India time; overdue work is marked red. Column choices affect only
the displayed table, not exports or stored records. The table uses a fixed layout
within the available width: activity/type/segment, client/deal/owner, due date/time
with status/priority, and compact action icons. On narrow screens client/deal/owner
move into the activity cell. Long labels truncate with ellipses and full-text titles;
column selection still fits the available width.

Subject links open the existing activity editor, including read-only access to
another owner's work. Eligible owners/managers retain Complete; row menus provide
view/edit and manager archive/restore. Managers can select rows for existing bulk
assignment/archive/restore. Client, deal and saved-segment links retain company
context. Calendar and the other CRM lists retain their existing layouts. The table
adds no database models, migrations or new API endpoints.

