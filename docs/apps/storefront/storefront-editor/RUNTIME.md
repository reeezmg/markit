# Storefront Editor Runtime

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

### Remote storefront code MCP

The optional AWS controller endpoint `https://<controller>/mcp` provides an OAuth connection for **one configured AWS storefront**. Codex signs in on Storetools and requests approval for the active storefront. The controller checks the user's Storefront Editor permissions with Storetools for each tool call. OAuth codes and revocable grants use a restricted prefix of the existing AWS session bucket. Revoke access from `/api/storefront-mcp/consent` in Storetools while the relevant store is active.

The `markit-storefront-editor` tool set opens a checkout of CodeCommit's `preview` branch in the company sandbox. It uses the same exclusive editor slot as Storetools and does not run Pi or call an AI provider. `open_workspace` returns an ID to poll with `get_status`. Use `list_files`, `search_files`, and `read_file` to inspect code. `apply_patch`, `write_file`, and `delete_file` use the revision returned by `read_file`; configuration and credential paths are restricted. Use `discard_workspace` to close the checkout and release the slot. Inactive MCP editing sessions expire after 30 minutes.

Use a new UUID for each `save_workspace` operation and reuse it if retrying that request. The save runs the storefront build before committing and only pushes the expected `preview` revision. Failures keep edits available in the workspace. Poll `get_status` with the operation ID for the matching Amplify preview. A newer commit supersedes an older save's preview. Publishing remains a separate Storetools action. No database schema change is required.

The pilot deployment and Codex setup are documented in the [AWS storefront deployment guide](<../../../../../aws-deploy/README.md>). The implementation is in the [AWS MCP controller](<../../../../../orchestrator/storefront-mcp.js>) and [sandbox source workspace](<../../../../../edit-sandbox/mcp-workspace.js>).

### Mumbai EC2 hibernation pilot

The AWS controller gives a fresh or resumed EC2 editor up to three minutes to answer an authenticated health check over its private address. It keeps the workspace in the starting state until that check succeeds. The timing report's **EC2 editor ready** milestone includes the wait for the editor process. If startup fails, the controller logs the instance ID and probe outcome before the existing cleanup flow terminates the failed workspace.

The controller uses the workspace returned by preparation for chat dispatch, undo, and fork. A cold claim can have an empty URL, and preparation supplies the active instance address after startup.

The private live preview uses a unique HTTPS origin for the signed-in editor's assignment. Storetools requests access using the active company, staff user and conversation. The controller validates the current assignment for document, asset and Vite WebSocket requests and forwards only to the workspace's Vite proxy. The browser receives an origin-scoped preview cookie. The EC2 port and workspace credentials stay private.

The editor controller can launch an ARM64 EC2 workspace for one configured Mumbai storefront. Existing Fargate workspaces drain through their usual lifecycle. A new authenticated chat turn or MCP workspace request claims the existing exclusive company slot. For a retained EC2 workspace it starts the same instance, rechecks the authenticated sandbox endpoint and applies the usual checkout and session ownership checks. The saved Amplify preview continues to use its normal deployment URL.

After 15 minutes idle, the controller verifies that the chat's workspace is idle and its current checkout matches the saved CodeCommit preview. It exports the Pi transcript before requesting EC2 hibernation. Unsaved source, an active edit, or a failed export postpones hibernation. The encrypted EBS root volume preserves the filesystem and RAM. A hibernated VM releases its running workspace slot. After one hour of retention, the controller terminates it and the root volume is deleted. A later edit restores from the preview branch and the saved transcript. An open MCP editing session holds the slot until discard or expiry.

Runtime identity reuses the existing slot and task token. EC2 operations verify the company and launch-token tags on the instance. The role can access only the pilot's repository, session prefix and the sandbox image repository. See the [pilot deployment and verification steps](<../../../../../aws-deploy/README.md#mumbai-ec2-hibernation-pilot>), the [AWS controller lifecycle](<../../../../../orchestrator/aws-runtime.js>) and the [EC2 driver](<../../../../../orchestrator/ec2-runtime.js>).

