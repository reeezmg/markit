# Storefront Editor Runtime

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.


### Storefront Agent Stale-Slot Reconciliation

Before the per-user processing guard blocks a new allocation, `orchestrator/server.js` `claimAffinitySlot()` checks that user's existing `running` row with one `/api/turn` request. It releases PostgreSQL ownership only when the sandbox explicitly reports `idle` with no turn ID, marks the interrupted conversation terminal, and continues normal FIFO allocation. It never probes `dispatching` rows; unreachable or ambiguous sandboxes remain owned for the hard-timeout path. This recovery uses no cron, periodic heartbeat, or background polling. This rule supersedes the older statement below that allocation does not probe Cloud Run instances.

### One Active Editor per Storefront

The database also has a partial unique index that prevents more than one non-null `owner_company_id` from being `processing`, independently of application-level allocation logic.

`claimAffinitySlot()` serializes its check-and-claim transaction with a PostgreSQL advisory transaction lock keyed by `company_id`. `edit_environment.owner_company_id` records the active storefront owner, and any second staff user's request for that company remains in the company-scoped FIFO queue while a slot is `processing`; unrelated companies do not block each other's queue order. After the active task commits and pushes `preview`, the next queued request can claim a slot. Fresh hydration clones remote `preview`; warm same-conversation reuse calls sandbox `/api/sync-preview`, which fetches and hard-aligns the idle workspace to `origin/preview` while retaining the Pi conversation context. This prevents two containers from concurrently pushing the same storefront and prevents a warm container from resuming stale repository files.

### Codex-Style Active Queue Composer

While a task runs, Enter and the primary composer action add durable FIFO items to `storefront_agent_sessions.queued_messages`. Entries have stable IDs, text, and optional company/conversation-scoped R2 image metadata. The queue supports atomic drag reorder, delete, and per-item steer through the existing Pi `session.steer()` path. Edit temporarily removes an item into the unified composer while preserving its ID and neighboring item IDs; save reinserts it beside a surviving neighbor even if earlier items ran or the queue was reordered meanwhile. The unified bordered composer contains image previews, a borderless textarea, image button, blue soft Plan control, collapsed selected-model label, and the right-aligned send/queue action. When a queued image item runs, Storetools retrieves its durable R2 bytes and passes them through the normal sandbox image flow without storing base64 in PostgreSQL.

During a Pi run, sandbox `message_update` events update the internal `writing` stage but their text deltas are not streamed or concatenated into the seller reply. Tool execution remains visible through structured activity events. When the run becomes idle, the sandbox extracts text only from the final assistant message in `active.session.messages`; that single final summary becomes `turn.text`, the persisted PostgreSQL reply, and the message rendered by `ChatSlideover.vue`.
