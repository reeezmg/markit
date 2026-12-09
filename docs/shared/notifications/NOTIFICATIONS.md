# Shared notification center

This host feature stays outside the app documentation tree.

## Notification Pages

### `pages/notifications.vue` — Notification Center

Head-office admins have a local Company / branch form selector. The page passes its scope into `useNotifications(scope)` so reads and explicit mark-read actions carry the same authorized company. The composable's optional scope preserves active-session behavior in global notification widgets. Changing the page selection remounts its state; existing stale-response guards still protect unread counts.
**Data source:** `useNotifications()` composable — returns `notifications` (array), `markAllAsRead()`, `markAsRead(id)`, `unreadCount`

**Tabs:** Unread / All, using the numeric index expected by Nuxt UI 2. The script declares TypeScript explicitly. Viewing or switching tabs does not mutate notifications; the explicit Mark all as read button performs that action and reports failure.

**Per-notification rendering:**
- Icon + title + body + relative timestamp (`formatRelativeTime()`)
- Each computed row stores its own `getAction(notification)` result, so lazy button slots cannot read another row's action. The action supplies the route and label.

**Unread badge:** shown in navbar via `unreadCount` from composable

---
