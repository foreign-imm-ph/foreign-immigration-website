// Instant Services: the unauthenticated surface -- browsing the catalogue
// and starting a guest request. No session is required for either; the
// catalogue is deliberately public (price transparency, browsable before
// committing to anything), and "begin" is what ISSUES the first
// credential (a verification link), so it can't itself require one.
import { json, isValidEmail } from "../lib/http.js";
import { HttpError } from "../lib/storage.js";
import { newId, newToken, sha256Hex } from "../lib/crypto.js";
import { getClientByEmail, createClient } from "../lib/db.js";
import { checkHoneypot, checkPublicRateLimits } from "../lib/abuse.js";
import { listActiveCatalogue, getServiceById, findOrCreateDraftOrder, shapeServiceForCustomer, getServiceI18n, usesProcessingTiers } from "../lib/checkout.js";
import { sendInstantServicesVerification } from "../lib/email.js";
import { ensureServiceTranslations } from "../lib/checkoutTranslation.js";
import { PREVIEWABLE_FORM_IDS, backgroundTemplateKey, buildWatermarkedCustomerFormPreview, getFormConfig } from "../lib/biFormEngine.js";
import { isInteractiveEnabled } from "../lib/biFormInteractive.js";
import { getCanvasDims } from "../../../bi-forms-library/engine/lib/canvas-geometry.js";

const CANONICAL_LANGUAGES = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const VERIFICATION_TTL_MINUTES = 15;

function resolveLang(url) {
  const lang = url.searchParams.get("lang");
  return CANONICAL_LANGUAGES.includes(lang) ? lang : "en";
}

// Whether the "Preview Official BI Form" button (handlePreviewOfficialForm
// below) has anything to show for this service -- computed from the
// already-shaped service's own offeringType/biFormId fields, not a second
// DB read, so listing the whole catalogue never costs anything extra.
//
// Directive section 8.2: gated on PREVIEWABLE_FORM_IDS (reproduction-
// rights/document-type eligibility), never on KNOWN_BI_FORM_IDS (engine-
// mapping completeness) -- a form with no fillable-document mapping yet
// can still have a safe, authorized, applicant-only blank preview. Whether
// the underlying R2 object actually exists is checked only when the
// preview is actually requested (handlePreviewOfficialForm), not here --
// the same "don't re-check per catalogue listing" posture this function
// already had.
export function withFormPreviewFlag(shaped) {
  return { ...shaped, hasOfficialFormPreview: hasCustomerFormPreview(shaped.offeringType, shaped.biFormId) };
}

export async function handleListCatalogue(request, env, url) {
  const lang = resolveLang(url);
  const { publishedCovers } = await import("./servicePagesPublic.js");
  const pages = await publishedCovers(env, new URL(request.url).origin);
  const services = (await listActiveCatalogue(env.DB, lang)).map(withFormPreviewFlag).map((s) => {
    const p = pages.get(s.id);
    if (!p) return s;
    return { ...s, page: { published: true, cover: p.cover ? { src: p.cover.src, srcset: p.cover.srcset, width: p.cover.width, height: p.cover.height, alt: p.cover.altByLang[lang] || p.cover.alt } : null } };
  });
  return json({ services, lang });
}

// Public detail read for a single (active) service -- used by the
// service-detail page's CTA block and the "apply" flow's first screen.
// Deliberately 404s (not just omits) an inactive service: discoverability
// of an unapproved service's existence is refused, not merely its price.
export async function handleGetCatalogueService(request, env, url, serviceId) {
  const lang = resolveLang(url);
  const service = await getServiceById(env.DB, serviceId);
  if (!service || !service.active) throw new HttpError(404, "Not found");

  // Bounded, first-request fallback: a save-time translation (the primary
  // path -- see staffCheckout.js) should already have this ready, but if
  // this specific language is genuinely missing for this one service
  // (e.g. generated before this language existed, or a prior attempt
  // failed), generate it now rather than silently showing English forever.
  // Scoped to a single service's five languages, never the whole
  // catalogue, so this can never balloon into an unbounded Workers AI
  // bill or block a customer browsing the LIST (listActiveCatalogue,
  // above, never does this).
  if (lang !== "en") {
    const existing = await getServiceI18n(env.DB, service.id, lang);
    if (!existing || existing.lang !== lang) {
      try {
        await ensureServiceTranslations(env, service.id);
      } catch (err) {
        console.error("First-request catalogue translation failed:", err.message);
      }
    }
  }

  return json({ service: withFormPreviewFlag(await shapeServiceForCustomer(env.DB, service, lang)) });
}

// "Preview Official BI Form" (directive section 5): the ORIGINAL official
// PDF, watermarked "PREVIEW ONLY", for a prospective customer to view
// BEFORE starting the questionnaire -- never the customer's own answers
// (that's a different, authenticated route entirely). Deliberately
// public, same reasoning as the rest of this file: a blank government
// form is not private information, and requiring sign-in just to preview
// it would defeat the point of showing it before the customer commits to
// anything. 404s (not a confusing blank page) for a service with no
// previewable BI form (PREVIEWABLE_FORM_IDS -- directive section 8.2:
// eligibility is about reproduction rights/document type, NEVER about
// whether the form has been engine-mapped) -- "show an appropriate
// service explanation instead of a misleading PDF preview button" is the
// customer-facing frontend's job once it sees this 404, not this route's.
// The public blank-form preview shows exactly what customers are allowed
// to see everywhere else: the form's APPROVED customer regions, from the
// same asset-level restricted background the interactive form, the live
// preview and the customer copy use (government-only portions painted out
// -- engine/scripts/generate-blank-backgrounds.js). The full original is
// never sent to the public. A form without approved customer regions (no
// engine config) has no public preview.
function hasCustomerFormPreview(offeringType, biFormId) {
  return usesProcessingTiers(offeringType) && !!biFormId && PREVIEWABLE_FORM_IDS.includes(biFormId) && isInteractiveEnabled(biFormId);
}

