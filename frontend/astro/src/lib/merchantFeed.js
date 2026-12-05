/**
 * Google Merchant Center RSS 2.0 product feed.
 *
 * The feed is built from the public products API. It deliberately keeps the
 * mapping in one pure module so it can be generated/checked without a server.
 *
 * Rules:
 * - g:id is the SKU exactly as stored (case preserved); products without a SKU
 *   are excluded and reported.
 * - g:link is the same /shop/<_id>/ URL the sitemap and internal links use,
 *   unless the admin set seo.canonicalUrl.
 * - Draft and archived products are excluded.
 * - Placeholder brands never enter the title or g:brand.
 * - g:title is brand + name, plus the item colour when the catalogue has one,
 *   so near-identical products stay distinguishable. Condition and promo words
 *   never enter the title.
 * - Condition is required: missing/unrecognised conditions are excluded, never
 *   defaulted to new.
 * - identifier_exists=no is only for used items or items with no real brand
 *   when GTIN and MPN are both empty. New branded items without identifiers are
 *   listed for follow-up instead.
 */
import { displayBrand, productTitle } from './productTitle.js'
import { normalizeCondition } from './conditions.js'

export const SITE_URL = 'https://www.climbcruxpakistan.com'

// Google product taxonomy (taxonomy-with-ids.en-US.txt, version 2021-09-21),
// line 4855:
//   7059 - Sporting Goods > Outdoor Recreation > Climbing
// Source: https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt
export const GOOGLE_PRODUCT_CATEGORY = '7059'

export const MAX_TITLE = 150
export const MAX_DESCRIPTION = 5000

const MAX_ADDITIONAL_IMAGES = 10

// Brands that are not manufacturers. STEEL is a material value in this
// catalogue; the rest are common placeholder values.
export const PLACEHOLDER_BRANDS = new Set([
  'MIXED BRANDS',
  'MIXED BRAND',
  'STEEL',
  'UNBRANDED',
  'NO BRAND',
  'N/A',
  'NA',
  'OTHER',
  'GENERIC',
])

function xmlEscape(value) {
  return String(value ?? '')
    // XML 1.0 forbids most C0 control characters.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
  trade: '™',
  reg: '®',
  copy: '©',
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&#(x?)([0-9a-f]+);/gi, (match, hex, code) => {
      const n = parseInt(code, hex ? 16 : 10)
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) {
        return ' '
      }
      return String.fromCodePoint(n)
    })
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name) => NAMED_ENTITIES[name.toLowerCase()] ?? match)
}

/** Strip markup/entities and collapse whitespace for the feed description. */
function plainText(value) {
  const stripped = String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim()
}

