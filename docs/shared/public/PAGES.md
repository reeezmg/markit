# Shared public and marketing pages

Host route source paths are relative to `storetools/`. Seller editing and customer storefront contracts are documented in [Storefront](<../../apps/storefront/README.md>).


### `pages/index.vue` — Unified AI commerce landing page

Public, server-rendered marketing page using `layouts/brand.vue`, forced light colour mode and `auth: false`. It replaces the former consumer and seller landing pages. It does not perform its former page-level logged-in redirect; existing global auth/session restoration still applies.

- The shared warm-studio design system lives in `assets/css/brand.css`; navigation, mobile menu and footer live in `layouts/brand.vue`. Orange is the action/accent colour, cream the canvas, apricot the supporting surface, and warm charcoal the contrasting ERP panel. Cards use the shared 16px outer radius and 8px control radius. Extend these tokens and shared card rules rather than introducing unrelated section palettes; product photography can retain its own colours. The journal uses the same palette.
- The hero, metadata, navigation and FAQ introduce **A-commerce (agentic commerce)**. `#acommerce` explains direction → AI storefront development → merchant review/publishing. The [Amboras explanation](https://www.amboras.com/what-is-agentic-ecommerce) informed the category definition; the page describes Markit's own preview/publish workflow and does not promise unattended optimisation or autonomous commerce operations.
- `assets/css/brand-motion.css` provides finite hero/underline/floating-card entrances and hover feedback. The page's IntersectionObserver adds one-time Web Animations API reveals to off-screen section headings/cards without hiding server-rendered content. Reduced-motion preferences disable CSS motion and are checked before every reveal; a live preference change cancels active reveals. Unmount disconnects the observer, cancels animations and removes the preference listener. Pricing and demo changes remain user-triggered.
- Sections cover AI storefront development, an explicitly labelled interactive demonstration, content/image/SEO assistance, custom plugin and agent development ideas, existing retail ERP workflows, pricing and visible questions/answers. The journal section and all blog links are omitted from the landing page and shared header/mobile/footer navigation; articles remain accessible at their public URLs.
- `features/home/index/components/MarketingStorefrontDemo.vue` offers four local design prompts (accessories, skincare, streetwear, coffee), each with its own generated WebP storefront screenshot in `public/images/marketing/demo-*.webp`. `assets/css/storefront-demo.css` styles the responsive preview and animated simulated terminal. Clicking runs three stages over 2.1 seconds before revealing the loaded image; reduced-motion users skip the delay. New clicks cancel previous timers and image callbacks; failed loads expose a retry and pending work is cleared on unmount. The UI labels the sequence as a simulation: it does not invoke a model or edit a real store. ERP graphics are also explicitly illustrative.
- `data/marketing.ts` owns the visible FAQ and four screenshot-specified marketing plans: Basic, Pro, Advanced and Plus. Monthly prices are INR 4,695 / 10.06K / 38.23K / 239.5K; yearly monthly equivalents are INR 3,737 / 9,103 / 34.5K / 239.5K. Yearly totals derive from these displayed rates. Savings vary by plan.
- Start-for-free links go to `/register` without passing the new plan names. Registration still supports the existing free/lite/pro values; the marketing change does not provision paid entitlements or implement subscription billing. Plus uses the existing public contact email.
- Custom plugins and agents are described as development projects requiring their own integrations, permissions and testing, not as preinstalled features.
- Generated imagery is local under `public/images/marketing/`; the page uses the compressed WebP. The asset README records the original prompt and tool.
- Home metadata includes canonical, Open Graph/Twitter image, Organization/WebSite and FAQPage JSON-LD. FAQ answers are rendered visibly from the same data. Search placement is not guaranteed; Google retired FAQ rich results in May 2026.

### `pages/landing.vue` and `pages/storelanding.vue` — Legacy redirects

Both routes permanently redirect to `/`. `nuxt.config.ts` defines Nitro 301 rules and each page provides a `navigateTo` fallback for client navigation. There is only one active landing-page implementation.

### `/blogs` — The Commerce Edit

`pages/blogs.vue` is the brand-layout parent. `pages/blogs/index.vue` lists ten original articles from `data/commerce-articles.ts`; `pages/blogs/[slug].vue` renders their full server-rendered content, table of contents, related links and signup CTA. Unknown slugs throw 404. Article metadata uses canonical URLs, BlogPosting and BreadcrumbList JSON-LD, with no invented reviews or publication dates. The existing static Try N Buy article remains available at its original URL.

The sitemap configuration includes only home, public blogs and terms; dynamic article URLs are supplied explicitly from the article data. The library covers storefront creation, A-commerce, SEO, custom plugins/agents, retail ERP, AI briefs, imagery, product pages, bundles and shopping assistants. Articles retain visible content, canonical metadata, related links and sitemap discovery even though they are not promoted on the landing page. These are reviewed static articles included in source, not a recurring unattended publishing service. Add an article to the data module to include it in the journal and sitemap. No new database, AI API call or scheduler is needed to render these pages.

---
### `pages/launching.vue` — "Launching Soon" Placeholder
Consumer-facing coming soon page. Uses `layout: false`.

**Content:** `ULandingHero` with "Launching soon. The way you shop locally is about to change." + logo + `/images/hero.png`

**Navbar buttons:** "List Your Shop" → `/getting-started`, "Login" → `/getting-started`, "Register" → `/getting-started` (all redirect to same placeholder)

---

### `pages/marketplace.vue` — Internal Seller Marketplace
**Purpose:** Allows logged-in users to browse and discover seller companies on the platform.

**Data:** `useFindManyCompany` — filtered by `type: 'seller'` + `status: true` + name search

**Components:** `CompanyCard` rendered in a responsive grid (1/2/3/4 cols)

**Bugs:** `console.log(companies)` at module scope — logs all companies on mount

---

### `pages/nonetwork.vue` — Offline Error Page
**Purpose:** Shown when the Capacitor app detects network loss; stored previous route in `localStorage['prevRoute']`.

**Retry logic:**
- "Retry" button → checks `navigator.onLine` → if online, reads `localStorage['prevRoute']` and navigates back
- `window.addEventListener('online', ...)` in `onMounted` — auto-retries when connectivity restores
- Listener cleaned up in `onBeforeUnmount`

---

### `pages/terms.vue` — Terms of Service & Privacy Policy
Static legal page with 30 sections. Uses `useSeoMeta`. No script logic beyond meta setup.

**Content sections:** Agreement, Eligibility, Platform Overview, User Accounts, Try-at-Home Service (highlighted), Booking & Orders, Payments, Cancellation & Refunds, Delivery, User Responsibilities, Seller Terms, IP, Liability, Indemnification, Suspension, Governing Law (Karnataka, India), Dispute Resolution, Changes, Privacy Policy (embedded), Data Collection/Use/Sharing/Cookies/Retention/Security/Rights/Third-Party/Children's/Updates, Contact (reez@markit.co.in, Mangaluru)

---

### `pages/blogs/what_is_try_n_buy.vue` — Blog: Try N Buy Explainer
Static marketing blog article. No script logic beyond `useSeoMeta`.

**Sections:**
- How it Works (4-step): Browse → Pay delivery → Try at home → Keep or return
- Why Customers Love It (bullet list)
- Why Stores Choose Markit (bullet list)
- Testimonial quote
- CTA: `BlogCTAStoreCTA` component

---

### `pages/marketing/index.vue` — Empty Stub
`<template></template>` — completely empty.

---