export async function handlePreviewOfficialForm(request, env, serviceId) {
  const service = await getServiceById(env.DB, serviceId);
  if (!service || !service.active) throw new HttpError(404, "Not found");
  if (!hasCustomerFormPreview(service.offering_type, service.bi_form_id)) {
    throw new HttpError(404, "No official form preview is available for this service.");
  }

  const backgroundObject = await env.BI_FORMS_LIBRARY.get(backgroundTemplateKey(service.bi_form_id));
  if (!backgroundObject) {
    throw new HttpError(501, "The official form preview is not currently available. Please contact FIS directly.");
  }
  const { coordinateMap } = getFormConfig(service.bi_form_id);
  const watermarked = await buildWatermarkedCustomerFormPreview(new Uint8Array(await backgroundObject.arrayBuffer()), getCanvasDims(coordinateMap));

  return new Response(watermarked, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${service.bi_form_id}-preview.pdf"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}

// Begins (or resumes) a guest Instant Services request. Deliberately
// distinct from handleRequestMagicLink (routes/auth.js): that endpoint
// never creates an account for an unknown email, by design, to prevent
// portal-access enumeration. THIS endpoint is the one place a brand-new
// client record is allowed to be created outside staff action --
// appropriate here because the customer is explicitly, intentionally
// registering by starting a purchase, not probing for an existing
// account. An existing client (by email) is reused, never duplicated.
export async function handleBeginCheckout(request, env) {
  const body = await request.json().catch(() => ({}));
  checkHoneypot(body);
  const email = String(body.email || "").trim().toLowerCase();
  await checkPublicRateLimits(env.DB, request, "checkout_begin", email, env.RATE_LIMIT_SCALE);

  const fullName = String(body.fullName || "").trim();
  const serviceId = String(body.serviceId || "").trim();
  if (!isValidEmail(email)) throw new HttpError(400, "A valid email address is required");
  if (!fullName) throw new HttpError(400, "Full name is required");
  if (!serviceId) throw new HttpError(400, "Missing service selection");

  const service = await getServiceById(env.DB, serviceId);
  if (!service || !service.active) throw new HttpError(404, "This service is not currently available");

  // The catalogue page's own ?lang= (resolveLang's convention above) is
  // the only language signal available for a brand-new guest -- there is
  // no saved preference yet. Only used to SEED a new client's
  // preference; an EXISTING client's own already-saved preference is
  // never overwritten by whatever language they happen to be browsing
  // in today (same "never overwrite a durable preference" principle
  // routes/staff.js's enquiry-conversion flow already follows).
  const pageLang = CANONICAL_LANGUAGES.includes(body.lang) ? body.lang : null;

  let client = await getClientByEmail(env.DB, email);
  if (!client) {
    client = await createClient(env.DB, { fullName, email, preferredCommunicationLanguage: pageLang });
  }

  const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId });

  // Reuses the exact same auth_tokens table and single-use/expiry rules
  // handleRequestMagicLink already relies on -- verification is completed
  // through the EXISTING, unmodified POST /api/auth/verify endpoint; this
  // route only ever issues the token and sends the email.
  const rawToken = newToken();
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MINUTES * 60 * 1000).toISOString();
  await env.DB.prepare("INSERT INTO auth_tokens (id, client_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
    .bind(newId(), client.id, tokenHash, expiresAt)
    .run();

  // Carries the language the email is sent in, so the customer continues
  // the application in that language after clicking (the apply page reads
  // its language only from ?lang=).
  const linkLang = client.preferred_communication_language || pageLang;
  const verifyUrl = `${env.PUBLIC_SITE_URL}/instant-services/verify/?token=${rawToken}&order=${order.id}${CANONICAL_LANGUAGES.includes(linkLang) ? `&lang=${encodeURIComponent(linkLang)}` : ""}`;
  // A failed send never blocks the order/client record (the customer can
  // retry, and staff can resend from the order page), but the response
  // must say so: the page must never claim an email was sent when the
  // provider rejected it or was never reached. `emailSent` means the
  // provider ACCEPTED the message, not that it was delivered.
  let emailSent = true;
  try {
    await sendInstantServicesVerification(env, { to: email, url: verifyUrl, lang: linkLang });
  } catch (err) {
    emailSent = false;
    console.error("Instant Services verification email failed:", err.message);
  }

  return json({
    message: emailSent
      ? "Check your email to verify your request and continue."
      : "We couldn't send the confirmation email right now. Please try again in a few minutes.",
    orderId: order.id,
    emailSent,
    linkValidMinutes: VERIFICATION_TTL_MINUTES,
  });
}
