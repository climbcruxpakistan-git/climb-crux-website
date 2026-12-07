/**
 * Order payment-received email — the FIRST customer email in the equipment
 * order flow. Sent only after the customer uploads their payment screenshot
 * (never on order placement). Confirms the payment is under verification.
 *
 * Design mirrors the booking-request email (dark reference card, large
 * greeting, plain contact line) so the shop and session flows read as one family.
 */
import { renderEmailLayout, requestCard, escapeHtml, summaryTable, whatsappLink } from './emailLayout.js'

const STATUS = 'Under Verification'

/** Display the WhatsApp number (see shared/contact.js) as "+92 XXX XXXXXXX" for the contact line. */
function displayNumber(number) {
  const digits = String(number || '').replace(/[^0-9]/g, '')
  if (digits.length >= 12) return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`
  return String(number || '')
}

/**
 * @param {{ order: object, whatsapp: string }} props
 * @returns {{ subject: string, html: string }}
 */
export function orderPaymentReceivedEmail({ order, whatsapp = '' }) {
  const reference = order.order_number || '—'

  const rows = [
    ['Customer', order.customer_name || '—'],
    ['Product', order.product_name || '—'],
    ['Quantity', String(order.quantity || 1)],
    ['Total', `PKR ${(order.total_amount || 0).toLocaleString()}`],
    ['Payment Method', order.payment_method === 'bank_transfer' ? 'Bank Transfer' : order.payment_method === 'easypaisa' ? 'EasyPaisa' : '—'],
    ['Status', STATUS],
  ]

  const firstName = (order.customer_name || 'there').split(' ')[0]

  const html = renderEmailLayout({
    headerTitle: 'Payment Received',
    headerSubtitle: 'Your payment is being reviewed by our team',
    bodyHtml: `
      <p style="margin:0 0 12px;font-size:24px;font-weight:700;color:#1c1c1c">Hi ${escapeHtml(firstName)},</p>
      <p style="margin:0 0 6px;font-size:16px;color:#5f5f64;line-height:1.7">
        Thank you for your equipment order! We have
        <strong style="color:#1c1c1c">received your payment</strong> and it is now
        <strong style="color:#e85d0f">under verification</strong> by the Climb Crux team.
        You'll receive an email as soon as it is verified.
      </p>
      ${requestCard({ label: 'Order ID', number: reference })}
      <div style="margin:18px 0 4px;font-size:12px;font-weight:700;color:#1c1c1c;text-transform:uppercase;letter-spacing:0.06em">Order summary</div>
      ${summaryTable(rows)}
      <p style="margin:18px 0 0;font-size:14px;color:#444;line-height:1.7">
        A <strong>PDF copy of your order</strong> has been attached to this
        email for your records.
      </p>
      <p style="margin:14px 0 0;font-size:14px;color:#444;line-height:1.7">
        If you have any queries about your order, contact
        <strong>Team Climb Crux</strong> at
        <a href="${whatsappLink(whatsapp)}" style="color:#f36f21;font-weight:700;text-decoration:none">${displayNumber(whatsapp)}</a>.
      </p>
    `,
  })

  return {
    subject: 'Payment Received — Under Verification',
    html,
  }
}
