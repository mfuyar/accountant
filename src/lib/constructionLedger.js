import { paymentBalance } from './paymentBalance'
import { payerLabel } from './accountingTaxonomy'
import { safeCsvText } from './csvSecurity'

const cents = (value) => Math.round(Number(value || 0) * 100)
const csvCell = (value) => `"${safeCsvText(value).replace(/"/g, '""')}"`
export const ledgerPhases = {
  development: 'Development',
  construction: 'Construction',
  soft_cost: 'Soft Cost',
  other: 'Other',
}
const paymentStatus = ({ paid, remaining, overpaid }) => {
  if (overpaid > 0) return 'Overpaid'
  if (remaining === 0) return 'Paid'
  return paid > 0 ? 'Partially paid' : 'Unpaid'
}

export function buildConstructionLedger(costs = [], checks = [], invoices = [], phase = 'construction') {
  return costs.filter((cost) => !cost.parentCostId && (phase === 'all' || cost.phase === phase)).map((cost) => {
    const balance = paymentBalance(cost, costs, checks, invoices)
    const allocated = (cost.lotAllocations || []).reduce((sum, entry) => sum + cents(entry.amount), 0)
    return {
      ...cost,
      balance,
      unassigned: Math.max(0, cents(cost.amount) - allocated) / 100,
      status: paymentStatus(balance),
    }
  }).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.costId).localeCompare(String(b.costId)))
}

export function scopeConstructionLedgerRow(row, lot) {
  if (lot === 'all') return row

  // Allocate paid cents by cumulative shares so the rounded lot amounts add
  // back to the full payment, including any unassigned share.
  const allocations = [...(row.lotAllocations || []), { lot: 'unassigned', amount: row.unassigned }]
  const total = cents(row.amount)
  const paidTotal = cents(row.balance.paid)
  let cumulative = 0
  let amount = 0
  let paid = 0
  for (const allocation of allocations) {
    const next = cumulative + cents(allocation.amount)
    if (allocation.lot === lot) {
      amount += next - cumulative
      if (total !== 0) paid += Math.round(paidTotal * next / total) - Math.round(paidTotal * cumulative / total)
    }
    cumulative = next
  }
  if (amount === 0) return null

  const balance = {
    ...row.balance,
    total: amount / 100,
    paid: paid / 100,
    remaining: Math.max(0, amount - paid) / 100,
    overpaid: Math.max(0, paid - amount) / 100,
  }
  return {
    ...row,
    amount: balance.total,
    lotAllocations: lot === 'unassigned' ? [] : [{ lot, amount: balance.total }],
    unassigned: lot === 'unassigned' ? balance.total : 0,
    balance,
    status: paymentStatus(balance),
  }
}

export function constructionLedgerCsv(rows, owners = []) {
  const headings = ['Date', 'Cost', 'Phase', 'Category', 'Vendor', 'Paid by', 'Reference', 'Lots', 'Status', 'Cost amount', 'Paid', 'Outstanding', 'Overpaid', 'Running cost total']
  let running = 0
  return [headings, ...rows.map((row) => {
    running += cents(row.amount)
    return [row.date, row.name, ledgerPhases[row.phase] || row.phase, row.category || row.subcategory, row.vendorName, payerLabel(row, owners), row.referenceNumber,
      [...(row.lotAllocations || []).map((entry) => `${entry.lot}: ${Number(entry.amount).toFixed(2)}`), ...(row.unassigned ? [`Unassigned: ${row.unassigned.toFixed(2)}`] : [])].join('; '),
      row.status, Number(row.amount || 0).toFixed(2), row.balance.paid.toFixed(2), row.balance.remaining.toFixed(2), row.balance.overpaid.toFixed(2), (running / 100).toFixed(2)]
  })].map((row) => row.map(csvCell).join(',')).join('\r\n')
}
