#!/usr/bin/env node
/**
 * Validate the Merchant Center feed built from the products API.
 *
 * Usage (from frontend/astro):
 *   npm run validate:feed
 *   FEED_API_URL=https://example.com/api/products npm run validate:feed
 *   npm run validate:feed -- --simulate-skus
 *
 * `--simulate-skus` assigns a synthetic SIM-<id> SKU in memory to products that
 * lack one, so the expected feed after the SKU backfill can be reviewed before
 * the database is touched. It never writes to the API or the database.
 *
 * The script validates only items that made it into the feed. Excluded products
 * are reported separately so missing SKUs/conditions remain visible without
 * making the validation itself fail. Items sharing an identical title are
 * reported as warnings.
 */
import {
  GOOGLE_PRODUCT_CATEGORY,
  MAX_DESCRIPTION,
  MAX_TITLE,
  PLACEHOLDER_BRANDS,
  buildFeedResult,
  canonicalProductUrl,
  findDuplicateTitles,
} from '../src/lib/merchantFeed.js'

const SIMULATE_SKUS = process.argv.includes('--simulate-skus')

const API_URL =
  process.env.FEED_API_URL ||
  'https://climb-crux-backend.onrender.com/api/products'

const REQUIRED_FIELDS = [
  'id',
  'title',
  'description',
  'link',
  'imageLink',
  'price',
  'availability',
  'condition',
  'googleProductCategory',
  'productType',
]

const isNonEmpty = (value) => String(value ?? '').trim().length > 0
const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || '').trim())

function mapProducts(raw) {
  return (raw || []).map((product) => {
    if (!product || typeof product !== 'object') return product
    const { _id, __v, ...rest } = product
    return { id: product.id || _id, ...rest }
  })
}

/** Dry-run stand-in for the SKU backfill: deterministic, in memory only. */
function simulateSkus(products) {
  return products.map((product) => {
    if (!product || typeof product !== 'object') return product
    if (String(product.sku || '').trim()) return product
    const id = String(product.id || product._id || '')
    return { ...product, sku: `SIM-${id.slice(-8).toUpperCase()}` }
  })
}

