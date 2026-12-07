/**
 * Backfill missing product SKUs.
 *
 * Google Merchant Center maps schema.org Product.sku to its required `id`
 * attribute, so every product needs a stable, unique SKU. This script fills
 * only products whose SKU is empty, using the pattern:
 *
 *   BRAND-PRODUCTTYPE-NNN   e.g. PETZL-CORAX-CLIMBING-HARNESS-001
 *
 * It never changes an existing SKU and never touches GTIN or MPN.
 *
 * Usage (from backend/):
 *   node scripts/backfill-product-skus.js            # dry run — no writes
 *   node scripts/backfill-product-skus.js --apply    # write to the database
 *
 * Take a database backup before using --apply.
 */
import mongoose from 'mongoose'
import dns from 'dns'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import Product from '../src/models/Product.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const apply = process.argv.includes('--apply')

// Merchant Center's `id` attribute is limited to 50 characters.
const MAX_SKU_LENGTH = 50
const SEQUENCE_SPACE = 4 // "-001"

function loadEnvFile(file) {
  try {
    const text = fs.readFileSync(file, 'utf8')
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      const i = line.indexOf('=')
      if (i <= 0) continue
      const key = line.slice(0, i).trim()
      let val = line.slice(i + 1).trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1)
      if (process.env[key] == null) process.env[key] = val
    }
  } catch {}
}

loadEnvFile(path.join(__dirname, '..', '.env'))
loadEnvFile(path.join(__dirname, '..', '.env.local'))

// Same optional DNS override as src/index.js — some networks block the
// mongodb.net SRV lookup.
const dnsServers = process.env.DNS_SERVERS
  ? process.env.DNS_SERVERS.split(',').map((s) => s.trim())
  : null
if (dnsServers) dns.setServers(dnsServers)

const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL
if (!mongoUri) {
  console.error('Missing MongoDB URI. Set MONGODB_URI (or MONGO_URI/DATABASE_URL) in backend/.env.')
  process.exit(1)
}

/** Uppercase ASCII token: "G-View" → "G-VIEW", "CORDEX PLUS" → "CORDEX-PLUS". */
function asciiToken(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    // Keep a trailing "+" meaningful: "GriGri+" → GRIGRI-PLUS, not GRIGRI.
    .replace(/\+/g, ' PLUS ')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase()
}

/**
 * The product-type part of the SKU. Names that already start with the brand
 * ("SALEWA Rock Climbing Helmet") drop that prefix so the SKU is not
 * SALEWA-SALEWA-ROCK-CLIMBING-HELMET.
 */
function productType(name, brand) {
  let type = String(name || '').trim()
  const brandText = String(brand || '').trim()
  if (brandText) {
    const escaped = brandText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    type = type.replace(new RegExp(`^${escaped}[\\s-]+`, 'i'), '')
  }
  return asciiToken(type)
}

function baseSku(product) {
  const brand = asciiToken(product.brand) || 'GEAR'
  const type = productType(product.name, product.brand) || 'PRODUCT'
  const maxBase = MAX_SKU_LENGTH - SEQUENCE_SPACE
  let base = `${brand}-${type}`
  if (base.length > maxBase) base = base.slice(0, maxBase).replace(/-+$/g, '')
  return base || 'GEAR-PRODUCT'
}

function buildPlan(products) {
  // Case-insensitive uniqueness, seeded with every existing SKU so generated
  // values can never collide with the two SIMOND SKUs (one is lowercase).
  const used = new Set(
    products.map((p) => String(p.sku || '').trim()).filter(Boolean).map((s) => s.toLowerCase())
  )
  const nextSequence = new Map()
  const plan = []

  for (const product of products) {
    const current = String(product.sku || '').trim()
    if (current) {
      plan.push({ product, action: 'keep', proposed: current })
      continue
    }

    const base = baseSku(product)
    let n = nextSequence.get(base) || 1
    let proposed
    do {
      proposed = `${base}-${String(n).padStart(3, '0')}`
      n += 1
    } while (used.has(proposed.toLowerCase()))

    nextSequence.set(base, n)
    used.add(proposed.toLowerCase())
    plan.push({ product, action: 'add', proposed })
  }

  return plan
}

function line(value, width) {
  return String(value ?? '').slice(0, width).padEnd(width)
}

async function main() {
  await mongoose.connect(mongoUri)
  console.log(apply ? 'APPLY MODE: writing changes to database.' : 'DRY RUN: no database writes (pass --apply to write).')
  console.log('IMPORTANT: take a database backup before using --apply.')

  const products = await Product.find({}).sort({ createdAt: 1, _id: 1 })
  const plan = buildPlan(products)
  const missing = plan.filter((p) => p.action === 'add')

  console.log(`\nProducts scanned: ${products.length}`)
  console.log(`Already have a SKU: ${plan.length - missing.length}`)
  console.log(`Missing a SKU: ${missing.length}\n`)

  console.log(`${line('ACTION', 8)}${line('PRODUCT', 40)}${line('BRAND', 22)}${line('PROPOSED SKU', 52)}`)
  for (const entry of plan) {
    console.log(
      `${line(entry.action === 'add' ? 'ADD' : 'keep', 8)}` +
      `${line(entry.product.name, 40)}` +
      `${line(entry.product.brand, 22)}` +
      `${line(entry.proposed, 52)}`
    )
  }

  if (!apply) {
    console.log('\nDry run complete. No changes written.')
    await mongoose.disconnect()
    return
  }

  let written = 0
  for (const entry of missing) {
    // Only fill a still-empty SKU. Mongoose updates updatedAt normally so the
    // sitemap's lastmod reflects the backfill.
    const result = await Product.updateOne(
      { _id: entry.product._id, $or: [{ sku: '' }, { sku: null }, { sku: { $exists: false } }] },
      { $set: { sku: entry.proposed } }
    )
    if (result.modifiedCount > 0) written += 1
  }

  console.log(`\nApplied SKUs to ${written} product(s).`)
  await mongoose.disconnect()
}

main().catch(async (err) => {
  console.error(err)
  try { await mongoose.disconnect() } catch {}
  process.exit(1)
})
