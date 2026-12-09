## Auth Pages

### `pages/login.vue`
- `definePageMeta({ layout: false })` — uses no layout (standalone page)
- Form fields: `email`, `password` (Zod validation: email format, password min 6 chars)
- Uses `UAuthForm` from Nuxt UI for the login form
- On submit: calls `authLogin(email, password)` from `auth/composables/auth.ts`
  - Page/server normalize email by trimming and lowercasing; the shared lookup is case-insensitive, including for direct API callers.
  - POST `/api/auth/login` → sets session cookie
  - calls `useAuth().updateSession()` to hydrate reactive session
  - redirects to `useAuth().redirectTo.value || '/dashboard'`
- Login performs no browser/native push registration; Firebase push support has been removed.
- `reject` ref: set to `false` on error to show `UAlert` error banner
- Password hint links to `/forgot-password`
- **Bugs:** Two `console.log` statements left in (line 15: `route.query.code`; line 19: `watchEffect` logging session ID)
- `route.query.code` is read but never used anywhere in the component

---

### `pages/forgot-password.vue`
- `definePageMeta({ layout: false })` — standalone unauthenticated page
- Step 1: email input validates format and checks `/api/auth/existinguser`; if found, sends OTP via `POST /api/send-otp`
- Step 2: OTP, new password, confirm password fields are shown after OTP send
- On submit: `POST /api/auth/resetPassword` with `{ email, otp, password }`
  - Server validates OTP against `email_otps`
  - On success, updates `users.password` and deletes the OTP in one transaction
  - Redirects to `/login` after success

---

### `pages/register.vue`
- `definePageMeta({ layout: false })` — standalone page
- Registration is a **2-step flow**: email verification → fill remaining fields
  - Step 1: Enter email → click "Verify Email" → OTP sent via `POST /api/send-otp`
  - Step 2: Enter OTP → click "Verify OTP" → `POST /api/verify-otp` → `isEmailVerified = true`
  - Step 3: Remaining fields shown only after `isEmailVerified`: name, password, confirmPassword, companyname, plan
- Plan pre-filled from `route.query.plan` (e.g. `/register?plan=pro`); defaults to `free` when the query is missing or invalid
- `checkEmail(email)` called concurrently with OTP send → `POST /api/auth/existinguser`
  - If email already exists: toast "You're about to link a new company to an existing email" → `emailExist = true` → skip confirmPassword field; password is treated as the existing account password
- On submit: `authRegister(email, name, companyname, password, plan, 'buyer')`
  - POST `/api/auth/register` → creates company + user (or links to existing user)
  - Immediately calls `authLogin` after successful register → auto-login

---

### `POST /api/auth/register`
**File:** `auth/server/api/auth/register.post.ts`
- Body: `{ email, name, companyname, password, type, plan }`
- Flow:
  1. Normalize/validate body: email lowercase, required name/company/password, valid company type, valid plan (default `free`)
  2. `findUserByEmail(email)` — case-insensitive existing-user check
  3. If user exists, compare `hash(password)` to the existing password before creating a company; mismatch returns 401
  4. `registerCompanyWithOwner` starts one transaction, locks the normalized email with the shared `user-email:` advisory-lock key, then rechecks the User/password before creating anything. This closes races with other registrations and staff additions.
  5. Creates the company with product/variant input defaults; reuses the existing User or creates a lowercase-email User, then adds its admin membership with code `1`. Existing passwords are preserved.
  6. Creates the Purchase expense category, CRM pipeline and default company accounts in that same transaction; any failure rolls everything back.
- Returns: `{ message: 'Successfully registered!' }`
- Tables touched: `companies`, `users`, `company_users`, `product_inputs`, `variant_inputs`, `expense_categories`, `pipelines`

---

### `POST /api/send-otp`
**File:** `server/api/send-otp.ts`
- Body: `{ email }`
- Generates 6-digit OTP via `generateOtp()` from `server/utils/otp`
- Upserts to `email_otps` table (`email` is unique key): `{ email, otp, expiresAt: now + 10 min }`
- Sends email via `sendEmailWithOtp(email, otp)` from `server/utils/mailer`
- Returns: `{ message: 'OTP sent successfully' }`

---

### `POST /api/verify-otp`
**File:** `server/api/verify-otp.ts`
- Body: `{ email, otp }`
- Looks up `EmailOtp` record by email
- Checks expiry: if `record.expiresAt < now` → deletes record → throws 410
- Checks OTP match: throws 401 on mismatch
- On success: deletes the `email_otp` record (single-use)
- Returns: `{ message: 'OTP verified successfully' }`

---

### `POST /api/auth/resetPassword`
**File:** `auth/server/api/auth/resetPassword.post.ts`
- Body: `{ email, otp, password }`
- Flow:
  1. Normalize email; require email, OTP, and password
  2. Reject passwords shorter than 6 characters
  3. `findUserByEmail(email)` — returns 404 if the seller account does not exist
  4. `prisma.emailOtp.findUnique({ where: { email } })` — validates OTP presence, expiry, and exact OTP match
  5. `prisma.$transaction([user.update(password: hash(password)), emailOtp.delete(email)])` — atomically changes the password and consumes the OTP
- Returns: `{ message: 'Password reset successfully' }`

---

## Shared settings and ERP offline sales

> **Settings moved to dedicated file:** See [SETTINGS.md](<../settings/SETTINGS.md>) for full settings documentation (general, store, printer, members, auth composable).

---

Offline sales belong to [ERP](<../../apps/erp/offline/OFFLINE.md>).
