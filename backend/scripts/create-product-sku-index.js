/**
 * Create the unique, case-insensitive SKU index.
 *
 * DO NOT RUN THIS UNTIL scripts/backfill-product-skus.js has been applied to
 * the database. Existing products without a SKU are excluded from the index,
 * but any duplicate non-empty SKUs would make index creation fail.
 *
 * Usage (from backend/):
 *   node scripts/create-product-sku-index.js            # dry run — no writes
 *   node scripts/create-product-sku-index.js --apply    # create the index
 */
import mongoose from 'mongoose'
import dns from 'dns'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import Product from '../src/models/Product.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const apply = process.argv.includes('--apply')
const INDEX_NAME = 'sku_unique_nonempty_ci'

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

const dnsServers = process.env.DNS_SERVERS
  ? process.env.DNS_SERVERS.split(',').map((s) => s.trim())
  : null
if (dnsServers) dns.setServers(dnsServers)

const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL
if (!mongoUri) {
  console.error('Missing MongoDB URI. Set MONGODB_URI (or MONGO_URI/DATABASE_URL) in backend/.env.')
  process.exit(1)
}

async function main() {
  await mongoose.connect(mongoUri)
  console.log(apply ? 'APPLY MODE: creating the SKU index.' : 'DRY RUN: no index will be created (pass --apply to create).')

  const existing = await Product.collection.indexes()
  const already = existing.find((i) => i.name === INDEX_NAME)
  if (already) {
    console.log(`Index "${INDEX_NAME}" already exists:`, JSON.stringify(already))
    await mongoose.disconnect()
    return
  }

  // Fail before touching the index if two non-empty SKUs collide
  // case-insensitively. The backfill should have prevented this.
  const duplicates = await Product.aggregate([
    { $match: { sku: { $type: 'string', $gt: '' } } },
    { $group: { _id: { $toLower: '$sku' }, count: { $sum: 1 }, ids: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } },
  ])
  if (duplicates.length > 0) {
    console.error('Duplicate non-empty SKUs found — fix these before creating the index:')
    for (const d of duplicates) console.error(`- ${d._id}: ${d.count} products (${d.ids.join(', ')})`)
    await mongoose.disconnect()
    process.exit(1)
  }

  const definition = {
    key: { sku: 1 },
    name: INDEX_NAME,
    unique: true,
    collation: { locale: 'en', strength: 2 }, // case-insensitive
    partialFilterExpression: { sku: { $type: 'string', $gt: '' } },
  }
  console.log('Index definition:', JSON.stringify(definition))

  if (!apply) {
    console.log('\nDry run complete. No index created.')
    await mongoose.disconnect()
    return
  }

  await Product.collection.createIndex(definition.key, {
    name: definition.name,
    unique: definition.unique,
    collation: definition.collation,
    partialFilterExpression: definition.partialFilterExpression,
  })
  console.log(`\nCreated index "${INDEX_NAME}".`)
  await mongoose.disconnect()
}

main().catch(async (err) => {
  console.error(err)
  try { await mongoose.disconnect() } catch {}
  process.exit(1)
})