function absoluteUrl(value) {
  const url = String(value || '').trim()
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url
  if (url.startsWith('//')) return `https:${url}`
  return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`
}

/** Manufacturer brand for the feed; empty for placeholder/unbranded items. */
export function feedBrand(product) {
  const raw = String(product?.brand || '').trim()
  if (!raw || PLACEHOLDER_BRANDS.has(raw.toUpperCase())) return ''
  // Two catalogue spellings of the same house brand; emit one.
  if (raw.toUpperCase() === 'G-VIEW') return 'G-VIEW'
  return displayBrand(raw)
}

/**
 * Colour(s) from the catalogue. The admin stores colour as a specification
 * (“Color: White, Ash Grey”); a top-level `color` field is accepted too.
 * Google wants multiple colours separated by a slash.
 */
export function feedColor(product) {
  const direct = String(product?.color || '').trim()
  const spec = (Array.isArray(product?.specifications) ? product.specifications : [])
    .find((entry) => /^colou?r$/i.test(String(entry?.key || '').trim()))
  // Admin notes such as "(Different Variants)" are not colours.
  const raw = (direct || String(spec?.value || '').trim()).replace(/\s*\([^)]*\)/g, ' ')
  if (!raw.trim()) return ''

  const colors = raw
    .split(/[,/+&]/)
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const unique = []
  for (const color of colors) {
    if (!unique.some((seen) => seen.toLowerCase() === color.toLowerCase())) {
      unique.push(color)
    }
  }
  return unique.join('/').slice(0, 100)
}

function feedTitle(product, brand, color) {
  const name = String(product?.name || '').trim()
  if (!name) return ''
  let title = brand ? productTitle({ ...product, brand }) : name

  // Append the first colour unless the name already carries it ("Simond Blue
  // Rock Climbing Helmet"), so colours never repeat in a title.
  const firstColor = color.split('/')[0]
  if (firstColor && !title.toLowerCase().includes(firstColor.toLowerCase())) {
    title = `${title} ${firstColor}`
  }
  return title.slice(0, MAX_TITLE)
}

function feedAvailability(product) {
  const status = String(product?.stockStatus || '').toLowerCase()
  if (status === 'out_of_stock') return 'out of stock'
  // A backorder is still orderable, so it is shown as in stock.
  if (status === 'in_stock' || status === 'low_stock' || status === 'backorder') return 'in stock'
  return product?.inStock === false ? 'out of stock' : 'in stock'
}

function conditionInfo(product) {
  const raw = String(product?.condition || '').trim()
  // Older listings stored the condition as a "Condition: Brand New" feature.
  const fromFeature = (product?.features || [])
    .map(String)
    .find((f) => /^condition:/i.test(f))
    ?.replace(/^condition:\s*/i, '')
    .trim() || ''
  const source = raw || fromFeature
  if (!source) return { value: '', issue: 'missing condition' }

  const normalized = normalizeCondition(source)
  if (!normalized) return { value: '', issue: `unrecognized condition: ${source}` }
  return {
    value: normalized === 'Brand New' ? 'new' : 'used',
    issue: '',
  }
}

function feedImages(product) {
  const urls = [product?.imageUrl, ...(product?.images || [])]
    .map(absoluteUrl)
    .filter(Boolean)
  return [...new Set(urls)]
}

/**
 * Product URL used by the sitemap and every internal link: /shop/<_id>/.
 * An admin-set seo.canonicalUrl always wins. The slug is only a fallback; the
 * /shop/<slug>/ alias is not linked from the site or the sitemap.
 */
export function canonicalProductUrl(product) {
  const explicit = String(product?.seo?.canonicalUrl || '').trim()
  if (explicit) return absoluteUrl(explicit)

  // The API client maps `_id` to `id`; accept `_id` too for raw API responses.
  const handle = String(product?.id || product?._id || product?.slug || '').trim()
  if (!handle) return ''
  return `${SITE_URL}/shop/${encodeURIComponent(handle)}/`
}

function resolvePrice(product) {
  const active = Number(product?.price)
  if (!Number.isFinite(active) || active <= 0) return null

  const compareAt = Number(product?.compareAtPrice)
  if (Number.isFinite(compareAt) && compareAt > active) {
    return { price: compareAt, salePrice: active }
  }
  return { price: active, salePrice: null }
}

function itemXml(item) {
  const lines = [
    '    <item>',
    `      <title>${xmlEscape(item.title)}</title>`,
    `      <link>${xmlEscape(item.link)}</link>`,
    `      <description>${xmlEscape(item.description)}</description>`,
    `      <g:id>${xmlEscape(item.id)}</g:id>`,
    `      <g:image_link>${xmlEscape(item.imageLink)}</g:image_link>`,
  ]

  for (const image of item.additionalImageLinks) {
    lines.push(`      <g:additional_image_link>${xmlEscape(image)}</g:additional_image_link>`)
  }

  lines.push(`      <g:price>${item.price.toFixed(2)} PKR</g:price>`)
  if (item.salePrice != null) {
    lines.push(`      <g:sale_price>${item.salePrice.toFixed(2)} PKR</g:sale_price>`)
  }
  lines.push(
    `      <g:availability>${item.availability}</g:availability>`,
    `      <g:condition>${item.condition}</g:condition>`,
    `      <g:google_product_category>${item.googleProductCategory}</g:google_product_category>`,
    `      <g:product_type>${xmlEscape(item.productType)}</g:product_type>`
  )

  if (item.color) lines.push(`      <g:color>${xmlEscape(item.color)}</g:color>`)
  if (item.brand) lines.push(`      <g:brand>${xmlEscape(item.brand)}</g:brand>`)
  if (item.gtin) lines.push(`      <g:gtin>${xmlEscape(item.gtin)}</g:gtin>`)
  if (item.mpn) lines.push(`      <g:mpn>${xmlEscape(item.mpn)}</g:mpn>`)
  if (item.identifierExists) lines.push('      <g:identifier_exists>no</g:identifier_exists>')

  lines.push('    </item>')
  return lines.join('\n')
}

/**
 * Build normalised feed items plus a review list of excluded products.
 * Exported so the validation script and reports use the same rules as the feed.
 */
export function buildFeedResult(products) {
  if (!Array.isArray(products)) throw new Error('Expected an array of products')

  const items = []
  const excluded = []

  for (const product of products) {
    if (!product || typeof product !== 'object') continue

    const productId = String(product.id || product._id || '').trim()
    const sku = String(product.sku || '').trim()
    const name = String(product.name || '').trim()
    const status = String(product.status || '').toLowerCase()

    if (status === 'draft' || status === 'archived') {
      excluded.push({
        id: sku || productId,
        productId,
        name,
        reasons: [`status: ${status}`],
      })
      continue
    }

    const reasons = []
    if (!sku) reasons.push('missing SKU')
    if (!name) reasons.push('missing name')

    const condition = conditionInfo(product)
    if (condition.issue) reasons.push(condition.issue)

    const price = resolvePrice(product)
    if (!price) reasons.push('missing or invalid price')

    const images = feedImages(product)
    if (!images.length) reasons.push('missing image')

    const link = canonicalProductUrl(product)
    if (!link) reasons.push('missing product link')

    const productType = String(product.category || '').trim()
    if (!productType) reasons.push('missing category')

    if (reasons.length) {
      excluded.push({ id: sku || productId, productId, name, reasons })
      continue
    }

    const brand = feedBrand(product)
    const color = feedColor(product)
    const title = feedTitle(product, brand, color)
    if (!title) {
      excluded.push({ id: sku, productId, name, reasons: ['missing title'] })
      continue
    }

    const gtin = String(product.gtin || '').trim()
    const mpn = String(product.mpn || '').trim()
    const hasIdentifier = Boolean(gtin || mpn)
    const identifierExists = !hasIdentifier && (condition.value === 'used' || !brand)
    const needsIdentifiers = !hasIdentifier && condition.value === 'new' && Boolean(brand)

    const fallbackDescription = `${title} from Climb Crux Pakistan.`
    const description = (
      plainText(product.description) || fallbackDescription
    ).slice(0, MAX_DESCRIPTION)

    items.push({
      id: sku,
      title,
      description,
      link,
      imageLink: images[0],
      additionalImageLinks: images.slice(1, 1 + MAX_ADDITIONAL_IMAGES),
      price: price.price,
      salePrice: price.salePrice,
      availability: feedAvailability(product),
      condition: condition.value,
      googleProductCategory: GOOGLE_PRODUCT_CATEGORY,
      productType,
      color,
      brand,
      gtin,
      mpn,
      identifierExists,
      needsIdentifiers,
    })
  }

  return { items, excluded }
}

/**
 * Items that share an identical g:title. Google treats them as near-duplicate
 * listings, so callers surface them as warnings.
 */
export function findDuplicateTitles(items) {
  const byTitle = new Map()
  for (const item of items || []) {
    const title = String(item?.title || '').trim()
    if (!title) continue
    if (!byTitle.has(title)) byTitle.set(title, [])
    byTitle.get(title).push(String(item?.id || ''))
  }
  return [...byTitle]
    .filter(([, ids]) => ids.length > 1)
    .map(([title, ids]) => ({ title, ids }))
}

/** Convenience wrapper for callers that only need the feed items. */
export function buildFeedItems(products) {
  return buildFeedResult(products).items
}

export function buildMerchantFeed(products) {
  const { items } = buildFeedResult(products)

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Climb Crux Pakistan - Product Feed</title>
    <link>${SITE_URL}/</link>
    <description>Climbing equipment and gear from Climb Crux Pakistan.</description>
${items.map(itemXml).join('\n')}
  </channel>
</rss>
`
}
