# FIS — owner launch and operations guide

For the owner, written to be followed without a developer. Everything here
happens in the **Staff Portal** (`/staff/`, signed in through Cloudflare
Access) unless it says otherwise. Steps marked **(release)** need your
explicit go-ahead to the developer first; nothing in production changes
until you give it.

Never paste passwords, API keys or tokens into chats, documents or emails.

---

## 1. QR Ph payment details

Staff Portal → **Instant Services Payment Settings**.
1. Upload the QR Ph code image exactly as your bank issued it.
2. Enter the account name as it appears on the bank account.
3. Write the customer payment instructions (e.g. "Pay the exact amount, then upload your receipt").
4. Save. The page keeps a history of every change.

Check: start a test order (section 8) and confirm the QR code and instructions appear on the payment step.

## 2. Email (Resend) — sending domain and a test email

1. In your Resend account (outside the Staff Portal), confirm the domain
   `foreignimmigration.ph` shows **Verified** (DNS records already added at
   your domain host). If it is not verified, Resend lists the records to add.
2. Staff Portal → **Email Log** → **Send test email** to your own address.
3. The log shows *sent* and the email arrives (check spam once).

## 3. Accreditation and representatives

Staff Portal → **Accreditation & Representatives**: business name, BI
accreditation number and validity dates, office address and contact
details, and each representative (name, position, ID details as required on
BI forms). These print on the forms FIS prepares; nothing invented is ever
filled in.

## 4. Administrator permissions

Staff Portal → **Team**: add a person (name, sign-in email, role), change a
role, or deactivate an account. You cannot change your own account there.
The person's email must also be allowed in the Cloudflare Access policy for
the Staff Portal (Cloudflare dashboard → Zero Trust → Access → the Staff
Portal application → policy) before they can sign in. **Administrators** can import the catalogue,
change prices and terms, approve and activate services, publish service
pages, upload photographs, verify payments and change settings. **Staff**
can work on applications, view the catalogue and preview pages.
Give `admin` only to people who make commercial decisions.

## 5. Managing services yourself

Staff Portal → **Instant Services Catalogue** (the dashboard).
- **Find**: search by name or ID; filter by category, type, status, on sale.
- **New service** → guided steps:
  1. *Service identity* — name, description, eligibility, notices, what is included and not included. The permanent service ID is suggested from the name.
  2. *Purchase mechanism* — automated document (an existing tested BI form), staff-prepared document, fixed-price service, enquiry only, or the Airport VIP booking.
  3. *Prices and processing* — Express and Regular (Express shown first; customers always choose, nothing is preselected), exact PHP prices, business days, what the days cover, notes on what Express speeds up, delivery.
  4. *Languages* — translations fill in automatically; you can override any language.
  5. *Review and save* — the service is saved as a **draft**, not on sale.
- After saving, on the service's page: government charges (included, or assessed separately by BI), supporting documents and photo requirements, after-purchase instructions, translation status.
- **Duplicate** copies a service as a new draft — a quick way to start a similar service.
- **↑ ↓** on the dashboard changes the display order.

**Approval and going on sale.** On the service page: *approved* (records you
as approver) → *active* (on sale). *paused* takes it off sale; *active* again
puts it back without a new approval.
Changing an approved service's price, processing days or wording of its
terms clears the approval and takes it off sale until you approve again.
Customers who already ordered keep the price and terms they bought.

What still needs a developer: a new automated BI form, a new payment method,
or a new kind of fulfilment workflow. Everything else above does not.

## 6. Service pages and photographs

**Photo library** (link on the dashboard): drop photographs from your
computer or phone (several at once). They are resized automatically and
location/camera details are removed. **Public photographs only — never
passports, ID cards or customer documents.**

**Service page** (dashboard → *Page*, or *Edit the service page* on a service):
- Left: the page blocks. Add headings, text, photographs, galleries,
  photograph-with-text, information cards, questions and answers, notices,
  dividers and spacing. Drag blocks (or use ↑ ↓) to reorder; set a block to
  half width to place two side by side on large screens.
- Drag photographs from the library onto a block, into a gallery, or onto the
  cover. *Crop* saves a cropped copy; the original stays in the library.
- The **order panel** (price, processing, fees, delivery, notices, order
  button) is always on the page. You can move it, but not remove or edit it
  here — its content comes from the service's approved terms.
- Language buttons switch the text you are editing; empty languages show
  English. *Translate missing languages (AI)* fills gaps and marks them
  "needs review"; record a native speaker's check only when one was done.
- Right: the real customer page, private until published — Desktop, Tablet,
  Mobile, Catalogue card, any language.
- **Save draft** keeps a version in History; **Publish page** makes it public;
  **Unpublish** returns to the standard page; History → *Restore into draft*
  brings back an earlier version.

## 7. Final catalogue import

1. Receive the owner-approved catalogue file (from Claude Duet).
2. The developer runs the **dry run** and sends you the report; zero errors
   are required, and every launch blocker in the report must be resolved.
3. Staff Portal → Catalogue → **Import the catalogue (bulk)** → upload →
   read the preview (new / updated / unchanged, every change listed) →
   **Apply**. All imported services arrive as drafts, not on sale.
4. Approve and activate the launch services one by one (section 5). If
   something is wrong: *Roll back this import* on the import page.

## 8. Production release authorisation (release)

Tell the developer in writing that you authorise, for an agreed window:
merging to `main`, production database migrations 0023–0030, uploading the
private form backgrounds, and deploying the production Worker. The developer
backs up the database first and follows the release checklist; every step
has a tested rollback.

## 9. Live verification and test payment

After the release, with an internal test account:
1. Order one activated launch service and pay the real QR Ph code (you
   decide the amount and how it is refunded).
2. Upload the payment proof as a customer.
3. Staff Portal → the order → verify the payment with the bank statement
   reference; check it on **QR Ph Reconciliation** and **Today**.
4. Confirm the confirmation email arrived and the receipt shows the right
   price, processing time and government-fee wording.
5. Refund the test payment as decided and note it.

## 10. Credential rotation (after launch)

The Cloudflare API tokens used during development must be replaced:
Cloudflare dashboard → My Profile → API Tokens → *Roll* (or delete and
create new ones) for each development token. Keep the new tokens in your
password manager only. Also review who has Cloudflare Access to `/staff/`.

---

### One-page checklist

- [ ] QR Ph image, account name, instructions saved (1)
- [ ] Resend domain verified; test email received (2)
- [ ] Accreditation and representatives entered (3)
- [ ] Administrators decided and roles set (4)
- [ ] Approved catalogue file received; dry run 0 errors; blockers resolved (7)
- [ ] Release authorised in writing with a window (8)
- [ ] Catalogue imported; launch services approved and active (5, 7)
- [ ] Live test purchase verified and refunded (9)
- [ ] Optional: photographs uploaded and service pages published (6)
- [ ] Development tokens rotated (10)
