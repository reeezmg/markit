import { startStorefrontInteraction } from '~/apps/storefront/server/features/storefront/editor/storefrontAgent'
import { failDesignProfile, saveGeneratingDesignProfile } from '~/apps/storefront/server/features/storefront/editor/storefrontDesign'
import { isStorefrontModelKey } from '~/apps/storefront/server/features/storefront/editor/storefrontModel'

function field(value: unknown, label: string, max: number, required = false) {
  const text = String(value || '').trim()
  if ((required && !text) || text.length > max) throw createError({ statusCode: 400, statusMessage: `Invalid ${label}` })
  return text
}

export default defineEventHandler(async (event) => {
  const requestStartedAt = Date.now()
  const session = await requireAuthSession(event)
  const body = await readBody<any>(event)
  const companyDescription = field(body?.companyDescription, 'company description', 4000, true)
  const designDirection = field(body?.designDirection, 'design direction', 4000, true)
  const figmaUrl = field(body?.figmaUrl, 'Figma URL', 1000)
  const assetNotes = field(body?.assetNotes, 'asset notes', 4000)
  const notes = field(body?.notes, 'notes', 4000)
  const model = field(body?.model || 'gemini-3.1-pro', 'model', 80, true)
  if (!isStorefrontModelKey(model)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid model' })
  }
  const images = Array.isArray(body?.images) ? body.images : []
  if (images.length > 4 || images.some((image: any) => !image?.mimeType?.startsWith('image/') || !image.data || image.data.length > 8_000_000)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid design reference image' })
  }
  const assets = Array.isArray(body?.assets) ? body.assets : []
  if (assets.length > 6 || assets.some((asset: any) =>
    !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,119}$/.test(String(asset?.name || ''))
    || !asset?.data || asset.data.length > 2_100_000
    || String(asset?.mimeType || '').length > 120
  )) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid design asset' })
  }
  const conversationId = `design_${session.data.companyId}`
  await saveGeneratingDesignProfile(session.data.companyId, {
    companyDescription, designDirection, figmaUrl, assetNotes, notes, model, conversationId,
  })
  const prompt = `[MARKIT_INITIAL_DESIGN]
Create a brand-specific homepage and product card, and carry their design across the storefront through shared CSS.

## Company and products
${companyDescription}

## Verified company identity
Before designing, read company-info.json in the storefront root. It is generated from this company's database-backed public store profile before the AI starts. Use its store.name, logoUrl, phone, email, address, social links and currency as the factual company identity. The description above describes the business; it does not replace the saved company name. Never invent missing contact details. Keep live API data authoritative in the rendered storefront and use the snapshot as its initial/offline fallback.

## Desired design
${designDirection}

## Figma reference
${figmaUrl || 'None supplied'}

## Logos, fonts and other assets
${assetNotes || 'None supplied'}
${assets.length ? `Uploaded files are available in .markit/design-inputs/: ${assets.map((asset: any) => asset.name).join(', ')}. Copy only the assets the storefront actually uses into the appropriate tracked public/source asset directory.` : ''}

## Other notes
${notes || 'None supplied'}

Derive .agents/skills/storefront-design/SKILL.md and the design system from the owner brief, company facts and any supplied references. Rethink the structure of the homepage and ProductCard.vue around how customers discover and compare this company's products. Use shared styles for typography, navigation, buttons, inputs, cards, forms and states. Keep the existing page templates, including ShopView.vue, ProductView.vue, LoginView.vue, WishlistView.vue, CartView.vue and CheckoutView.vue. Preserve routes, state, API contracts and purchasing behavior. Verify live public reads, the isolated shopping flow and responsive screenshots. Test OTP, orders and payments only through isolated fixtures.`
  try {
    const result = await startStorefrontInteraction({
      runtime: useRuntimeConfig(event), companyId: session.data.companyId, userId: session.data.id, conversationId,
      prompt, displayPrompt: 'Create and apply my storefront design system', model,
      images, assets, requestStartedAt,
    })
    return { ...result, status: 'GENERATING', conversationId }
  } catch (error) {
    await failDesignProfile(session.data.companyId, error)
    throw error
  }
})
