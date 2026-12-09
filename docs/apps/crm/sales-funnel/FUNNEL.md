## Sales funnel

`apps/crm/pages/crm/funnel.vue` opens `CRMWorkspace` with section `funnel`. The sidebar and
workspace restrict it to administrators/managers, matching the existing reports API.
`apps/crm/features/crm/shared/components/CRMFunnel.vue` reuses `/api/crm/reports` pipeline aggregates, with a
pipeline selector and deal-created date filters. Configured stages remain in order,
including zero-count stages; unmatched historical stages appear as previous stages.
Bars show current-stage counts, share, value and average stage age. Summary cards
show total/open/won/lost counts and won / (won + lost) win rate, with no rate for
zero closed deals. This is explicitly a current-state snapshot, not historical
stage conversion or collected revenue. Archived open deals are excluded by the
existing reports query; closed outcomes remain included. No schema changes.