Pi checks Bedrock access through the AWS SDK credential chain on EC2 when its built-in provider check finds no configured credential. The SDK uses the workspace instance role to sign requests. The sandbox waits for Pi to finish changing models before accepting the turn, so a credential failure returns an error to the controller.

The [OpenCode pilot](<../../../../../aws-deploy/README.md#prebuilt-workspace-image-and-opencode-pilot>) runs in the Mumbai EC2 sandbox when selected. The editor opens a loopback OpenCode server and restores its exports from the existing company-scoped session bucket after expiry. Pi chat resumes in a fresh OpenCode session. Pi transcripts remain in their original objects, and OpenCode saves use a separate object for each conversation. The pilot supports standard Bedrock editing and cancellation. Planning, steering, forking, company-provided models, and the initial-design workflow still require Pi.

### Storefront Agent Stale-Slot Reconciliation

Before the per-user processing guard blocks a new allocation, `orchestrator/server.js` `claimAffinitySlot()` checks that user's existing `running` row with one `/api/turn` request. It releases PostgreSQL ownership only when the sandbox explicitly reports `idle` with no turn ID, marks the interrupted conversation terminal, and continues normal FIFO allocation. It never probes `dispatching` rows; unreachable or ambiguous sandboxes remain owned for the hard-timeout path. This recovery uses no cron, periodic heartbeat, or background polling. This rule supersedes the older statement below that allocation does not probe Cloud Run instances.

### One Active Editor per Storefront

The database also has a partial unique index that prevents more than one non-null `owner_company_id` from being `processing`, independently of application-level allocation logic.

`claimAffinitySlot()` serializes its check-and-claim transaction with a PostgreSQL advisory transaction lock keyed by `company_id`. `edit_environment.owner_company_id` records the active storefront owner, and any second staff user's request for that company remains in the company-scoped FIFO queue while a slot is `processing`; unrelated companies do not block each other's queue order. After the active task commits and pushes `preview`, the next queued request can claim a slot. Fresh hydration clones remote `preview`; warm same-conversation reuse calls sandbox `/api/sync-preview`, which fetches and hard-aligns the idle workspace to `origin/preview` while retaining the Pi conversation context. This prevents two containers from concurrently pushing the same storefront and prevents a warm container from resuming stale repository files.

### Codex-Style Active Queue Composer

On AWS, the chat shows the assistant's reply as soon as the agent finishes. The controller then commits and pushes the verified preview, exports the session JSONL, and records the result while the composer accepts follow-up prompts into the existing FIFO. The next prompt starts after the controller records the durable result and releases the workspace together. Status polling reports progress during the save, and the controller's lifecycle continues it when the chat closes. The preview build and explicit production publish continue through their existing flows.

While a task runs, Enter and the primary composer action add durable FIFO items to `storefront_agent_sessions.queued_messages`. Entries have stable IDs, text, and optional company/conversation-scoped R2 image metadata. The queue supports atomic drag reorder, delete, and per-item steer through the existing Pi `session.steer()` path. Edit temporarily removes an item into the unified composer while preserving its ID and neighboring item IDs; save reinserts it beside a surviving neighbor even if earlier items ran or the queue was reordered meanwhile. The unified bordered composer contains image previews, a borderless textarea, image button, blue soft Plan control, collapsed selected-model label, and the right-aligned send/queue action. When a queued image item runs, Storetools retrieves its durable R2 bytes and passes them through the normal sandbox image flow without storing base64 in PostgreSQL.

During a Pi run, sandbox `message_update` events update the internal `writing` stage but their text deltas are not streamed or concatenated into the seller reply. Tool execution remains visible through structured activity events. When the run becomes idle, the sandbox extracts text only from the final assistant message in `active.session.messages`; that single final summary becomes `turn.text`, the persisted PostgreSQL reply, and the message rendered by `ChatSlideover.vue`.
