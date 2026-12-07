import { getProducts } from '../lib/api'
import { buildMerchantFeed } from '../lib/merchantFeed.js'

// On-demand: new products and price/stock changes are reflected without a deploy.
export const prerender = false

// Short CDN/browser cache. Google Merchant Center fetches the feed on its own
// schedule, so a few minutes of staleness is fine and protects the API.
const CACHE_CONTROL = 'public, max-age=300, s-maxage=900, stale-while-revalidate=600'

export async function GET() {
  try {
    const products = await getProducts()
    if (!Array.isArray(products)) {
      throw new Error('products API did not return an array')
    }
    const xml = buildMerchantFeed(products)
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': CACHE_CONTROL,
      },
    })
  } catch (err) {
    console.error('[merchant-feed] could not build feed:', err)
    return new Response('Merchant feed temporarily unavailable', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }
}
