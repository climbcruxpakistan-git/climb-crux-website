import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { getProduct, getProducts, getProductReviews, submitProductReview, optimizeImage } from '../../lib/api'
import { CONDITION_CONFIG, normalizeCondition } from '../../lib/conditions'
import { displayBrand, productTitle } from '../../lib/productTitle'

const WHATSAPP = '923350044403'
const SITE_URL = 'https://www.climbcruxpakistan.com'

function formatDate(value) {
  if (!value) return ''
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(value)
}

function ConditionIcon({ icon }) {
  const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  if (icon === 'circle-check') return (
    <svg {...common}><circle cx="12" cy="12" r="9.5" /><path d="M8 12.3l2.8 2.8L16.2 9.5" /></svg>
  )
  if (icon === 'history') return (
    <svg {...common}><circle cx="12" cy="12" r="9.5" /><path d="M12 7v5l3 2" /></svg>
  )
  return (
    <svg {...common}><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20 4v5h-5" /></svg>
  )
}

// Copied from Shop.jsx so the detail page's fact rows match the shop cards
// without either page importing the other's component.
function BoxIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
      <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
    </svg>
  )
}

function TruckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 6h11v10H2zM13 10h4l4 3v3h-8" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </svg>
  )
}

function StarRating({ rating, size = 20, interactive = false, onChange }) {
  return (
    <span className="pd-star-rating" style={{ gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = rating >= i ? 'full' : rating >= i - 0.5 ? 'half' : 'empty'
        return (
          <span key={i} className={`pd-star pd-star-${fill} ${interactive ? 'pd-star-interactive' : ''}`}
            style={{ fontSize: size }} onClick={() => interactive && onChange?.(i)}
            role={interactive ? 'button' : undefined} aria-label={interactive ? `${i} star` : undefined}>
            {fill === 'empty' ? 'â˜†' : 'â˜…'}
          </span>
        )
      })}
    </span>
  )
}

function jsonParse(s) { try { return s ? JSON.parse(s) : null } catch { return null } }

/**
 * Specifications come only from the admin spec table, so the description is
 * shown whole: blank lines separate paragraphs and the single line breaks
 * inside a block are kept by CSS (white-space: pre-line).
 */
function descriptionParagraphs(text = '') {
  return String(text || '')
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
}

/**
 * The shop sidebar, shown beside every product so shoppers can narrow the
 * catalogue without going back to the listing. Nothing here filters the page
 * it sits on — each facet is a link into /shop/ with the matching query params
 * (the same ones Shop.jsx reads), so the panel works without its own state.
 */
