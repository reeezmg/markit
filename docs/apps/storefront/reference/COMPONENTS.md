# Storefront Components

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Store Frontend Components

Historical reference: the product/store components described in this section are
absent from the current `components/` and `features/` trees. Their former source
paths below are not integration entry points. See [Customer storefront architecture](<CUSTOMER-STOREFRONT.md>)
for the current storefront architecture.

### `components/products/ProductCard.vue`
Product card used in the store frontend grid (`store/[[company]]/index.vue`).
- **Props:** `index: number`, `variant: VariantWithProduct`
- **Emits:** `quick-view(variant, selectedSize)`
- **Badges:** "New" (if created within 14 days), discount % badge
- **Image carousel:** cycles through all variants of the same product via prev/next buttons
- **Size selection:** inline `UBadge` buttons; out-of-stock sizes shown struck-through + 50% opacity
- **Add to cart:** requires size selection if sizes exist — shows toast with size action buttons if size not chosen. Calls `cartStore.addToCart()`
- **Like toggle:** `likeStore.toggleLike()` — shows liked state via heart icon fill
- **Quick view:** emits `quick-view` event to parent (handled in `store/index.vue`)
- **Navigation:** clicking card navigates to `/store/{company}/products/{productId}?variant={variantId}`
- **Out of stock overlay:** semi-transparent overlay + "Out of Stock" badge

### `components/products/CartButton.vue` / `WishlistButton.vue` / `VariantCard.vue`
Not read in detail — smaller helper components for the store frontend. Likely wrapper buttons around `cartStore` and `likeStore` actions.

### `StoreBanner.vue`
Auto-rotating hero banner for the store frontend.
- **Data:** hardcoded 2 banners (Summer Collection, New Arrivals) — Unsplash images, not dynamic
- **Rotation:** `setInterval` every 5s, no cleanup on `onUnmounted` (**memory leak**)
- **Indicators:** dot buttons at bottom to jump to a specific banner
- Used in: `store/[[company]]/index.vue` (if referenced)

### `StoreCategoryCard.vue`
Category card linking to `/store/{company}/categories/{id}`.
- **Props:** `category` (with `products[]`), `company` (route param string)
- **Displays:** category image or placeholder icon, category name overlay, product count
- Used in: store frontend category grid

### `StoreSection.vue`
Simple section wrapper with a heading slot.
- **Props:** `title: string`
- **Renders:** `<h2>` + `<slot />`
- Used in: store frontend to group product grids with headings

### `EmptyCart.vue`
Empty cart state UI — shown when cart has no items.
- Static card with "Your Cart is Empty" message and "Return to Home" button (`to="./"`)
- Used in: store checkout or cart page

---

## Checkout Components (Store Frontend)

Historical reference: `components/Checkout/` is absent from the current source
tree. The component descriptions below document the former Nuxt checkout, not
components available in the current app.

### `components/Checkout/login.vue`
Customer login/register form for the store frontend checkout.
- **Auth:** Firebase phone OTP (`signInWithPhoneNumber` + `RecaptchaVerifier`)
- **Flow:**
  1. Enter phone → "Send OTP" → Firebase sends SMS → shows OTP input
  2. If new client: also shows name + email fields
  3. On OTP verify → `confirmationResult.confirm(otp)` → then `login()`
- **`login()` flow:**
  1. Create `Client` if not found (with name + optional email)
  2. Link to company via `UpdateClient` if not already linked
  3. `authClientLogin(phone)` — sets client session
  4. Ensure `Cart` + `Like` records exist (creates them if missing)
  5. `likeStore._mergeWithServerLikes()` + `cartStore._mergeWithServerCart()` — merges local state with server
  6. Emits `close`
- **Geolocation:** auto-detects country code via `ipapi.co` on mount, prefills dial code
- **Resend timer:** 30-second cooldown between OTP requests
- Used in: `store/[[company]]/index.vue` (shown as modal when not authenticated)

### `components/Checkout/contact.vue`
Delivery address selector for the store checkout.
- **Data:** `useFindManyAddress({ where: { clientId } })` — client's saved addresses
- **Select existing:** `USelect` dropdown; switching updates `active` flag on both old + new address via `useUpdateAddress`
- **Add new:** inline form fields (name, street, locality, city, state, pincode) → `useCreateAddress` with `active: true`
- **Emits:** `update(addressId)` to parent whenever active address changes
- **Bug:** `console.log(formData)` on save
- Used in: `store/[[company]]/checkout/index.vue`

### `components/Checkout/item.vue`
Cart item list + order summary for the store checkout.
- **Data:** `useFindManyVariant` fetching only variantIds currently in cart (select: id, name, sprice, dprice, images, discount, items, product+category, company)
- **Cart operations:** increment/decrement qty via `cartStore.addToCart()` with `qty: ±1`, remove via `cartStore.removeFromCart()`
- **Checkout options:** Standard Purchase, Product Booking, Try-at-home
- **Payment methods:** COD, UPI, CARD (BOOKING type → COD only)
- **Promo code:** calls `POST /api/applyPromoCode` — applies `discountPercent` to `discount.value` (**Note:** this calls the broken route that uses `prisma.promoCode` — see known bugs)
- **Subtotal calc:** `qty × sprice`; zero for TRY_AT_HOME/BOOKING
- **Discount calc:** `(sprice × discount%) × qty` per variant
- **Emits:** `update({ total, subtotal, discount, deliveryFees, paymentMethod, checkoutOption, bookingDate, items })` reactively via `watchEffect`
- **Bug:** `console.log(variants.value, orderItems.value)` in `watchEffect`
- Used in: `store/[[company]]/checkout/index.vue`

---
