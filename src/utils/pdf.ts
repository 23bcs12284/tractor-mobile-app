import RNPrint from 'react-native-print';
import { BusinessSettings, FarmerStatement, PaymentRecord } from '../types/api';
import { formatINR } from './money';
import { formatDisplayDate, getPaymentMethodLabel } from './date';

function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function shareFarmerStatementPdf(statement: FarmerStatement): Promise<void> {
  const workRows = statement.workEntries
    .map(
      (w, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(formatDisplayDate(w.workDate))}</td>
        <td>${escapeHtml(w.workTypeName)}<br/><small style="color:#6b7280">${escapeHtml(w.workCode)} • ${escapeHtml(w.landCondition)}</small></td>
        <td>${escapeHtml(w.durationFormatted)}</td>
        <td style="text-align:right">${escapeHtml(formatINR(w.amountCharged))}</td>
        <td style="text-align:right;color:#15803d">${escapeHtml(formatINR(w.amountPaid))}</td>
        <td style="text-align:right;color:#b45309;font-weight:600">${escapeHtml(formatINR(w.pendingAmount))}</td>
      </tr>`
    )
    .join('');

  const paymentRows = statement.payments
    .map(
      (p) => `
      <tr>
        <td>${escapeHtml(formatDisplayDate(p.paymentDate))}</td>
        <td>${escapeHtml(p.receiptNumber)}</td>
        <td>${escapeHtml(getPaymentMethodLabel(p.paymentMethod))}${p.reference ? ` (${escapeHtml(p.reference)})` : ''}</td>
        <td style="text-align:right;color:#15803d;font-weight:600">${escapeHtml(formatINR(p.amountReceived))}</td>
      </tr>`
    )
    .join('');

  const periodLabel =
    statement.period.startDate || statement.period.endDate
      ? `${statement.period.startDate ? formatDisplayDate(statement.period.startDate) : 'Beginning'} to ${
          statement.period.endDate ? formatDisplayDate(statement.period.endDate) : 'Today'
        }`
      : 'Complete Account History';

  const html = `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { font-family: Helvetica, Arial, sans-serif; color: #1c1917; padding: 24px; font-size: 12px; }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #166534; padding-bottom: 12px; margin-bottom: 16px; }
        .brand { font-size: 20px; font-weight: 700; color: #14532d; }
        .meta { text-align: right; color: #44403c; line-height: 1.5; }
        .grid { display: flex; justify-content: space-between; margin-bottom: 16px; }
        .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; width: 47%; }
        .summary { display: flex; justify-content: space-between; gap: 10px; margin: 16px 0; }
        .kpi { flex: 1; padding: 10px; border-radius: 8px; border: 1px solid #e5e7eb; text-align: center; }
        .kpi .label { font-size: 10px; color: #57534e; text-transform: uppercase; letter-spacing: 0.4px; }
        .kpi .val { font-size: 16px; font-weight: 700; margin-top: 4px; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 18px; }
        th { background: #14532d; color: #ffffff; padding: 8px 6px; font-size: 11px; text-align: left; }
        td { border-bottom: 1px solid #e7e5e4; padding: 7px 6px; font-size: 11px; vertical-align: top; }
        h3 { color: #14532d; font-size: 13px; margin: 14px 0 6px; }
        .footer { margin-top: 24px; border-top: 1px solid #d6d3d1; padding-top: 10px; font-size: 11px; color: #57534e; text-align: center; }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <div class="brand">${escapeHtml(statement.business.businessName)}</div>
          <div>${escapeHtml(statement.business.ownerName)}${statement.business.phone ? ` • ${escapeHtml(statement.business.phone)}` : ''}</div>
          <div>${escapeHtml([statement.business.village, statement.business.district, statement.business.state].filter(Boolean).join(', '))}</div>
        </div>
        <div class="meta">
          <strong>FARMER ACCOUNT STATEMENT</strong><br/>
          No: ${escapeHtml(statement.statementNumber)}<br/>
          Date: ${escapeHtml(formatDisplayDate(statement.generatedAt))}<br/>
          Period: ${escapeHtml(periodLabel)}
        </div>
      </div>

      <div class="grid">
        <div class="box">
          <div style="font-size:10px;color:#57534e;font-weight:600">FARMER DETAILS</div>
          <div style="font-size:14px;font-weight:700;margin-top:4px">${escapeHtml(statement.farmer.name)}</div>
          <div>ID: ${escapeHtml(statement.farmer.farmerCode)}</div>
          ${statement.farmer.phone ? `<div>Mobile: ${escapeHtml(statement.farmer.phone)}</div>` : ''}
          ${statement.farmer.village ? `<div>Village: ${escapeHtml(statement.farmer.village)}</div>` : ''}
          ${statement.farmer.address ? `<div>${escapeHtml(statement.farmer.address)}</div>` : ''}
        </div>
        <div class="box">
          <div style="font-size:10px;color:#57534e;font-weight:600">PAYMENT DETAILS</div>
          ${statement.business.upiId ? `<div style="margin-top:4px"><strong>UPI ID:</strong> ${escapeHtml(statement.business.upiId)}</div>` : '<div style="margin-top:4px">Cash / UPI / Bank Transfer accepted</div>'}
          ${statement.business.phone ? `<div>Contact: ${escapeHtml(statement.business.phone)}</div>` : ''}
        </div>
      </div>

      <div class="summary">
        <div class="kpi">
          <div class="label">Total Billed</div>
          <div class="val">${escapeHtml(formatINR(statement.summary.totalBilled))}</div>
        </div>
        <div class="kpi">
          <div class="label">Total Paid</div>
          <div class="val" style="color:#15803d">${escapeHtml(formatINR(statement.summary.totalPaid))}</div>
        </div>
        <div class="kpi" style="background:#fffbeb;border-color:#fcd34d">
          <div class="label">Remaining Balance</div>
          <div class="val" style="color:#b45309">${escapeHtml(formatINR(statement.summary.pendingBalance))}</div>
        </div>
      </div>

      <h3>Work History (${statement.workEntries.length} entries)</h3>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Date</th>
            <th>Work Type</th>
            <th>Duration</th>
            <th style="text-align:right">Charged</th>
            <th style="text-align:right">Paid</th>
            <th style="text-align:right">Pending</th>
          </tr>
        </thead>
        <tbody>
          ${workRows || '<tr><td colspan="7" style="text-align:center;color:#78716c">No work entries in selected period.</td></tr>'}
        </tbody>
      </table>

      <h3>Payments Received (${statement.payments.length})</h3>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Receipt No.</th>
            <th>Method</th>
            <th style="text-align:right">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${paymentRows || '<tr><td colspan="4" style="text-align:center;color:#78716c">No payments in selected period.</td></tr>'}
        </tbody>
      </table>

      <div class="footer">
        ${escapeHtml(statement.business.footerNote || 'Dhanyawad! Thank you for your business.')}
      </div>
    </body>
  </html>
  `;

  await RNPrint.print({ html });
}

export async function sharePaymentReceiptPdf(
  payment: PaymentRecord,
  business?: BusinessSettings | null,
  remainingBalance?: string | null
): Promise<void> {
  const allocRows = payment.allocations
    .map(
      (a) => `
      <tr>
        <td>${escapeHtml(a.workEntry.workCode)}</td>
        <td>${escapeHtml(formatDisplayDate(a.workEntry.workDate))}</td>
        <td>${escapeHtml(a.workEntry.workTypeName)}</td>
        <td style="text-align:right">${escapeHtml(formatINR(a.workEntry.amountCharged))}</td>
        <td style="text-align:right;font-weight:600;color:${a.isReversed ? '#dc2626' : '#15803d'}">
          ${escapeHtml(formatINR(a.allocatedAmount))}${a.isReversed ? ' (Reversed)' : ''}
        </td>
      </tr>`
    )
    .join('');

  const html = `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { font-family: Helvetica, Arial, sans-serif; color: #1c1917; padding: 28px; font-size: 12px; }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #166534; padding-bottom: 12px; }
        .brand { font-size: 20px; font-weight: 700; color: #14532d; }
        .amount-banner { margin: 20px 0; background: ${payment.status === 'REVERSED' ? '#fef2f2' : '#f0fdf4'}; border: 1px solid ${payment.status === 'REVERSED' ? '#fca5a5' : '#86efac'}; border-radius: 10px; padding: 16px; text-align: center; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th { background: #14532d; color: #fff; padding: 8px 6px; font-size: 11px; text-align: left; }
        td { border-bottom: 1px solid #e7e5e4; padding: 8px 6px; font-size: 11px; }
        .footer { margin-top: 28px; text-align: center; font-size: 11px; color: #57534e; }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <div class="brand">${escapeHtml(business?.businessName || 'Tractor & Agricultural Services')}</div>
          <div>${escapeHtml(business?.ownerName || '')}${business?.phone ? ` • ${escapeHtml(business.phone)}` : ''}</div>
        </div>
        <div style="text-align:right">
          <strong>PAYMENT RECEIPT${payment.status === 'REVERSED' ? ' (REVERSED)' : ''}</strong><br/>
          Receipt No: ${escapeHtml(payment.receiptNumber)}<br/>
          Date: ${escapeHtml(formatDisplayDate(payment.paymentDate))}
        </div>
      </div>

      <p style="margin-top:16px">
        <strong>Received from:</strong> ${escapeHtml(payment.farmer.name)} (${escapeHtml(payment.farmer.farmerCode)})<br/>
        ${payment.farmer.village ? `<strong>Village:</strong> ${escapeHtml(payment.farmer.village)}<br/>` : ''}
        <strong>Payment Method:</strong> ${escapeHtml(getPaymentMethodLabel(payment.paymentMethod))}${payment.reference ? ` • Ref: ${escapeHtml(payment.reference)}` : ''}
      </p>

      <div class="amount-banner">
        <div style="font-size:11px;text-transform:uppercase;color:#57534e">Amount ${payment.status === 'REVERSED' ? 'Reversed' : 'Received'}</div>
        <div style="font-size:28px;font-weight:700;color:${payment.status === 'REVERSED' ? '#dc2626' : '#14532d'};margin-top:4px">${escapeHtml(formatINR(payment.amountReceived))}</div>
        ${remainingBalance !== undefined && remainingBalance !== null ? `<div style="margin-top:6px;font-size:12px;color:#b45309">Remaining Outstanding Balance: <strong>${escapeHtml(formatINR(remainingBalance))}</strong></div>` : ''}
      </div>

      <h3>Allocated Work Entries</h3>
      <table>
        <thead>
          <tr>
            <th>Work ID</th>
            <th>Date</th>
            <th>Work Type</th>
            <th style="text-align:right">Charged</th>
            <th style="text-align:right">Allocated</th>
          </tr>
        </thead>
        <tbody>
          ${allocRows || '<tr><td colspan="5" style="text-align:center;color:#78716c">Unallocated payment.</td></tr>'}
        </tbody>
      </table>

      ${payment.notes ? `<p style="margin-top:14px"><strong>Notes:</strong> ${escapeHtml(payment.notes)}</p>` : ''}
      ${payment.reversalReason ? `<p style="color:#dc2626"><strong>Reversal Reason:</strong> ${escapeHtml(payment.reversalReason)}</p>` : ''}

      <div class="footer">${escapeHtml(business?.invoiceFooterNote || 'Dhanyawad! Thank you for your business.')}</div>
    </body>
  </html>
  `;

  await RNPrint.print({ html });
}