function ShopFilters({ products }) {
  const [open, setOpen] = useState(false)
  const [priceLo, setPriceLo] = useState(null)
  const [priceHi, setPriceHi] = useState(null)

  const catalogue = useMemo(
    () => (products || []).filter((p) => p.status !== 'draft' && p.status !== 'archived'),
    [products]
  )

  const facets = useMemo(() => {
    const categories = [], brands = []
    const categoryCount = {}, brandCount = {}
    let low = null, high = null
    for (const p of catalogue) {
      if (p.category) {
        if (!categoryCount[p.category]) categories.push(p.category)
        categoryCount[p.category] = (categoryCount[p.category] || 0) + 1
      }
      if (p.brand) {
        if (!brandCount[p.brand]) brands.push(p.brand)
        brandCount[p.brand] = (brandCount[p.brand] || 0) + 1
      }
      const price = Number(p.price) || 0
      low = low === null ? price : Math.min(low, price)
      high = high === null ? price : Math.max(high, price)
    }
    brands.sort((a, b) => a.localeCompare(b))
    const min = low === null ? 0 : Math.floor(low / 500) * 500
    let max = high === null ? 500 : Math.ceil(high / 500) * 500
    if (max <= min) max = min + 500
    return { categories, brands, categoryCount, brandCount, min, max }
  }, [catalogue])

  const lo = priceLo === null ? facets.min : Math.min(Math.max(priceLo, facets.min), facets.max)
  const hi = priceHi === null ? facets.max : Math.max(Math.min(priceHi, facets.max), facets.min)
  const span = facets.max - facets.min || 1
  const shopHref = (params = {}) => {
    const qs = new URLSearchParams(params).toString()
    return qs ? `/shop/?${qs}` : '/shop/'
  }
  const applyPrice = () => {
    const params = {}
    if (lo > facets.min) params.min = String(lo)
    if (hi < facets.max) params.max = String(hi)
    window.location.href = shopHref(params)
  }

  return (
    <aside className={`px-filters-card ${open ? 'is-open' : ''}`} aria-label="Product filters">
      <div className="px-filters-head">
        <h2 className="sp-sidebar-title">Filters</h2>
        <a className="sp-clear" href="/shop/">Clear all</a>
        <button type="button" className="px-filters-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'Hide' : 'Show'}
        </button>
      </div>

      <div className="px-filters-body">
        <div className="sp-filter-group">
          <h3 className="sp-filter-title">Category</h3>
          <ul className="sp-cat-list">
            <li>
              <a className="sp-cat" href="/shop/"><span>All</span><span className="sp-cat-count">{catalogue.length}</span></a>
            </li>
            {facets.categories.map((c) => (
              <li key={c}>
                <a className="sp-cat" href={shopHref({ cat: c })}>
                  <span>{c}</span><span className="sp-cat-count">{facets.categoryCount[c]}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>

        {facets.brands.length > 0 && (
          <div className="sp-filter-group">
            <h3 className="sp-filter-title">Brand</h3>
            <div className="sp-check-list">
              {facets.brands.map((b) => (
                <a key={b} className="sp-check px-facet" href={shopHref({ brand: b })}>
                  <span>{b}</span><span className="sp-check-count">{facets.brandCount[b]}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {facets.max > facets.min && (
          <div className="sp-filter-group">
            <h3 className="sp-filter-title">Price</h3>
            <div
              className="sp-range"
              style={{ '--lo': `${((lo - facets.min) / span) * 100}%`, '--hi': `${((hi - facets.min) / span) * 100}%` }}
            >
              <span className="sp-range-track" aria-hidden="true" />
              <span className="sp-range-fill" aria-hidden="true" />
              <input
                type="range" min={facets.min} max={facets.max} step={100} value={lo}
                onChange={(e) => setPriceLo(Math.min(Number(e.target.value), hi))}
                onPointerUp={applyPrice} onTouchEnd={applyPrice} onKeyUp={applyPrice}
                aria-label="Minimum price"
              />
              <input
                type="range" min={facets.min} max={facets.max} step={100} value={hi}
                onChange={(e) => setPriceHi(Math.max(Number(e.target.value), lo))}
                onPointerUp={applyPrice} onTouchEnd={applyPrice} onKeyUp={applyPrice}
                aria-label="Maximum price"
              />
            </div>
            <div className="sp-range-values">
              <span>PKR {lo.toLocaleString('en-PK')}</span>
              <span>PKR {hi.toLocaleString('en-PK')}</span>
            </div>
          </div>
        )}

        <div className="sp-filter-group">
          <h3 className="sp-filter-title">Availability</h3>
          <div className="sp-check-list">
            <a className="sp-check px-facet" href={shopHref({ stock: 'in' })}><span>In stock only</span></a>
            <a className="sp-check px-facet" href={shopHref({ saved: '1' })}><span>Saved items</span></a>
          </div>
        </div>

      </div>
    </aside>
  )
}

export default function ProductDetail({ id, initialProduct, initialAllProducts, initialReviewData }) {
  const first = jsonParse(initialProduct)
  const [product, setProduct] = useState(first)
  const [allProducts, setAllProducts] = useState(jsonParse(initialAllProducts) || [])
  const [loading, setLoading] = useState(!first)
  const [activeImg, setActiveImg] = useState(0)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [reviewData, setReviewData] = useState(jsonParse(initialReviewData) || { reviews: [], total: 0, avgRating: 0, distribution: [0, 0, 0, 0, 0] })
  const [reviewForm, setReviewForm] = useState({ customer_name: '', rating: 5, title: '', comment: '' })
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [reviewSubmitted, setReviewSubmitted] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [quantity, setQuantity] = useState(1)
  const touchStartX = useRef(0)
  const touchEndX = useRef(0)

  useEffect(() => {
    const done = (p, reviews, all) => {
      setProduct(p); setReviewData(reviews)
      if (all) setAllProducts(all)
      const t = p.seo?.title?.trim(); if (t) document.title = t
    }
    if (first) {
      Promise.all([getProduct(id), getProductReviews(id)]).then(([p, r]) => done(p, r)).catch(() => {})
      return
    }
    setLoading(true)
    Promise.all([getProduct(id), getProductReviews(id), getProducts()])
      .then(([p, r, all]) => done(p, r, all))
      .catch(() => { window.location.href = '/shop/' })
      .finally(() => setLoading(false))
  }, [id])

  const allImages = product ? [product.imageUrl, ...(product.images || [])].filter(Boolean) : []
  const prevImage = () => setActiveImg((i) => (i === 0 ? allImages.length - 1 : i - 1))
  const nextImage = () => setActiveImg((i) => (i === allImages.length - 1 ? 0 : i + 1))
  const onTouchEnd = useCallback(() => {
    const d = touchStartX.current - touchEndX.current
    if (Math.abs(d) > 50) (d > 0 ? nextImage : prevImage)()
  }, [allImages.length])

  async function handleSubmitReview(e) {
    e.preventDefault()
    if (!reviewForm.customer_name.trim()) { setReviewError('Name and rating are required'); return }
    setReviewError(''); setReviewSubmitting(true)
    try { await submitProductReview(id, reviewForm); setReviewSubmitted(true); setReviewData(await getProductReviews(id)) }
    catch { setReviewError('Failed to submit review') } finally { setReviewSubmitting(false) }
  }

  if (loading) return <section className="section"><div className="wrap" style={{ textAlign: 'center', padding: '60px 20px' }}><p>Loading product…</p></div></section>
  if (!product) return null

  // â”€â”€ Derived display data â”€â”€
  const paragraphs = descriptionParagraphs(product.description)
  // The spec table is filled only by the admin form; nothing is scraped from
  // the description. Rows the admin left half-empty are dropped, and an empty
  // table hides the whole section.
  const specs = (product.specifications || []).filter((s) => s?.key?.trim() && s?.value?.trim())
  const title = productTitle(product)
  const brandLabel = displayBrand(product.brand)
  const condition = normalizeCondition(product.condition) || normalizeCondition((product.features || []).find((f) => /^condition:/i.test(String(f || '')))?.replace(/^condition:\s*/i, '') || '')

  const qty = product.stockQuantity ?? 10
  const maxQty = Math.max(1, Math.min(10, qty))
  const totalPrice = product.price * quantity
  const status = product.stockStatus || (product.inStock ? 'in_stock' : 'out_of_stock')
  const low = product.inStock && qty > 0 && qty <= (product.lowStockThreshold ?? 5)
  // Either field can hold the old price: the shop card reads originalPrice too.
  const compareAt = Number(product.compareAtPrice || product.originalPrice || 0)
  const discount = compareAt > product.price ? Math.round((1 - product.price / compareAt) * 100) : 0
  // "2-3 Days" reads as "2–3 days" in the delivery row.
  const delivery = product.shipping?.deliveryTime
    ? String(product.shipping.deliveryTime).replace(/-/g, '–').toLowerCase()
    : ''
  const conditionCfg = CONDITION_CONFIG[condition]
  // The brand gets its own line above the name, so the <h1> shows the product
  // type alone — the full title is still used by the breadcrumb and metadata.
  const titleNoBrand = brandLabel && title.toLowerCase().startsWith(brandLabel.toLowerCase() + ' ')
    ? title.slice(brandLabel.length).trim()
    : title
  const goBuy = () => { window.location.href = `/shop/${id}/checkout/?qty=${quantity}` }
  // Built from `id` (not window.location) so the island also renders on the server.
  const wa = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hi Climb Crux, I have a question about ${product.name} (${SITE_URL}/shop/${id}/)`)}`

  // Complete your setup: different categories first, one per category
  const seen = new Set([product.category])
  const setup = allProducts.filter((p) => p.id !== id && p.inStock && p.category !== product.category)
    .filter((p) => (seen.has(p.category) ? false : seen.add(p.category))).slice(0, 4)
  const related = setup.length ? setup : allProducts.filter((p) => p.id !== id && p.inStock).slice(0, 4)

  return (
    <section className="section pd-section px">
      <div className="wrap px-layout">
        <ShopFilters products={allProducts} />

        <div className="px-main">
        <nav className="px-crumbs" aria-label="Breadcrumb">
          <a href="/shop/">Shop</a><span>›</span>
          <a href={`/shop/?cat=${encodeURIComponent(product.category)}`}>{product.category}</a><span>›</span>
          <strong>{title}</strong>
        </nav>

        <div className={`px-top ${allImages.length > 1 ? 'has-thumbs' : ''}`}>
          {/* â”€â”€ Gallery â”€â”€ */}
          <div className="px-gallery">
            <div className="px-stage" onClick={() => setZoomOpen(true)}
              onTouchStart={(e) => (touchStartX.current = touchEndX.current = e.touches[0].clientX)}
              onTouchMove={(e) => (touchEndX.current = e.touches[0].clientX)} onTouchEnd={onTouchEnd}>
              {allImages.length ? <img src={optimizeImage(allImages[activeImg])} alt={`${product.name} — image ${activeImg + 1}`} /> : <span className="px-noimg">No photo yet</span>}
              {discount > 0 && <span className="px-badge">{discount}% <em>OFF</em></span>}
              {allImages.length > 1 && <>
                <button className="px-arrow px-prev" aria-label="Previous image" onClick={(e) => { e.stopPropagation(); prevImage() }}>‹</button>
                <button className="px-arrow px-next" aria-label="Next image" onClick={(e) => { e.stopPropagation(); nextImage() }}>›</button>
                <span className="px-count">{activeImg + 1} / {allImages.length}</span>
              </>}
              {allImages.length > 0 && <span className="px-zoom">Tap to zoom</span>}
            </div>
            {allImages.length > 1 && (
              <div className="px-thumbs">
                {allImages.map((img, i) => (
                  <button key={i} className={i === activeImg ? 'is-active' : ''} onClick={() => setActiveImg(i)} aria-label={`Show image ${i + 1}`}>
                    <img src={optimizeImage(img, 150)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* â”€â”€ Buy box â”€â”€ */}
          <div className="px-buy">
            {brandLabel && <span className="px-brand">{brandLabel}</span>}
            {/* The brand line above already carries the brand, so this row is
                just the product type. */}
            <div className="px-headline">
              <h1 className="px-title">{titleNoBrand}</h1>
            </div>
            {reviewData.total > 0 && (
              <a className="px-rating" href="#reviews"><StarRating rating={reviewData.avgRating} size={16} /> {reviewData.avgRating} ({reviewData.total})</a>
            )}
            <div className="px-price-row">
              <span className="px-price"><span className="px-price-cur">PKR</span>{product.price.toLocaleString()}</span>
              {discount > 0 && <s className="px-was">PKR {compareAt.toLocaleString()}</s>}
            </div>
            {discount > 0 && <p className="px-save">You save PKR {(compareAt - product.price).toLocaleString()}</p>}

            <ul className="px-facts">
              {conditionCfg && (
                <li className="px-fact px-fact-condition" style={{ '--fact-color': conditionCfg.fg }}>
                  <ConditionIcon icon={conditionCfg.icon} />
                  <b>{conditionCfg.label}</b>
                </li>
              )}
              <li className={`px-fact px-fact-stock is-${status === 'out_of_stock' ? 'out' : low ? 'low' : 'in'}`}>
                <BoxIcon />
                <b>{status === 'out_of_stock' ? 'Sold out' : low ? `Only ${qty} left` : 'In stock'}</b>
              </li>
              {delivery && (
                <li className="px-fact">
                  <TruckIcon />
                  <b>Delivery</b>
                  <span>{delivery}</span>
                </li>
              )}
            </ul>
            {product.variants?.length > 0 && (
              <div className="px-variants">
                {product.variants.map((v, i) => (
                  <span key={i} className={`px-chip ${v.stockQuantity <= 0 ? 'is-out' : ''}`}>{v.name}: {v.value}{v.stockQuantity <= 0 && ' (unavailable)'}</span>
                ))}
              </div>
            )}

            {/* Quantity and everything below it stay together as one block that
                is pushed to the bottom of the column. */}
            <div className="px-buyfoot">
              {product.inStock && (
                <div className="px-qty-row">
                  <div className="px-qty">
                    <button onClick={() => setQuantity(Math.max(1, quantity - 1))} disabled={quantity <= 1} aria-label="Decrease quantity">âˆ’</button>
                    <span>{quantity}</span>
                    <button onClick={() => setQuantity(Math.min(maxQty, quantity + 1))} disabled={quantity >= maxQty} aria-label="Increase quantity">+</button>
                  </div>
                  <span className="px-total">Total: <b>PKR {totalPrice.toLocaleString()}</b></span>
                </div>
              )}

              <div className="px-actions">
                <button className="btn btn-primary px-buy-btn" disabled={!product.inStock} onClick={goBuy}>
                  {product.inStock ? 'Buy now' : 'Sold out'}
                </button>
                <a className="btn btn-outline px-wa-btn" href={wa} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
              </div>

              <p className="px-policies">
                <a href="/return-refund-policy/">Return &amp; Refund Policy</a><span>–</span><a href="/shipping-policy/">Shipping Policy</a>
              </p>
            </div>
          </div>
        </div>

        {/* â”€â”€ Description (prose lines from the admin description) â”€â”€ */}
        {paragraphs.length > 0 && (
          <div className="px-description">
            <h2>Description</h2>
            {paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
          </div>
        )}

        {/* â”€â”€ Specifications â”€â”€ */}
        {specs.length > 0 && (
          <div className="px-specs">
            <h2>Specifications</h2>
            <table><tbody>{specs.map((s, i) => <tr key={i}><th scope="row">{s.key}</th><td>{s.value}</td></tr>)}</tbody></table>
          </div>
        )}

        {/* â”€â”€ Complete your setup â”€â”€ */}
        {related.length > 0 && (
          <div className="px-setup">
            <h2>Complete your setup <small>Gear that goes with this product</small></h2>
            <div className="px-grid">
              {related.map((p) => (
                <a key={p.id} href={`/shop/${p.id}/`} className="px-card">
                  <div className="px-card-img">
                    {p.compareAtPrice > p.price && <span className="px-card-off">-{Math.round((1 - p.price / p.compareAtPrice) * 100)}%</span>}
                    {p.imageUrl && <img src={optimizeImage(p.imageUrl, 300)} alt={p.name} loading="lazy" />}
                  </div>
                  <div className="px-card-body">
                    {p.brand && <span className="px-brand">{p.brand}</span>}
                    <h3>{productTitle(p)}</h3>
                    <p><b>PKR {p.price.toLocaleString()}</b>{p.compareAtPrice > p.price && <s>PKR {p.compareAtPrice.toLocaleString()}</s>}</p>
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}

      {/* â”€â”€ Reviews (unchanged markup/classes) â”€â”€ */}
      <div id="reviews" style={{ marginTop: 64 }}>
        <h2 className="pd-section-title">Customer Reviews</h2>
        {reviewData.total > 0 ? (
          <div className="pd-reviews-layout">
            <div className="pd-reviews-summary">
              <div className="pd-reviews-avg-score">{reviewData.avgRating}</div>
              <StarRating rating={reviewData.avgRating} size={22} />
              <div className="pd-reviews-total">{reviewData.total} review{reviewData.total > 1 ? 's' : ''}</div>
              <div className="pd-reviews-distribution">
                {[5, 4, 3, 2, 1].map((s) => (
                  <div key={s} className="pd-reviews-bar-row">
                    <span className="pd-reviews-bar-label">{s}â˜…</span>
                    <div className="pd-reviews-bar-track"><div className="pd-reviews-bar-fill" style={{ width: `${(reviewData.distribution[s - 1] / reviewData.total) * 100}%` }} /></div>
                    <span className="pd-reviews-bar-count">{reviewData.distribution[s - 1]}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="pd-reviews-list">
              {reviewData.reviews.map((r) => (
                <div key={r.id} className="pd-review-card">
                  <div className="pd-review-header">
                    <div className="pd-review-avatar">{r.customer_name.charAt(0).toUpperCase()}</div>
                    <div><div className="pd-review-name">{r.customer_name}</div><StarRating rating={r.rating} size={14} /></div>
                    {r.verified_purchase && <span className="pd-review-verified">Verified Purchase</span>}
                  </div>
                  {r.title && <div className="pd-review-title">{r.title}</div>}
                  {r.comment && <p className="pd-review-comment">{r.comment}</p>}
                  {r.photos?.length > 0 && <div className="pd-review-photos">{r.photos.map((ph, i) => <img key={i} src={ph} alt="Review photo" className="pd-review-photo" />)}</div>}
                  <div className="pd-review-date">{formatDate(r.createdAt)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : <p className="pd-reviews-empty">No reviews yet. Be the first to review this product!</p>}

        <div className="pd-review-form-section"><h3>Write a Review</h3>
          {reviewSubmitted ? <p className="pd-review-thanks">Thank you! Your review has been submitted.</p> : (
            <form className="pd-review-form" onSubmit={handleSubmitReview}>
              <div className="pd-review-form-row">
                <div className="pd-review-field"><label>Name *</label><input value={reviewForm.customer_name} onChange={(e) => setReviewForm({ ...reviewForm, customer_name: e.target.value })} placeholder="Your name" required /></div>
                <div className="pd-review-field"><label>Rating *</label><StarRating rating={reviewForm.rating} size={28} interactive onChange={(r) => setReviewForm({ ...reviewForm, rating: r })} /></div>
              </div>
              <div className="pd-review-field"><label>Title (optional)</label><input value={reviewForm.title} onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })} placeholder="Summary of your review" /></div>
              <div className="pd-review-field"><label>Review</label><textarea rows={3} value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} placeholder="Share your experience with this product" /></div>
              {reviewError && <div className="form-error-banner">{reviewError}</div>}
              <button type="submit" className="btn btn-primary" disabled={reviewSubmitting}>{reviewSubmitting ? 'Submitting…' : 'Submit Review'}</button>
            </form>
          )}
        </div>
      </div>

      {product.faqs?.length > 0 && (
        <div style={{ marginTop: 48 }}>
          <h2 className="pd-section-title">FAQs</h2>
          <div className="pd-faqs-list">
            {product.faqs.map((f, i) => <details key={i} className="pd-faq-item"><summary className="pd-faq-question">{f.question}</summary><div className="pd-faq-answer">{f.answer}</div></details>)}
          </div>
        </div>
      )}

        </div>{/* /px-main */}
      </div>{/* /px-layout */}

      {/* Mobile sticky bar */}
      {product.inStock && (
        <div className="px-sticky">
          <button className="btn btn-primary" onClick={goBuy}>Buy now</button>
        </div>
      )}

      {zoomOpen && allImages[activeImg] && (
        <div className="pd-zoom-overlay" onClick={() => setZoomOpen(false)}>
          <button className="pd-zoom-close" onClick={() => setZoomOpen(false)} aria-label="Close">×</button>
          <img className="pd-zoom-image" src={optimizeImage(allImages[activeImg])} alt={`${product.name} enlarged`} onClick={(e) => e.stopPropagation()} />
          {allImages.length > 1 && (
            <div className="pd-zoom-nav">
              <button className="pd-zoom-nav-btn" onClick={(e) => { e.stopPropagation(); prevImage() }}>‹</button>
              <span className="pd-zoom-counter">{activeImg + 1} / {allImages.length}</span>
              <button className="pd-zoom-nav-btn" onClick={(e) => { e.stopPropagation(); nextImage() }}>›</button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