async function main() {
  const response = await fetch(API_URL, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) {
    throw new Error(`API returned ${response.status} ${response.statusText}`)
  }

  const raw = await response.json()
  if (!Array.isArray(raw)) throw new Error('API did not return an array')

  const products = mapProducts(raw)
  const feedProducts = SIMULATE_SKUS ? simulateSkus(products) : products
  const { items, excluded } = buildFeedResult(feedProducts)

  const errors = []
  const warnings = []
  const seen = new Map()
  const seenLower = new Map()
  const productsBySku = new Map()

  for (const product of feedProducts) {
    const sku = String(product?.sku || '').trim()
    if (sku) productsBySku.set(sku, product)
  }

  for (const [index, item] of items.entries()) {
    const label = item.id || `(item ${index + 1})`
    const fail = (message) => errors.push(`[${label}] ${message}`)
    const warn = (message) => warnings.push(`[${label}] ${message}`)

    for (const field of REQUIRED_FIELDS) {
      if (!isNonEmpty(item[field])) fail(`missing ${field}`)
    }

    if (isNonEmpty(item.title) && item.title.length > MAX_TITLE) {
      fail(`title is ${item.title.length} chars (max ${MAX_TITLE})`)
    }
    if (isNonEmpty(item.description) && item.description.length > MAX_DESCRIPTION) {
      fail(`description is ${item.description.length} chars (max ${MAX_DESCRIPTION})`)
    }
    if (!isHttpUrl(item.link)) fail('link is not an absolute http(s) URL')
    if (!isHttpUrl(item.imageLink)) fail('imageLink is not an absolute http(s) URL')
    for (const image of item.additionalImageLinks || []) {
      if (!isHttpUrl(image)) fail(`additional image is not http(s): ${image}`)
    }

    if (!Number.isFinite(item.price) || item.price <= 0) {
      fail('price must be a positive number')
    }
    if (item.salePrice != null) {
      if (!Number.isFinite(item.salePrice) || item.salePrice <= 0) {
        fail('salePrice must be a positive number')
      } else if (item.salePrice >= item.price) {
        fail('salePrice must be lower than price')
      }
    }

    if (!['in stock', 'out of stock'].includes(item.availability)) {
      fail(`availability must be "in stock" or "out of stock" (got ${item.availability})`)
    }
    if (!['new', 'used'].includes(item.condition)) {
      fail(`condition must be "new" or "used" (got ${item.condition})`)
    }
    if (item.googleProductCategory !== GOOGLE_PRODUCT_CATEGORY) {
      fail(`googleProductCategory must be ${GOOGLE_PRODUCT_CATEGORY}`)
    }
    if (item.brand && PLACEHOLDER_BRANDS.has(item.brand.toUpperCase())) {
      fail(`placeholder brand leaked into g:brand: ${item.brand}`)
    }
    if (item.brand && !String(item.title).toLowerCase().includes(item.brand.toLowerCase())) {
      fail(`title does not include brand "${item.brand}"`)
    }

    const hasIdentifiers = Boolean(item.gtin || item.mpn)
    if (hasIdentifiers) {
      if (item.identifierExists) {
        fail('identifier_exists must not be set when GTIN or MPN is present')
      }
      if (item.needsIdentifiers) {
        fail('needsIdentifiers must be false when GTIN or MPN is present')
      }
    } else {
      if (item.condition === 'used' && !item.identifierExists) {
        fail('used item with no GTIN/MPN must set identifier_exists=no')
      }
      if (!item.brand && !item.identifierExists) {
        fail('item with no real brand must set identifier_exists=no')
      }
      if (item.condition === 'new' && item.brand) {
        if (item.identifierExists) {
          fail('new branded item with no GTIN/MPN must not set identifier_exists')
        }
        if (!item.needsIdentifiers) {
          fail('new branded item with no GTIN/MPN must be flagged needsIdentifiers')
        }
      }
    }

    const id = String(item.id || '')
    const source = productsBySku.get(id)
    if (!source) {
      warn('no source product found for this SKU')
    } else {
      const expectedLink = canonicalProductUrl(source)
      if (expectedLink && item.link !== expectedLink) {
        warn(`link differs from canonical helper (${item.link} vs ${expectedLink})`)
      }
    }

    if (seen.has(id)) {
      fail(`duplicate id (also item ${seen.get(id) + 1})`)
    } else {
      seen.set(id, index)
    }

    const lower = id.toLowerCase()
    if (seenLower.has(lower)) {
      warn(`id differs only by case from ${seenLower.get(lower)}`)
    } else {
      seenLower.set(lower, id)
    }
  }

  for (const group of findDuplicateTitles(items)) {
    warnings.push(`duplicate title "${group.title}" shared by: ${group.ids.join(', ')}`)
  }

  const reasonCounts = new Map()
  for (const entry of excluded) {
    for (const reason of entry.reasons) {
      reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1)
    }
  }

  const noIdentifiers = items.filter((item) => item.identifierExists)
  const needsIdentifiers = items.filter((item) => item.needsIdentifiers)

  console.log(`API: ${API_URL}`)
  if (SIMULATE_SKUS) {
    const filled = feedProducts.filter((p, i) => p?.sku !== products[i]?.sku).length
    console.log(`SKUs simulated in memory for ${filled} product(s): SIM-<last 8 of _id> (dry run, nothing written)`)
  }
  console.log(`Products fetched: ${products.length}`)
  console.log(`Feed items: ${items.length}`)
  console.log(`Excluded: ${excluded.length}`)
  for (const [reason, count] of [...reasonCounts].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${reason}: ${count}`)
  }

  console.log(`identifier_exists=no: ${noIdentifiers.length}`)
  for (const item of noIdentifiers) console.log(`  ${item.id} | ${item.title}`)

  console.log(`needs GTIN/MPN: ${needsIdentifiers.length}`)
  for (const item of needsIdentifiers) {
    console.log(`  ${item.id} | ${item.title} | ${item.productType}`)
  }

  if (excluded.length) {
    console.log('Excluded products:')
    for (const entry of excluded) {
      console.log(`  ${entry.id} | ${entry.name || '(no name)'} | ${entry.reasons.join('; ')}`)
    }
  }

  if (warnings.length) {
    console.log(`Warnings: ${warnings.length}`)
    for (const warning of warnings) console.log(`  ${warning}`)
  }

  if (errors.length) {
    console.log(`Validation errors: ${errors.length}`)
    for (const error of errors) console.log(`  ${error}`)
    process.exitCode = 1
  } else {
    console.log('Validation errors: 0')
  }
}

main().catch((error) => {
  console.error(`Validation failed: ${error.message}`)
  process.exitCode = 1
})
