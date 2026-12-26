// QR Ph manual verification: what staff record when they confirm a payment
// against the bank / e-wallet statement (migration 0025). Shared by the
// Instant Services order verification and the application payment
// "mark paid" action, and read by the reconciliation report.

import { HttpError } from "./storage.js";
import { escapeHtml } from "./staffHtml.js";

const manilaToday = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

// Form fields (inside the existing verify / mark-paid forms).
export function paymentReceiptFieldsHtml(expectedPhp) {
  const amount = Number(expectedPhp || 0).toFixed(2);
  return `<div class="payment-receipt" data-payment-receipt>
    <label>Transaction reference (as on the statement) <input type="text" name="paymentReference" required maxlength="80" autocomplete="off"></label>
    <label>Amount received (PHP) <input type="number" name="receivedAmount" required min="0.01" step="0.01" value="${amount}"></label>
    <label>Date received <input type="date" name="receivedOn" required value="${manilaToday()}"></label>
    <label>Received via (bank / e-wallet, optional) <input type="text" name="receivedVia" maxlength="60"></label>
    <label>Note (required if the amount differs) <input type="text" name="verificationNote" maxlength="300"></label>
  </div>`;
}

/**
 * Validates the verification record. The reference must be new (the same
 * statement line cannot pay two requests); a different amount needs a
 * note -- it is recorded, never silently accepted as the full amount.
 */
export async function readPaymentReceipt(form, { db, paymentId, expectedPhp }) {
  const reference = String(form.get("paymentReference") || "").trim().replace(/\s+/g, " ");
  if (!reference) throw new HttpError(400, "Enter the transaction reference from the bank / e-wallet statement before verifying.");
  if (reference.length > 80) throw new HttpError(400, "The transaction reference is too long.");
  const amount = Math.round(Number(form.get("receivedAmount")) * 100) / 100;
  if (!(amount > 0)) throw new HttpError(400, "Enter the amount received.");
  const receivedOn = String(form.get("receivedOn") || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) || receivedOn > manilaToday()) throw new HttpError(400, "Enter the date the payment was received (not in the future).");
  const via = String(form.get("receivedVia") || "").trim().slice(0, 60) || null;
  const note = String(form.get("verificationNote") || "").trim().slice(0, 300) || null;
  const expected = Math.round(Number(expectedPhp || 0) * 100) / 100;
  if (Math.abs(amount - expected) >= 0.005 && !note) {
    throw new HttpError(400, `The amount received (₱${amount.toFixed(2)}) differs from the amount due (₱${expected.toFixed(2)}). Add a note explaining the difference.`);
  }
  const dup = await db.prepare("SELECT id FROM payment_requests WHERE payment_reference = ? COLLATE NOCASE AND id != ? AND status = 'paid' LIMIT 1").bind(reference, paymentId).first();
  if (dup) throw new HttpError(409, `Transaction reference "${reference}" is already recorded on another verified payment (${dup.id.slice(0, 8)}). Check the statement before verifying.`);
  return { reference, amount, receivedOn, via, note, shortfall: amount + 0.005 < expected };
}

export const RECEIPT_UPDATE_SQL = "received_amount_php = ?, payment_reference = ?, received_on = ?, received_via = ?, verification_note = ?";
export const receiptBinds = (r) => [r.amount, r.reference, r.receivedOn, r.via, r.note];

export function receiptSummaryHtml(p) {
  if (!p.payment_reference) return "";
  return `<div class="muted" data-payment-recorded>Ref ${escapeHtml(p.payment_reference)} · ₱${Number(p.received_amount_php || 0).toFixed(2)} received ${escapeHtml(p.received_on || "")}${p.received_via ? ` via ${escapeHtml(p.received_via)}` : ""}${p.verification_note ? ` — ${escapeHtml(p.verification_note)}` : ""}${p.reconciled_at ? ` · reconciled ${escapeHtml(p.reconciled_at)} by ${escapeHtml(p.reconciled_by_staff_email || "")}` : " · not yet reconciled"}</div>`;
}
