import { importHome, uploadImport, viewImport, applyImportRoute, rollbackImportRoute, exportCatalogueRoute } from "./staffCatalogueImport.js";
import { catalogueDashboard, duplicateServiceHandler, moveServiceHandler } from "./staffCatalogueManage.js";
import { mediaRoute, servicePageRoute } from "./staffServicePages.js";
import { teamPage, teamPost } from "./staffTeam.js";
import { requestPhotoRoute, photoRoute } from "./staffPhotos.js";
import { dashboard, emailLog, testEmail, resendEmail, paymentsReconciliation, paymentsCsv, reconcilePayments } from "./staffOperations.js";
import { paymentReceiptFieldsHtml, readPaymentReceipt, RECEIPT_UPDATE_SQL, receiptBinds, receiptSummaryHtml } from "../lib/paymentReceipt.js";
import { newId, newToken, sha256Hex } from "../lib/crypto.js";
import { getClientByEmail, createClient, insertUniqueReference, logAudit } from "../lib/db.js";
import { requireStaff } from "../lib/staffAuth.js";
import { isSameSiteOrigin } from "../lib/session.js";
import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { viewAccreditationSettings, postAccreditationSettings, postRepresentative } from "./staffSettings.js";
import { streamObject, HttpError, documentKey, sniffContentType, sanitiseFilename } from "../lib/storage.js";
import {
  sendMagicLink,
  sendDocumentRequestNotification,
  sendPaymentRequestNotification,
  sendApplicationStatusUpdate,
  sendClientMessageNotification,
  sendPaymentConfirmation,
  sendEnquiryReplyEmail,
} from "../lib/email.js";
import {
  getConversationByEnquiryId,
  getConversationByApplicationId,
  getOrCreateConversationForApplication,
  getMergedTimeline,
  getMessageById,
  insertCommunicationMessage,
  updateMessageTranslation,
  updateMessageDeliveryStatus,
  linkConversationToClient,
} from "../lib/conversations.js";
import { translateFromEnglish, translateToEnglish, CANONICAL_LANGUAGES } from "../lib/translation.js";
import { normalizePhoneNumber, isSupportedMobileCountry, SUPPORTED_MOBILE_COUNTRIES } from "../lib/phone.js";
import { getConsentStatusMap, setClientConsent, isValidConsentChannel, isValidConsentStatus, CONSENT_CHANNELS } from "../lib/consents.js";
import { STATUS_OPTIONS, getLocalizedStatusLabel } from "../lib/clientLocaleStrings.js";
import { LANGUAGE_MODE, resolvePublicationMode, resolveClientCommunicationLanguage, blockedPublicationMessage } from "../lib/languageResolution.js";
import {
  listBiForms,
  renderBiFormsCard,
  assignBiForm,
  viewBiForm,
  startReview,
  saveStaffFields,
  saveCustomerFields,
  requestRevision,
  approveBiForm,
  publishBiForm,
  cancelBiForm,
  downloadBiFormDocument,
  viewInteractiveBiForm,
  biFormReadiness,
  assignBiFormRepresentative,
  updateFilingTask,
  createPetitionerLinkRoute,
  revokePetitionerLinkRoute,
  recordSignatureDecision,
  interactiveStaffBackground,
  interactiveFormScript,
  charFitScript,
} from "./staffBiForms.js";
import {
  listOrders as listCheckoutOrders,
  viewOrder as viewCheckoutOrder,
  resendOrderVerification,
  verifyOrderPayment,
  rejectOrderPayment,
  viewOrderPaymentProof,
  setDeliveryStatus,
  createDeliveryQuotation,
  viewPaymentSettings,
  updatePaymentSettings,
  viewPaymentSettingsQrImage,
  listCatalogue,
  newServiceForm,
  createServiceHandler,
  viewService,
  updateServiceHandler,
  toggleServiceActive,
  setOfferingStatusHandler,
  reconcileKeepHandler,
  regeneratePreviewHandler,
  regenerateApplyHandler,
  addRequirementHandler,
  toggleRequirementHandler,
  saveInstructionsHandler,
  saveGovernmentChargesHandler,
  saveTranslationVerificationHandler,
} from "./staffCheckout.js";
import {
  listBookings as listAirportVipBookings,
  viewBooking as viewAirportVipBooking,
  setBookingStatusHandler,
  decideRescheduleRequestHandler,
  createRefundHandler,
  updateRefundStatusHandler,
} from "./staffAirportVip.js";

// Channels FIS can actually use today for a client's durable Preferred
// Contact Channel (Phase 3.1 correction, Section 20-24). Same allowlist as
// the client-facing profile route (worker/src/routes/profile.js) — kept
// duplicated rather than shared to avoid a cross-route import for a
// two-line constant. This governs staff's active Preferred Contact
// Channel editor only; sms/whatsapp/telegram/wechat remain valid
// elsewhere (CONSENT_CHANNELS below, external identity records, and any
// value already stored on an existing client from before this correction).
const ACTIVE_COMMUNICATION_CHANNELS = ["portal", "email"];

const LANGUAGE_LABELS = {
  en: "English",
  "zh-CN": "Simplified Chinese",
  "zh-Hant": "Traditional Chinese",
  ko: "Korean",
  ja: "Japanese",
  vi: "Vietnamese",
  other: "Other",
  und: "Undetermined",
};

const CONTACT_METHOD_LABELS = {
  email: "Email",
  phone_call: "Phone call",
  portal: "Client portal",
};

function notFound() {
  return new Response("Not found", { status: 404 });
}

// Every handler below first resolves `staff` via Access + the staff
// allow-list (lib/staffAuth.js), then goes through this dispatcher. If
// resolving staff fails, the request never reaches application logic.
// Staff routes query D1 directly (they're not scoped to a single client_id
// the way client routes are), but every action that touches a specific
// client's data is written to audit_log.
export async function handleStaffRequest(request, env, url) {
  try {
    return await dispatch(request, env, url);
  } catch (err) {
    // Same principle as the JSON API's withErrorHandling: an HttpError is
    // an intentional, caller-facing rejection (bad input, wrong lifecycle
    // state, missing dependency) and its status/message are safe to
    // return directly -- only a genuinely unexpected error is logged
    // server-side and flattened to a generic 500 with no internal detail.
    if (err instanceof HttpError) {
      return new Response(err.message, { status: err.status });
    }
    console.error("Unhandled staff route error:", err.message);
    return new Response("Something went wrong. Please try again.", { status: 500 });
  }
}

async function dispatch(request, env, url) {
  const staff = await requireStaff(request, env);
  if (!staff) {
    return new Response("Staff sign-in required. This page is only reachable through Cloudflare Access.", { status: 401 });
  }

  const path = url.pathname.replace(/^\/staff/, "") || "/";
  const method = request.method;

  // Cloudflare Access authenticates WHO is asking, but its own session
  // cookie is attached by the browser automatically like any cookie. It
  // does not by itself stop a malicious page from triggering a mutation
  // from a signed-in staff member's browser, so every state-changing
  // staff request gets the same Origin check as the client-facing API.
  if (method === "POST" && !isSameSiteOrigin(request, env)) {
    return new Response("Request rejected", { status: 403 });
  }

  if (path === "/" && method === "GET") return dashboard(env, staff);
  if (path === "/operations/emails" && method === "GET") return emailLog(env, staff, url);
  if (path === "/operations/emails/test" && method === "POST") return testEmail(request, env, staff);
  const photoRequestMatch = path.match(/^\/applications\/([^/]+)\/photos\/request$/);
  if (photoRequestMatch && method === "POST") return requestPhotoRoute(request, env, staff, photoRequestMatch[1]);
  const photoMatch = path.match(/^\/applications\/([^/]+)\/photos\/([^/]+)(?:\/(original\/[^/]+|prepare|approve|replace|prepared\.jpg|print\.pdf))?$/);
  if (photoMatch) return photoRoute(request, env, staff, photoMatch[1], photoMatch[2], photoMatch[3] || "", method);
  const emailResendMatch = path.match(/^\/operations\/emails\/([^/]+)\/resend$/);
  if (emailResendMatch && method === "POST") return resendEmail(request, env, staff, emailResendMatch[1]);
  if (path === "/operations/payments" && method === "GET") return paymentsReconciliation(env, staff, url);
  if (path === "/operations/payments.csv" && method === "GET") return paymentsCsv(env, staff, url);
  if (path === "/operations/payments/reconcile" && method === "POST") return reconcilePayments(request, env, staff);
  if (path === "/enquiries/") return listEnquiries(env, staff, url.searchParams.get("priority"));
  // Must be checked before the generic single-enquiry matcher below, or
  // "archived" would be parsed as an enquiry ID and 404.
  if (path === "/enquiries/archived/") return listArchivedEnquiries(env, staff);
  const enquiryMatch = path.match(/^\/enquiries\/([^/]+)\/?$/);
  if (enquiryMatch && method === "GET") return viewEnquiry(env, staff, enquiryMatch[1]);
  const convertMatch = path.match(/^\/enquiries\/([^/]+)\/convert$/);
  if (convertMatch && method === "POST") return convertEnquiry(request, env, staff, convertMatch[1]);
  const priorityMatch = path.match(/^\/enquiries\/([^/]+)\/priority$/);
  if (priorityMatch && method === "POST") return updateEnquiryPriority(request, env, staff, priorityMatch[1]);
  const archiveMatch = path.match(/^\/enquiries\/([^/]+)\/archive$/);
  if (archiveMatch && method === "POST") return archiveEnquiry(request, env, staff, archiveMatch[1]);
  const restoreMatch = path.match(/^\/enquiries\/([^/]+)\/restore$/);
  if (restoreMatch && method === "POST") return restoreEnquiry(request, env, staff, restoreMatch[1]);
  const deleteMatch = path.match(/^\/enquiries\/([^/]+)\/delete$/);
  if (deleteMatch && method === "POST") return deleteEnquiry(request, env, staff, deleteMatch[1]);

  const translateReplyMatch = path.match(/^\/enquiries\/([^/]+)\/reply\/translate$/);
  if (translateReplyMatch && method === "POST") return translateReply(request, env, staff, translateReplyMatch[1]);
  const sendReplyMatch = path.match(/^\/enquiries\/([^/]+)\/reply\/([^/]+)\/send$/);
  if (sendReplyMatch && method === "POST") return sendReply(request, env, staff, sendReplyMatch[1], sendReplyMatch[2]);
  const retryMatch = path.match(/^\/enquiries\/([^/]+)\/messages\/([^/]+)\/retry-translation$/);
  if (retryMatch && method === "POST") return retryTranslation(request, env, staff, retryMatch[1], retryMatch[2]);

  if (path === "/applications/") return listApplications(env, staff);
  const appMatch = path.match(/^\/applications\/([^/]+)\/?$/);
  if (appMatch && method === "GET") return viewApplication(env, staff, appMatch[1]);

  const statusMatch = path.match(/^\/applications\/([^/]+)\/status$/);
  if (statusMatch && method === "POST") return updateStatus(request, env, staff, statusMatch[1]);
  const statusPublishMatch = path.match(/^\/applications\/([^/]+)\/status\/([^/]+)\/publish$/);
  if (statusPublishMatch && method === "POST") return publishStatusUpdate(request, env, staff, statusPublishMatch[1], statusPublishMatch[2]);
  const statusRetryMatch = path.match(/^\/applications\/([^/]+)\/status\/([^/]+)\/retry-translation$/);
  if (statusRetryMatch && method === "POST") return retryStatusTranslation(request, env, staff, statusRetryMatch[1], statusRetryMatch[2]);

  const docReqMatch = path.match(/^\/applications\/([^/]+)\/documents\/request$/);
  if (docReqMatch && method === "POST") return requestDocument(request, env, staff, docReqMatch[1]);
  const docPublishMatch = path.match(/^\/applications\/([^/]+)\/documents\/([^/]+)\/publish$/);
  if (docPublishMatch && method === "POST") return publishDocumentRequest(request, env, staff, docPublishMatch[1], docPublishMatch[2]);
  const docRetryMatch = path.match(/^\/applications\/([^/]+)\/documents\/([^/]+)\/retry-translation$/);
  if (docRetryMatch && method === "POST") return retryDocumentRequestTranslation(request, env, staff, docRetryMatch[1], docRetryMatch[2]);

  const docDlMatch = path.match(/^\/applications\/([^/]+)\/documents\/([^/]+)\/download$/);
  if (docDlMatch && method === "GET") return downloadDocument(env, staff, docDlMatch[1], docDlMatch[2]);

  const docStatusMatch = path.match(/^\/applications\/([^/]+)\/documents\/([^/]+)\/status$/);
  if (docStatusMatch && method === "POST") return updateDocumentRequestStatus(request, env, staff, docStatusMatch[1], docStatusMatch[2]);

  const portalTranslateMatch = path.match(/^\/applications\/([^/]+)\/reply\/translate$/);
  if (portalTranslateMatch && method === "POST") return translatePortalReply(request, env, staff, portalTranslateMatch[1]);
  const portalSendMatch = path.match(/^\/applications\/([^/]+)\/reply\/([^/]+)\/send$/);
  if (portalSendMatch && method === "POST") return sendPortalReply(request, env, staff, portalSendMatch[1], portalSendMatch[2]);
  const portalRetryMatch = path.match(/^\/applications\/([^/]+)\/messages\/([^/]+)\/retry-translation$/);
  if (portalRetryMatch && method === "POST") return retryPortalMessageTranslation(request, env, staff, portalRetryMatch[1], portalRetryMatch[2]);
  const msgAttachmentMatch = path.match(/^\/applications\/([^/]+)\/messages\/([^/]+)\/attachment$/);
  if (msgAttachmentMatch && method === "POST") return uploadStaffMessageAttachment(request, env, staff, msgAttachmentMatch[1], msgAttachmentMatch[2]);

  const commsUpdateMatch = path.match(/^\/applications\/([^/]+)\/communication$/);
  if (commsUpdateMatch && method === "POST") return updateClientCommunicationPreferences(request, env, staff, commsUpdateMatch[1]);
  const consentMatch = path.match(/^\/applications\/([^/]+)\/communication\/consent$/);
  if (consentMatch && method === "POST") return recordClientConsent(request, env, staff, consentMatch[1]);

  const payMatch = path.match(/^\/applications\/([^/]+)\/payments$/);
  if (payMatch && method === "POST") return createPaymentRequest(request, env, staff, payMatch[1]);

  const payPaidMatch = path.match(/^\/applications\/([^/]+)\/payments\/([^/]+)\/mark-paid$/);
  if (payPaidMatch && method === "POST") return markPaymentPaid(request, env, staff, payPaidMatch[1], payPaidMatch[2]);
  const payPublishMatch = path.match(/^\/applications\/([^/]+)\/payments\/([^/]+)\/publish$/);
  if (payPublishMatch && method === "POST") return publishPaymentRequest(request, env, staff, payPublishMatch[1], payPublishMatch[2]);
  const payRetryMatch = path.match(/^\/applications\/([^/]+)\/payments\/([^/]+)\/retry-translation$/);
  if (payRetryMatch && method === "POST") return retryPaymentRequestTranslation(request, env, staff, payRetryMatch[1], payRetryMatch[2]);

  const proofMatch = path.match(/^\/applications\/([^/]+)\/payments\/([^/]+)\/proof$/);
  if (proofMatch && method === "GET") return viewPaymentProof(env, staff, proofMatch[1], proofMatch[2]);

  // BI Forms (Phase 2, Stage 3) -- see bi-forms-library/BI_FORM_LIFECYCLE.md
  const assignBiFormMatch = path.match(/^\/applications\/([^/]+)\/bi-forms\/assign$/);
  if (assignBiFormMatch && method === "POST") return assignBiForm(request, env, staff, assignBiFormMatch[1]);

  if (path === "/bi-forms/" && method === "GET") return listBiForms(env, staff, url);
  const biFormMatch = path.match(/^\/bi-forms\/([^/]+)\/?$/);
  if (biFormMatch && method === "GET") return viewBiForm(env, staff, biFormMatch[1]);

  // Round 4: representative assignment, filing tasks, petitioner links,
  // post-signature amendment decisions; accreditation settings
  const repAssignMatch = path.match(/^\/bi-forms\/([^/]+)\/representative$/);
  if (repAssignMatch && method === "POST") return assignBiFormRepresentative(request, env, staff, repAssignMatch[1]);
  const filingTaskMatch = path.match(/^\/bi-forms\/([^/]+)\/filing-tasks$/);
  if (filingTaskMatch && method === "POST") return updateFilingTask(request, env, staff, filingTaskMatch[1]);
  const petLinkMatch = path.match(/^\/bi-forms\/([^/]+)\/petitioner-link(\/revoke)?$/);
  if (petLinkMatch && method === "POST") return petLinkMatch[2] ? revokePetitionerLinkRoute(request, env, staff, petLinkMatch[1]) : createPetitionerLinkRoute(request, env, staff, petLinkMatch[1]);
  const sigDecisionMatch = path.match(/^\/bi-forms\/([^/]+)\/signature-decision$/);
  if (sigDecisionMatch && method === "POST") return recordSignatureDecision(request, env, staff, sigDecisionMatch[1]);
  if (path === "/settings/accreditation" && method === "GET") return viewAccreditationSettings(env, staff);
  if (path === "/settings/accreditation" && method === "POST") return postAccreditationSettings(request, env, staff);
  if (path === "/settings/accreditation/representatives" && method === "POST") return postRepresentative(request, env, staff, null);
  const repEditMatch = path.match(/^\/settings\/accreditation\/representatives\/([^/]+)$/);
  if (repEditMatch && method === "POST") return postRepresentative(request, env, staff, repEditMatch[1]);

  const readinessMatch = path.match(/^\/bi-forms\/([^/]+)\/readiness$/);
  if (readinessMatch && method === "GET") return biFormReadiness(env, staff, readinessMatch[1]);
  const interactiveMatch = path.match(/^\/bi-forms\/([^/]+)\/interactive$/);
  if (interactiveMatch && method === "GET") return viewInteractiveBiForm(env, staff, interactiveMatch[1]);
  const interactiveBgMatch = path.match(/^\/bi-forms\/([^/]+)\/interactive-background$/);
  if (interactiveBgMatch && method === "GET") return interactiveStaffBackground(env, staff, interactiveBgMatch[1]);
  if (path === "/assets/interactive-form.js" && method === "GET") return interactiveFormScript();
  if (path === "/assets/char-fit.js" && method === "GET") return charFitScript();

  const startReviewMatch = path.match(/^\/bi-forms\/([^/]+)\/start-review$/);
  if (startReviewMatch && method === "POST") return startReview(request, env, staff, startReviewMatch[1]);
  const staffFieldsMatch = path.match(/^\/bi-forms\/([^/]+)\/staff-fields$/);
  if (staffFieldsMatch && method === "POST") return saveStaffFields(request, env, staff, staffFieldsMatch[1]);
  const customerFieldsMatch = path.match(/^\/bi-forms\/([^/]+)\/customer-fields$/);
  if (customerFieldsMatch && method === "POST") return saveCustomerFields(request, env, staff, customerFieldsMatch[1]);
  const requestRevisionMatch = path.match(/^\/bi-forms\/([^/]+)\/request-revision$/);
  if (requestRevisionMatch && method === "POST") return requestRevision(request, env, staff, requestRevisionMatch[1]);
  const approveMatch = path.match(/^\/bi-forms\/([^/]+)\/approve$/);
  if (approveMatch && method === "POST") return approveBiForm(request, env, staff, approveMatch[1]);
  const publishMatch = path.match(/^\/bi-forms\/([^/]+)\/publish$/);
  if (publishMatch && method === "POST") return publishBiForm(request, env, staff, publishMatch[1]);
  const cancelBiFormMatch = path.match(/^\/bi-forms\/([^/]+)\/cancel$/);
  if (cancelBiFormMatch && method === "POST") return cancelBiForm(request, env, staff, cancelBiFormMatch[1]);
  const biFormDocDlMatch = path.match(/^\/bi-forms\/([^/]+)\/documents\/([^/]+)\/download$/);
  if (biFormDocDlMatch && method === "GET") return downloadBiFormDocument(env, staff, biFormDocDlMatch[1], biFormDocDlMatch[2]);

  // Instant Services (Part VII §20) -- orders, delivery, QR Ph settings,
  // and catalogue management. A self-contained module (staffCheckout.js),
  // same pattern as staffBiForms.js above.
  if (path === "/instant-services/orders/" && method === "GET") return listCheckoutOrders(env, staff, url);
  const orderMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/?$/);
  if (orderMatch && method === "GET") return viewCheckoutOrder(env, staff, orderMatch[1], url);
  const orderResendVerifyMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/resend-verification$/);
  if (orderResendVerifyMatch && method === "POST") return resendOrderVerification(request, env, staff, orderResendVerifyMatch[1]);

  const orderVerifyMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/payments\/([^/]+)\/verify$/);
  if (orderVerifyMatch && method === "POST") return verifyOrderPayment(request, env, staff, orderVerifyMatch[1], orderVerifyMatch[2]);
  const orderRejectMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/payments\/([^/]+)\/reject$/);
  if (orderRejectMatch && method === "POST") return rejectOrderPayment(request, env, staff, orderRejectMatch[1], orderRejectMatch[2]);
  const orderProofMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/payments\/([^/]+)\/proof$/);
  if (orderProofMatch && method === "GET") return viewOrderPaymentProof(env, staff, orderProofMatch[1], orderProofMatch[2]);

  const deliveryStatusMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/delivery-status$/);
  if (deliveryStatusMatch && method === "POST") return setDeliveryStatus(request, env, staff, deliveryStatusMatch[1]);
  const deliveryQuoteMatch = path.match(/^\/instant-services\/orders\/([^/]+)\/delivery-quotation$/);
  if (deliveryQuoteMatch && method === "POST") return createDeliveryQuotation(request, env, staff, deliveryQuoteMatch[1]);

  if (path === "/instant-services/payment-settings/" && method === "GET") return viewPaymentSettings(env, staff);
  if (path === "/instant-services/payment-settings" && method === "POST") return updatePaymentSettings(request, env, staff);
  if (path === "/instant-services/payment-settings/qr-image" && method === "GET") return viewPaymentSettingsQrImage(env, staff);

  if (path === "/instant-services/catalogue/import" && method === "GET") return importHome(env, staff);
  if (path === "/instant-services/catalogue/import" && method === "POST") return uploadImport(request, env, staff);
  if (path === "/instant-services/catalogue/export.json" && method === "GET") return exportCatalogueRoute(env, staff);
  const importMatch = path.match(/^\/instant-services\/catalogue\/import\/([^/]+)(?:\/(apply|rollback))?$/);
  if (importMatch && !importMatch[2] && method === "GET") return viewImport(env, staff, importMatch[1]);
  if (importMatch && importMatch[2] === "apply" && method === "POST") return applyImportRoute(request, env, staff, importMatch[1]);
  if (importMatch && importMatch[2] === "rollback" && method === "POST") return rollbackImportRoute(request, env, staff, importMatch[1]);
  if (path === "/team" && method === "GET") return teamPage(env, staff, url);
  const teamMatch = path.match(/^\/team(?:\/([A-Za-z0-9_-]+))?$/);
  if (teamMatch && method === "POST") return teamPost(request, env, staff, teamMatch[1] || null);
  const mediaMatch = path.match(/^\/media(?:\/([A-Za-z0-9._-]+)(?:\/(archive|usage))?)?\/?$/);
  if (mediaMatch) { const r = await mediaRoute(request, env, staff, mediaMatch[1] || null, mediaMatch[2] || null, method); if (r) return r; }
  const pageJsonMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/page\.json$/);
  if (pageJsonMatch) { const r = await servicePageRoute(request, env, staff, pageJsonMatch[1], "page.json", null, method, url); if (r) return r; }
  const pageMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/page(?:\/(draft|publish|unpublish|revert|translate|preview-token)(?:\/([^/]+))?)?$/);
  if (pageMatch) { const r = await servicePageRoute(request, env, staff, pageMatch[1], pageMatch[2] || null, pageMatch[3] || null, method, url); if (r) return r; }
  if (path === "/instant-services/catalogue/" && method === "GET") return catalogueDashboard(env, staff, url);
  const dupMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/duplicate$/);
  if (dupMatch && method === "POST") return duplicateServiceHandler(request, env, staff, dupMatch[1]);
  const moveMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/move$/);
  if (moveMatch && method === "POST") return moveServiceHandler(request, env, staff, moveMatch[1]);
  if (path === "/instant-services/catalogue/new" && method === "GET") return newServiceForm(env, staff);
  if (path === "/instant-services/catalogue" && method === "POST") return createServiceHandler(request, env, staff);
  const catalogueMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/?$/);
  if (catalogueMatch && method === "GET") return viewService(env, staff, catalogueMatch[1]);
  if (catalogueMatch && method === "POST") return updateServiceHandler(request, env, staff, catalogueMatch[1]);
  const catalogueActiveMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/active$/);
  if (catalogueActiveMatch && method === "POST") return toggleServiceActive(request, env, staff, catalogueActiveMatch[1]);
  const reqAddMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/requirements$/);
  if (reqAddMatch && method === "POST") return addRequirementHandler(request, env, staff, reqAddMatch[1]);
  const reqToggleMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/requirements\/([^/]+)\/toggle$/);
  if (reqToggleMatch && method === "POST") return toggleRequirementHandler(request, env, staff, reqToggleMatch[1], reqToggleMatch[2]);
  const govMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/government-charges$/);
  if (govMatch && method === "POST") return saveGovernmentChargesHandler(request, env, staff, govMatch[1]);
  const tvMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/translations\/([A-Za-z-]+)\/verification$/);
  if (tvMatch && method === "POST") return saveTranslationVerificationHandler(request, env, staff, tvMatch[1], tvMatch[2]);
  const instrMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/instructions$/);
  if (instrMatch && method === "POST") return saveInstructionsHandler(request, env, staff, instrMatch[1]);
  const catalogueStatusMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/status$/);
  if (catalogueStatusMatch && method === "POST") return setOfferingStatusHandler(request, env, staff, catalogueStatusMatch[1]);

  // Translation accuracy refinement: reconciling a manually approved
  // catalogue translation flagged needs_review after its English source
  // changed -- see worker/src/lib/checkoutTranslation.js.
  const i18nKeepMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/i18n\/([^/]+)\/keep$/);
  if (i18nKeepMatch && method === "POST") return reconcileKeepHandler(request, env, staff, i18nKeepMatch[1], i18nKeepMatch[2]);
  const i18nPreviewMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/i18n\/([^/]+)\/regenerate-preview$/);
  if (i18nPreviewMatch && method === "POST") return regeneratePreviewHandler(request, env, staff, i18nPreviewMatch[1], i18nPreviewMatch[2]);
  const i18nApplyMatch = path.match(/^\/instant-services\/catalogue\/([^/]+)\/i18n\/([^/]+)\/regenerate-apply$/);
  if (i18nApplyMatch && method === "POST") return regenerateApplyHandler(request, env, staff, i18nApplyMatch[1], i18nApplyMatch[2]);

  // Airport VIP Meet & Assist -- booking availability confirmation,
  // rescheduling decisions, and refund administration. A booking's own
  // payment stays on the Instant Services order routes above.
  if (path === "/airport-vip/bookings/" && method === "GET") return listAirportVipBookings(env, staff, url);
  const bookingMatch = path.match(/^\/airport-vip\/bookings\/([^/]+)\/?$/);
  if (bookingMatch && method === "GET") return viewAirportVipBooking(env, staff, bookingMatch[1]);

  const bookingStatusMatch = path.match(/^\/airport-vip\/bookings\/([^/]+)\/status$/);
  if (bookingStatusMatch && method === "POST") return setBookingStatusHandler(request, env, staff, bookingStatusMatch[1]);

  const rescheduleDecideMatch = path.match(/^\/airport-vip\/bookings\/([^/]+)\/reschedule-requests\/([^/]+)\/decide$/);
  if (rescheduleDecideMatch && method === "POST") return decideRescheduleRequestHandler(request, env, staff, rescheduleDecideMatch[1], rescheduleDecideMatch[2]);

  const refundCreateMatch = path.match(/^\/airport-vip\/bookings\/([^/]+)\/refunds$/);
  if (refundCreateMatch && method === "POST") return createRefundHandler(request, env, staff, refundCreateMatch[1]);

  const refundStatusMatch = path.match(/^\/airport-vip\/bookings\/([^/]+)\/refunds\/([^/]+)\/status$/);
  if (refundStatusMatch && method === "POST") return updateRefundStatusHandler(request, env, staff, refundStatusMatch[1], refundStatusMatch[2]);

  return notFound();
}

const PRIORITY_OPTIONS = ["standard", "priority", "urgent"];
const PRIORITY_LABELS = { standard: "Standard", priority: "Priority", urgent: "Urgent" };

function priorityBadge(priority) {
  const label = PRIORITY_LABELS[priority] || priority;
  return `<span class="priority-badge priority-badge--${escapeHtml(priority)}">${escapeHtml(label)}</span>`;
}

// Active enquiries were previously sorted purely newest-first. This adds a
// priority tier ahead of that (urgent, then priority, then standard), and
// gives urgent/priority a different within-tier direction than standard:
// urgent and priority behave as triage queues, where the longest-waiting
// matter should surface first (oldest first); standard behaves as an
// incoming-lead feed, where the newest submission should stay immediately
// visible (newest first). A single ORDER BY can't apply ASC to one tier and
// DESC to another directly, so the second sort key is a signed epoch
// (negative for standard, positive otherwise) that sorts ascending into
// exactly that effect — see WITHIN_TIER_ORDER_SQL below, reused by the
// filtered query so "?priority=standard" also sorts newest-first while
// "?priority=urgent"/"priority" still sort oldest-first.
const WITHIN_TIER_ORDER_SQL =
  "CASE WHEN priority = 'standard' THEN -strftime('%s', created_at) ELSE strftime('%s', created_at) END";

// The single operator's "what needs me now" view: counts only, each
// linking to the EXISTING list (and filter) where the work is done --
// not a second dashboard. Read-only COUNT queries.
export async function attentionSummaryHtml(env) {
  const counts = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM enquiries WHERE archived_at IS NULL AND status = 'new') AS new_enquiries,
       (SELECT COUNT(*) FROM checkout_orders WHERE status = 'awaiting_verification') AS payments_to_verify,
       (SELECT COUNT(*) FROM payment_requests WHERE status = 'submitted') AS legacy_payments_to_verify,
       (SELECT COUNT(*) FROM bi_form_submissions WHERE status = 'submitted') AS forms_to_review,
       (SELECT COUNT(*) FROM conversations c
          WHERE c.application_id IS NOT NULL
            AND (SELECT m.sender_type FROM communication_messages m
                   WHERE m.conversation_id = c.id AND m.sender_type != 'system'
                   ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client') AS messages_awaiting_reply`
  ).first();
  const tile = (count, label, href) =>
    `<a class="attention-tile${count > 0 ? " attention-tile--active" : ""}" href="${href}"><strong>${count}</strong><span>${label}</span></a>`;
  return `<section class="attention-summary" aria-label="Needs your attention">
    <h2>Needs your attention</h2>
    <div class="attention-tiles">
      ${tile(counts.new_enquiries, "New enquiries", "/staff/enquiries/")}
      ${tile(counts.payments_to_verify, "Order payments to verify", "/staff/instant-services/orders/?status=awaiting_verification")}
      ${tile(counts.legacy_payments_to_verify, "Application payments to verify", "/staff/applications/")}
      ${tile(counts.forms_to_review, "BI forms awaiting review", "/staff/bi-forms/?status=submitted")}
      ${tile(counts.messages_awaiting_reply, "Customer messages awaiting reply", "/staff/applications/")}
    </div>
  </section>`;
}

async function listEnquiries(env, staff, priorityFilter) {
  const validFilter = PRIORITY_OPTIONS.includes(priorityFilter) ? priorityFilter : null;

  const query = validFilter
    ? env.DB.prepare(
        `SELECT id, reference, full_name, email, service_slug, status, priority, created_at
         FROM enquiries WHERE archived_at IS NULL AND priority = ?
         ORDER BY ${WITHIN_TIER_ORDER_SQL} LIMIT 100`
      ).bind(validFilter)
    : env.DB.prepare(
        `SELECT id, reference, full_name, email, service_slug, status, priority, created_at
         FROM enquiries WHERE archived_at IS NULL
         ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'priority' THEN 1 ELSE 2 END, ${WITHIN_TIER_ORDER_SQL}
         LIMIT 100`
      );
  const { results } = await query.all();

  const rows = results
    .map(
      (e) => `<tr>
        <td><a class="ref" href="/staff/enquiries/${e.id}">${escapeHtml(e.reference)}</a></td>
        <td>${escapeHtml(e.full_name)}</td>
        <td>${escapeHtml(e.email)}</td>
        <td>${escapeHtml(e.service_slug)}</td>
        <td>${priorityBadge(e.priority)}</td>
        <td><span class="status">${escapeHtml(e.status)}</span></td>
        <td class="muted">${escapeHtml(e.created_at)}</td>
        <td><form method="POST" action="/staff/enquiries/${e.id}/archive"><button class="secondary" type="submit">Archive</button></form></td>
      </tr>`
    )
    .join("");

  const filterLink = (value, label) =>
    `<a href="/staff/enquiries/${value ? "?priority=" + value : ""}" class="${validFilter === value ? "filter-active" : ""}">${label}</a>`;

  const attention = await attentionSummaryHtml(env);

  return staffPage(
    "Enquiries",
    `${attention}
     <h1>Enquiries</h1>
     <p class="filter-bar">${filterLink(null, "All")} · ${filterLink("urgent", "Urgent")} · ${filterLink("priority", "Priority")} · ${filterLink("standard", "Standard")}</p>
     <table>
       <tr><th>Reference</th><th>Name</th><th>Email</th><th>Service</th><th>Priority</th><th>Status</th><th>Received</th><th></th></tr>
       ${rows || '<tr><td colspan="8" class="muted">No enquiries yet.</td></tr>'}
     </table>`,
    staff.email
  );
}

async function listArchivedEnquiries(env, staff) {
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.reference, e.full_name, e.email, e.archived_at,
            EXISTS(SELECT 1 FROM applications a WHERE a.enquiry_id = e.id) AS converted
     FROM enquiries e WHERE e.archived_at IS NOT NULL ORDER BY e.archived_at DESC LIMIT 100`
  ).all();

  const rows = results
    .map(
      (e) => `<tr>
        <td><a class="ref" href="/staff/enquiries/${e.id}">${escapeHtml(e.reference)}</a></td>
        <td>${escapeHtml(e.full_name)}</td>
        <td>${escapeHtml(e.email)}</td>
        <td class="muted">${escapeHtml(e.archived_at)}</td>
        <td>
          <form method="POST" action="/staff/enquiries/${e.id}/restore" style="display:inline"><button class="secondary" type="submit">Restore</button></form>
          ${e.converted
            ? '<span class="muted">Converted — archive only</span>'
            : `<form method="POST" action="/staff/enquiries/${e.id}/delete" style="display:inline" onsubmit="return confirm('Permanently delete enquiry ${escapeHtml(e.reference)}?\\n\\nThis action cannot be undone.');"><button class="danger" type="submit">Permanently Delete</button></form>`}
        </td>
      </tr>`
    )
    .join("");

  return staffPage(
    "Archived Enquiries",
    `<h1>Archived Enquiries</h1>
     <table>
       <tr><th>Reference</th><th>Name</th><th>Email</th><th>Archived</th><th>Actions</th></tr>
       ${rows || '<tr><td colspan="5" class="muted">No archived enquiries.</td></tr>'}
     </table>`,
    staff.email
  );
}

async function viewEnquiry(env, staff, id) {
  const enquiry = await env.DB.prepare("SELECT * FROM enquiries WHERE id = ?").bind(id).first();
  if (!enquiry) return notFound();

  const existingClient = await getClientByEmail(env.DB, enquiry.email);

  const archiveControl = enquiry.archived_at
    ? `<form method="POST" action="/staff/enquiries/${enquiry.id}/restore"><button class="secondary" type="submit">Restore from archive</button></form>`
    : `<form method="POST" action="/staff/enquiries/${enquiry.id}/archive"><button class="secondary" type="submit">Archive</button></form>`;

  const priorityOptionsHtml = PRIORITY_OPTIONS.map(
    (p) => `<option value="${p}" ${p === enquiry.priority ? "selected" : ""}>${PRIORITY_LABELS[p]}</option>`
  ).join("");

  const conversation = await getConversationByEnquiryId(env.DB, enquiry.id);
  const communicationsHtml = conversation
    ? await renderCommunicationsCard(env, enquiry, conversation)
    : "";

  return staffPage(
    `Enquiry ${enquiry.reference}`,
    `<h1>Enquiry ${escapeHtml(enquiry.reference)} ${priorityBadge(enquiry.priority)}</h1>
     <div class="card">
       <p><strong>${escapeHtml(enquiry.full_name)}</strong> &lt;${escapeHtml(enquiry.email)}&gt;</p>
       <p class="muted">${escapeHtml(enquiry.phone || "No phone given")}${enquiry.mobile_e164 ? ` (${escapeHtml(enquiry.mobile_e164)})` : ""} · ${escapeHtml(enquiry.nationality)} · ${escapeHtml(enquiry.location || "")}</p>
       <p class="muted">Preferred contact: ${escapeHtml(CONTACT_METHOD_LABELS[enquiry.preferred_contact_method] || "Not specified")}</p>
       <p><strong>Service:</strong> ${escapeHtml(enquiry.service_slug)}</p>
       <p>${escapeHtml(enquiry.description).replace(/\n/g, "<br>")}</p>
       <p class="muted">Received ${escapeHtml(enquiry.created_at)}${enquiry.archived_at ? ` · Archived ${escapeHtml(enquiry.archived_at)}` : ""}</p>
       <form method="POST" action="/staff/enquiries/${enquiry.id}/priority">
         <label for="priority">Priority</label>
         <select name="priority" id="priority">${priorityOptionsHtml}</select>
         <button class="secondary" type="submit">Update priority</button>
       </form>
     </div>
     ${communicationsHtml}
     <div class="card">
       <h2>${existingClient ? "Create application for existing client" : "Convert to client"}</h2>
       <p class="muted">${existingClient ? `${escapeHtml(existingClient.full_name)} is already a client — this creates a new application linked to their existing account.` : "Creates a client account (a magic-link welcome email is sent) and opens a linked application."}</p>
       <form method="POST" action="/staff/enquiries/${enquiry.id}/convert">
         <button type="submit">${existingClient ? "Create application" : "Convert to client"}</button>
       </form>
     </div>
     <div class="card">
       <h2>Archive</h2>
       <p class="muted">Archiving removes this enquiry from the active list without deleting it. It can be restored at any time.</p>
       ${archiveControl}
     </div>`,
    staff.email
  );
}

// Renders the original-language + English translation for one inbound
// client message, and the English original + client-language content for
// one outbound staff message. All text is escaped — original client text,
// translated text, and staff-authored text are all untrusted input as far
// as HTML rendering is concerned.
// basePath is e.g. "/staff/enquiries/<id>" or "/staff/applications/<id>" —
// the two contexts render an identical card shape for a generalized
// message, differing only in which resource's reply/retry routes they
// point at.
// message is a normalized timeline item (see conversations.js
// normalizeGeneralizedMessage/getMergedTimeline) — never a raw DB row.
function renderMessage(basePath, message) {
  const nl2br = (text) => escapeHtml(text).replace(/\n/g, "<br>");
  const retryForm = `<form method="POST" action="${basePath}/messages/${message.id}/retry-translation" style="display:inline"><button class="secondary" type="submit">Retry translation</button></form>`;
  // Directive section 9: reuses the EXISTING downloadDocument route
  // unchanged (an attachment is just another `documents` row) -- no new
  // staff download route needed.
  const attachmentBlock = message.attachment
    ? `<p><a href="${basePath}/documents/${message.attachment.id}/download">📎 ${escapeHtml(message.attachment.filename)}</a></p>`
    : "";

  if (message.senderType === "client") {
    const sourceLabel = LANGUAGE_LABELS[message.originalLanguage] || escapeHtml(message.originalLanguage);
    let translationBlock;
    if (message.translationStatus === "not_required") {
      translationBlock = `<p class="muted">English translation: not required (already in English).</p>`;
    } else if (message.translationStatus === "ready") {
      translationBlock = `<p><strong>English translation</strong></p><p>${nl2br(message.translationText)}</p>`;
    } else if (message.translationStatus === "failed") {
      translationBlock = `<p class="muted">Translation unavailable.</p>${retryForm}`;
    } else {
      translationBlock = `<p class="muted">Translation in progress.</p>`;
    }
    return `<div class="card">
      <p class="muted">Client message · ${escapeHtml(sourceLabel)} · ${escapeHtml(message.createdAt)}</p>
      <p><strong>Client original</strong></p>
      <p>${nl2br(message.originalText)}</p>
      ${attachmentBlock}
      ${translationBlock}
    </div>`;
  }

  // Staff-authored outbound message.
  const targetLabel = LANGUAGE_LABELS[message.translationLanguage] || escapeHtml(message.translationLanguage);
  let clientFacingBlock;
  if (message.translationStatus === "not_required") {
    clientFacingBlock = `<p class="muted">Sent as English (client requested English communication).</p>`;
  } else if (message.translationStatus === "ready") {
    clientFacingBlock = `<p><strong>Client-language preview (${escapeHtml(targetLabel)})</strong></p><p>${nl2br(message.translationText)}</p>`;
  } else if (message.translationStatus === "unsupported_target") {
    clientFacingBlock = `<p class="muted">Automatic translation is unavailable for the selected communication language. This draft has not been sent.</p>`;
  } else if (message.translationStatus === "failed") {
    clientFacingBlock = `<p class="muted">Translation unavailable.</p>${retryForm}`;
  } else {
    clientFacingBlock = `<p class="muted">Translation in progress.</p>`;
  }

  let deliveryBlock;
  const canSend = message.deliveryStatus !== "sent" && ["ready", "not_required"].includes(message.translationStatus);
  if (message.deliveryStatus === "sent") {
    deliveryBlock = `<p class="muted">Sent.</p>`;
  } else if (message.deliveryStatus === "failed") {
    deliveryBlock = `<p class="muted">Delivery failed.</p>`;
  } else {
    deliveryBlock = "";
  }
  const sendForm = canSend
    ? `<form method="POST" action="${basePath}/reply/${message.id}/send"><button type="submit">Send Reply</button></form>`
    : "";
  const attachmentUploadForm = message.attachment
    ? ""
    : `<form method="POST" action="${basePath}/messages/${message.id}/attachment" enctype="multipart/form-data" style="display:inline">
        <label class="muted">Attach a file: <input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required></label>
        <button class="secondary" type="submit">Attach</button>
      </form>`;

  return `<div class="card">
    <p class="muted">Staff reply · ${escapeHtml(message.createdAt)}</p>
    <p><strong>English original</strong></p>
    <p>${nl2br(message.originalText)}</p>
    ${attachmentBlock}
    ${attachmentUploadForm}
    ${clientFacingBlock}
    ${deliveryBlock}
    ${sendForm}
  </div>`;
}

// A historical legacy `messages` row, rendered in its existing simple form
// (no translation concept applies to it) — never mutated, never migrated.
function renderLegacyMessage(message) {
  const nl2br = (text) => escapeHtml(text).replace(/\n/g, "<br>");
  return `<div class="card">
    <p class="muted">${escapeHtml(message.senderLabel)} · ${escapeHtml(message.createdAt)}</p>
    <p>${nl2br(message.originalText)}</p>
  </div>`;
}

function renderTimelineItem(basePath, item) {
  return item.source === "legacy" ? renderLegacyMessage(item) : renderMessage(basePath, item);
}

async function renderCommunicationsCard(env, enquiry, conversation) {
  // applicationId: null — an enquiry-stage conversation never has legacy
  // `messages` rows (those only ever exist for a converted application).
  const timeline = await getMergedTimeline(env.DB, { applicationId: null, conversationId: conversation.id });
  const preferredLabel = conversation.preferred_language
    ? LANGUAGE_LABELS[conversation.preferred_language] || escapeHtml(conversation.preferred_language)
    : "Not specified";

  const basePath = `/staff/enquiries/${enquiry.id}`;
  const messagesHtml = timeline.map((item) => renderTimelineItem(basePath, item)).join("");

  return `<div class="card">
    <h2>Communications</h2>
    <p class="muted">Preferred communication language: <strong>${escapeHtml(preferredLabel)}</strong></p>
  </div>
  ${messagesHtml}
  <div class="card">
    <h2>Write a reply</h2>
    <p class="muted">Write in English. You will preview the translated version before anything is sent.</p>
    <form method="POST" action="/staff/enquiries/${enquiry.id}/reply/translate">
      <label for="englishText">English reply</label>
      <textarea name="englishText" id="englishText" required></textarea>
      <button type="submit">Translate &amp; Preview</button>
    </form>
  </div>`;
}

// Step 1 of the reply workflow: staff submits English text. The draft
// message row is created here, at this deliberate action point — not on
// every keystroke, not automatically. Translation is attempted immediately
// so the very next page load already shows the preview; nothing is sent
// yet regardless of the outcome.
async function translateReply(request, env, staff, enquiryId) {
  const enquiry = await env.DB.prepare("SELECT id FROM enquiries WHERE id = ?").bind(enquiryId).first();
  if (!enquiry) return notFound();
  const conversation = await getConversationByEnquiryId(env.DB, enquiryId);
  if (!conversation) return notFound();

  const form = await request.formData();
  const englishText = String(form.get("englishText") || "").trim().slice(0, 5000);
  if (!englishText) return new Response("Reply text required", { status: 400 });

  const target = conversation.preferred_language;

  let messageId;
  if (!target || target === "other") {
    // Never guess a target for an unsupported/unspecified preference — the
    // draft is created so the English text isn't lost, but no translation
    // is attempted and no send action becomes available for it.
    messageId = await insertCommunicationMessage(env.DB, {
      conversationId: conversation.id,
      senderType: "staff",
      channel: "email",
      sourceLanguage: "en",
      sourceText: englishText,
      targetLanguage: target || "other",
      translationStatus: "unsupported_target",
      deliveryStatus: "draft",
    });
  } else if (target === "en") {
    messageId = await insertCommunicationMessage(env.DB, {
      conversationId: conversation.id,
      senderType: "staff",
      channel: "email",
      sourceLanguage: "en",
      sourceText: englishText,
      targetLanguage: "en",
      targetText: englishText,
      translationStatus: "not_required",
      deliveryStatus: "draft",
    });
  } else {
    messageId = await insertCommunicationMessage(env.DB, {
      conversationId: conversation.id,
      senderType: "staff",
      channel: "email",
      sourceLanguage: "en",
      sourceText: englishText,
      targetLanguage: target,
      translationStatus: "pending",
      deliveryStatus: "draft",
    });
    const result = await translateFromEnglish(env, englishText, target);
    await updateMessageTranslation(env.DB, {
      id: messageId,
      targetText: result.text,
      translationStatus: result.status,
      translationProvider: result.provider,
    });
  }

  return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/${enquiryId}`, 303);
}

// Step 2: staff explicitly confirms send after reviewing the preview.
async function sendReply(request, env, staff, enquiryId, messageId) {
  const enquiry = await env.DB.prepare("SELECT * FROM enquiries WHERE id = ?").bind(enquiryId).first();
  if (!enquiry) return notFound();
  const message = await getMessageById(env.DB, messageId);
  if (!message || message.sender_type !== "staff") return notFound();
  if (!["ready", "not_required"].includes(message.translation_status)) {
    return new Response("This reply has not been translated yet", { status: 400 });
  }
  if (message.delivery_status === "sent") {
    return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/${enquiryId}`, 303);
  }

  const replyText = message.target_text || message.source_text;
  try {
    await sendEnquiryReplyEmail(env, {
      to: enquiry.email,
      fullName: enquiry.full_name,
      reference: enquiry.reference,
      replyText,
      englishOriginal: message.source_text,
      lang: enquiry.language,
    });
    await updateMessageDeliveryStatus(env.DB, { id: messageId, deliveryStatus: "sent" });
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "sent_enquiry_reply", targetTable: "communication_messages", targetId: messageId });
  } catch (err) {
    console.error("Enquiry reply email failed:", err.message);
    await updateMessageDeliveryStatus(env.DB, { id: messageId, deliveryStatus: "failed" });
  }

  return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/${enquiryId}`, 303);
}

// Re-attempts translation for one message that previously failed. Only
// touches translation fields, never delivery_status, so retrying can never
// cause a duplicate send. Shared by the enquiry and application/portal
// contexts — identical logic, differing only in where it redirects back to.
async function retryMessageTranslation(request, env, messageId, redirectPath) {
  const message = await getMessageById(env.DB, messageId);
  if (!message) return notFound();

  if (message.sender_type === "client") {
    const result = await translateToEnglish(env, message.source_text, message.source_language);
    await updateMessageTranslation(env.DB, {
      id: messageId,
      targetText: result.text,
      translationStatus: result.status,
      translationProvider: result.provider,
    });
  } else if (message.sender_type === "staff" && message.target_language && message.target_language !== "other") {
    const result = await translateFromEnglish(env, message.source_text, message.target_language);
    await updateMessageTranslation(env.DB, {
      id: messageId,
      targetText: result.text,
      translationStatus: result.status,
      translationProvider: result.provider,
    });
  }

  return Response.redirect(`${new URL(request.url).origin}${redirectPath}`, 303);
}

async function retryTranslation(request, env, staff, enquiryId, messageId) {
  return retryMessageTranslation(request, env, messageId, `/staff/enquiries/${enquiryId}`);
}

async function retryPortalMessageTranslation(request, env, staff, applicationId, messageId) {
  return retryMessageTranslation(request, env, messageId, `/staff/applications/${applicationId}`);
}

// Step 1 of the portal reply workflow (mirrors translateReply above for
// enquiries): staff submits English text for an application. Resolves or
// lazily creates the generalized conversation for this application, then
// creates the draft and attempts translation immediately.
async function translatePortalReply(request, env, staff, applicationId) {
  const application = await env.DB.prepare("SELECT * FROM applications WHERE id = ?").bind(applicationId).first();
  if (!application) return notFound();

  const form = await request.formData();
  const englishText = String(form.get("englishText") || "").trim().slice(0, 5000);
  if (!englishText) return new Response("Reply text required", { status: 400 });

  const client = await env.DB.prepare("SELECT * FROM clients WHERE id = ?").bind(application.client_id).first();
  const conversation = await getOrCreateConversationForApplication(env.DB, {
    applicationId,
    clientId: application.client_id,
    preferredLanguage: client ? client.preferred_communication_language : null,
  });

  // The client's current durable preference takes priority over the
  // conversation's own (possibly stale) snapshot — a client may have
  // updated their preference since the conversation was first created.
  const target = (client && client.preferred_communication_language) || conversation.preferred_language;

  let messageId;
  if (!target || target === "other") {
    messageId = await insertCommunicationMessage(env.DB, {
      conversationId: conversation.id,
      senderType: "staff",
      channel: "portal",
      sourceLanguage: "en",
      sourceText: englishText,
      targetLanguage: target || "other",
      translationStatus: "unsupported_target",
      deliveryStatus: "draft",
    });
  } else if (target === "en") {
    messageId = await insertCommunicationMessage(env.DB, {
      conversationId: conversation.id,
      senderType: "staff",
      channel: "portal",
      sourceLanguage: "en",
      sourceText: englishText,
      targetLanguage: "en",
      targetText: englishText,
      translationStatus: "not_required",
      deliveryStatus: "draft",
    });
  } else {
    messageId = await insertCommunicationMessage(env.DB, {
      conversationId: conversation.id,
      senderType: "staff",
      channel: "portal",
      sourceLanguage: "en",
      sourceText: englishText,
      targetLanguage: target,
      translationStatus: "pending",
      deliveryStatus: "draft",
    });
    const result = await translateFromEnglish(env, englishText, target);
    await updateMessageTranslation(env.DB, {
      id: messageId,
      targetText: result.text,
      translationStatus: result.status,
      translationProvider: result.provider,
    });
  }

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

// Step 2: staff explicitly confirms send. For the portal channel, "sent"
// means persisted and now visible to the client in their portal — there is
// no external service call here (Resend is never used for portal
// messages), so unlike the enquiry-email path there is no realistic
// external failure mode to model; a genuine database error surfaces as the
// route's normal 500, the same as any other unexpected failure in this file.
async function sendPortalReply(request, env, staff, applicationId, messageId) {
  const application = await env.DB.prepare(
    `SELECT a.*, c.email, c.full_name, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?`
  )
    .bind(applicationId)
    .first();
  if (!application) return notFound();
  const message = await getMessageById(env.DB, messageId);
  if (!message || message.sender_type !== "staff") return notFound();
  if (!["ready", "not_required"].includes(message.translation_status)) {
    return new Response("This reply has not been translated yet", { status: 400 });
  }
  if (message.delivery_status === "sent") {
    return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
  }

  await updateMessageDeliveryStatus(env.DB, { id: messageId, deliveryStatus: "sent" });
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "sent_portal_reply", targetTable: "communication_messages", targetId: messageId });

  // Same generic "you have a new message, sign in to view" notification
  // already used by the legacy messaging path — reused unchanged, and
  // fired exactly once per actual send (the old plain-message route this
  // replaces is removed, so there is no second path that could double it).
  try {
    await sendClientMessageNotification(env, { to: application.email, applicationReference: application.reference, lang: application.preferred_communication_language });
  } catch (err) {
    console.error("Portal message notification email failed:", err.message);
  }

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

const MESSAGE_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024; // 15MB, same limit as every other upload in this schema

// Directive section 9: secure document attachments, staff side. Attaches a
// file to staff's own draft/sent reply in this application's conversation.
// Plain server-rendered <form enctype="multipart/form-data">, the SAME
// convention staffCheckout.js's QR-image upload already uses (request.
// formData() -> a File with its own .arrayBuffer()/.size/.type) -- not the
// Client Portal's separate raw-bytes-plus-X-Filename-header convention
// (messages.js's handleUploadMessageAttachment), which only makes sense for
// a JS-driven fetch() upload, not a plain HTML form post. Downloading it
// back reuses the EXISTING downloadDocument route unchanged (the
// attachment is just another `documents` row, same as a client upload or a
// generated PDF), so no new staff download route is needed for this half.
async function uploadStaffMessageAttachment(request, env, staff, applicationId, messageId) {
  const application = await env.DB.prepare("SELECT * FROM applications WHERE id = ?").bind(applicationId).first();
  if (!application) return notFound();

  const message = await getMessageById(env.DB, messageId);
  if (!message) return notFound();
  if (message.sender_type !== "staff") return new Response("Cannot attach a file to a client message", { status: 403 });
  const conversation = await getConversationByApplicationId(env.DB, applicationId);
  if (!conversation || message.conversation_id !== conversation.id) return notFound();

  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
    return new Response("A file is required", { status: 400 });
  }
  if (file.size > MESSAGE_ATTACHMENT_MAX_BYTES) return new Response("File too large (15MB limit)", { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = sniffContentType(bytes);
  if (!contentType) return new Response("Unsupported file type — PDF, JPEG, PNG or WebP only", { status: 415 });
  const filename = sanitiseFilename(file.name || "attachment");

  const key = documentKey(application.client_id, applicationId);
  await env.CLIENT_FILES.put(key, bytes, { httpMetadata: { contentType } });
  const id = newId();
  await env.DB.prepare(
    `INSERT INTO documents (id, application_id, client_id, r2_key, original_filename, content_type, size_bytes, uploaded_by, kind, communication_message_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'staff', 'message_attachment', ?)`
  )
    .bind(id, applicationId, application.client_id, key, filename, contentType, bytes.byteLength, messageId)
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "attached_file_to_portal_reply", targetTable: "documents", targetId: id });

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function updateEnquiryPriority(request, env, staff, id) {
  const form = await request.formData();
  const priority = String(form.get("priority") || "");
  if (!PRIORITY_OPTIONS.includes(priority)) return new Response("Invalid priority", { status: 400 });

  const enquiry = await env.DB.prepare("SELECT id FROM enquiries WHERE id = ?").bind(id).first();
  if (!enquiry) return notFound();

  await env.DB.prepare("UPDATE enquiries SET priority = ? WHERE id = ?").bind(priority, id).run();
  await logAudit(env.DB, {
    actorType: "staff",
    actorIdOrEmail: staff.email,
    action: "updated_priority",
    targetTable: "enquiries",
    targetId: id,
    metadata: JSON.stringify({ priority }),
  });

  return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/${id}`, 303);
}

async function archiveEnquiry(request, env, staff, id) {
  const enquiry = await env.DB.prepare("SELECT id FROM enquiries WHERE id = ?").bind(id).first();
  if (!enquiry) return notFound();

  await env.DB.prepare("UPDATE enquiries SET archived_at = datetime('now') WHERE id = ? AND archived_at IS NULL")
    .bind(id)
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "archived_enquiry", targetTable: "enquiries", targetId: id });

  return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/`, 303);
}

async function restoreEnquiry(request, env, staff, id) {
  const enquiry = await env.DB.prepare("SELECT id FROM enquiries WHERE id = ?").bind(id).first();
  if (!enquiry) return notFound();

  await env.DB.prepare("UPDATE enquiries SET archived_at = NULL WHERE id = ? AND archived_at IS NOT NULL")
    .bind(id)
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "restored_enquiry", targetTable: "enquiries", targetId: id });

  return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/archived/`, 303);
}

// Deliberately more restrictive than archive: admin role only, must already
// be archived (an extra deliberate step, not a one-click action from the
// busy Active list), and rejected outright if any application was ever
// created from this enquiry — applications.enquiry_id has no ON DELETE
// clause in the schema, so deleting a referenced enquiry risks either a
// foreign-key failure or an orphaned reference, neither acceptable.
async function deleteEnquiry(request, env, staff, id) {
  if (staff.role !== "admin") {
    return new Response("Permanent deletion requires administrator authorization.", { status: 403 });
  }

  const enquiry = await env.DB.prepare("SELECT id, reference, service_slug, created_at, archived_at FROM enquiries WHERE id = ?").bind(id).first();
  if (!enquiry) return notFound();

  if (!enquiry.archived_at) {
    return new Response("Archive this enquiry before deleting it.", { status: 400 });
  }

  const linkedApplication = await env.DB.prepare("SELECT id FROM applications WHERE enquiry_id = ? LIMIT 1").bind(id).first();
  if (linkedApplication) {
    return new Response(
      "This enquiry has been converted to an application and cannot be permanently deleted. Archive it instead.",
      { status: 400 }
    );
  }

  // Logged before deletion, so the audit trail still shows who deleted what
  // and when even though the enquiry row itself is about to be gone. The
  // metadata snapshot is deliberately limited to non-PII fields — never
  // full_name, email, phone, nationality, location, language, or
  // description, since the whole point of the deletion is to remove those.
  await logAudit(env.DB, {
    actorType: "staff",
    actorIdOrEmail: staff.email,
    action: "permanently_deleted_enquiry",
    targetTable: "enquiries",
    targetId: id,
    metadata: JSON.stringify({
      reference: enquiry.reference,
      service_slug: enquiry.service_slug,
      created_at: enquiry.created_at,
    }),
  });
  await env.DB.prepare("DELETE FROM enquiries WHERE id = ?").bind(id).run();

  return Response.redirect(`${new URL(request.url).origin}/staff/enquiries/archived/`, 303);
}

async function convertEnquiry(request, env, staff, id) {
  const enquiry = await env.DB.prepare("SELECT * FROM enquiries WHERE id = ?").bind(id).first();
  if (!enquiry) return notFound();

  let client = await getClientByEmail(env.DB, enquiry.email);
  let isNewClient = false;
  // Phase 3.1: 'phone_call' has no equivalent among the currently active
  // durable channels and is deliberately never carried over; only
  // 'email'/'portal' map onto ACTIVE_COMMUNICATION_CHANNELS.
  const carryOverChannel = ACTIVE_COMMUNICATION_CHANNELS.includes(enquiry.preferred_contact_method)
    ? enquiry.preferred_contact_method
    : null;

  if (!client) {
    // enquiry.mobile_e164 was already normalized at submission time using
    // the visitor's own selected country (see routes/enquiries.js) —
    // nothing to re-parse or guess here.
    client = await createClient(env.DB, {
      fullName: enquiry.full_name,
      email: enquiry.email,
      phone: enquiry.phone,
      nationality: enquiry.nationality,
      mobileE164: enquiry.mobile_e164,
      preferredCommunicationChannel: carryOverChannel,
    });
    isNewClient = true;
  } else {
    // Existing client: never overwrite a durable preference that's already
    // set, whichever field it is.
    const updates = [];
    const binds = [];
    if (enquiry.mobile_e164 && !client.mobile_e164) {
      updates.push("mobile_e164 = ?");
      binds.push(enquiry.mobile_e164);
    }
    if (carryOverChannel && !client.preferred_communication_channel) {
      updates.push("preferred_communication_channel = ?");
      binds.push(carryOverChannel);
    }
    if (updates.length) {
      binds.push(client.id);
      await env.DB.prepare(`UPDATE clients SET ${updates.join(", ")} WHERE id = ?`).bind(...binds).run();
    }
  }

  const applicationId = newId();
  const reference = await insertUniqueReference(env.DB, "applications");
  await env.DB.prepare(
    "INSERT INTO applications (id, reference, client_id, service_slug, enquiry_id) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(applicationId, reference, client.id, enquiry.service_slug, enquiry.id)
    .run();

  await env.DB.prepare(
    "INSERT INTO application_status_history (id, application_id, status, changed_by_staff_email) VALUES (?, ?, 'enquiry_received', ?)"
  )
    .bind(newId(), applicationId, staff.email)
    .run();

  await env.DB.prepare("UPDATE enquiries SET status = 'converted' WHERE id = ?").bind(enquiry.id).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "converted_enquiry", targetTable: "applications", targetId: applicationId });

  // Multilingual communications (Phase 1): the conversation created at
  // enquiry time continues — never a new one — now linked to the resulting
  // client/application. The client's durable preference is backfilled only
  // if they don't already have one (a returning client's existing stated
  // preference is never overwritten by whatever this particular enquiry said).
  const conversation = await getConversationByEnquiryId(env.DB, enquiry.id);
  if (conversation) {
    await linkConversationToClient(env.DB, { conversationId: conversation.id, clientId: client.id, applicationId });
    if (!client.preferred_communication_language && conversation.preferred_language) {
      await env.DB.prepare("UPDATE clients SET preferred_communication_language = ? WHERE id = ?")
        .bind(conversation.preferred_language, client.id)
        .run();
    }
  }

  if (isNewClient) {
    // Welcome email doubles as the client's first magic link.
    const rawToken = newToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await env.DB.prepare("INSERT INTO auth_tokens (id, client_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
      .bind(newId(), client.id, tokenHash, expiresAt)
      .run();
    try {
      await sendMagicLink(env, { to: client.email, url: `${env.PUBLIC_SITE_URL}/portal/verify/?token=${rawToken}`, lang: client.preferred_communication_language });
    } catch (err) {
      console.error("Welcome email failed:", err.message);
    }
  }

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function listApplications(env, staff) {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.reference, a.service_slug, a.status, a.created_at, c.full_name, c.email
     FROM applications a JOIN clients c ON c.id = a.client_id
     ORDER BY a.updated_at DESC LIMIT 100`
  ).all();

  const rows = results
    .map(
      (a) => `<tr>
        <td><a class="ref" href="/staff/applications/${a.id}">${escapeHtml(a.reference)}</a></td>
        <td>${escapeHtml(a.full_name)}</td>
        <td>${escapeHtml(a.service_slug)}</td>
        <td><span class="status">${escapeHtml(a.status)}</span></td>
        <td class="muted">${escapeHtml(a.created_at)}</td>
      </tr>`
    )
    .join("");

  return staffPage(
    "Applications",
    `<h1>Applications</h1>
     <table>
       <tr><th>Reference</th><th>Client</th><th>Service</th><th>Status</th><th>Opened</th></tr>
       ${rows || '<tr><td colspan="5" class="muted">No applications yet.</td></tr>'}
     </table>`,
    staff.email
  );
}

// Staff correcting a client's communication preferences — language,
// channel, and the normalized mobile number. This never touches the
// client's existing free-form `phone` field, and never creates or changes
// any consent row (that's the separate, explicit recordClientConsent
// action below).
async function updateClientCommunicationPreferences(request, env, staff, applicationId) {
  const application = await env.DB.prepare("SELECT client_id FROM applications WHERE id = ?").bind(applicationId).first();
  if (!application) return notFound();

  const form = await request.formData();
  const client = await env.DB.prepare("SELECT * FROM clients WHERE id = ?").bind(application.client_id).first();
  if (!client) return notFound();

  const languageValue = String(form.get("preferredCommunicationLanguage") || "").trim();
  if (languageValue && !CANONICAL_LANGUAGES.includes(languageValue) && languageValue !== "other") {
    return new Response("Invalid preferred communication language", { status: 400 });
  }
  const preferredCommunicationLanguage = languageValue || null;

  const channelValue = String(form.get("preferredCommunicationChannel") || "").trim();
  // Only a genuinely NEW selection is restricted to the active set — see
  // the matching note in profile.js (Phase 3.1 correction, Section 37).
  if (channelValue && channelValue !== client.preferred_communication_channel && !ACTIVE_COMMUNICATION_CHANNELS.includes(channelValue)) {
    return new Response("Invalid preferred communication channel", { status: 400 });
  }
  const preferredCommunicationChannel = channelValue || null;

  let mobileE164 = client.mobile_e164;
  const rawMobile = String(form.get("mobileNumber") || "").trim();
  if (!rawMobile) {
    mobileE164 = null;
  } else {
    const country = String(form.get("mobileCountry") || "").trim().toUpperCase() || null;
    if (country && !isSupportedMobileCountry(country)) {
      return new Response("Unsupported mobile number country", { status: 400 });
    }
    const result = normalizePhoneNumber(rawMobile, country);
    if (!result.valid) {
      return new Response("Could not recognize that as a valid mobile number. Select a country, or enter it in full international format (e.g. +639171234567).", { status: 400 });
    }
    mobileE164 = result.e164;
  }

  await env.DB.prepare(
    `UPDATE clients SET preferred_communication_language = ?, preferred_communication_channel = ?, mobile_e164 = ?
     WHERE id = ?`
  )
    .bind(preferredCommunicationLanguage, preferredCommunicationChannel, mobileE164, client.id)
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "updated_communication_preferences", targetTable: "clients", targetId: client.id });

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

// Staff explicitly recording that a client granted or revoked consent for
// an external channel outside the portal (e.g. over the phone, in person).
// This is a deliberate, separate action from updateClientCommunicationPreferences
// above — it never runs implicitly, and the source is always 'staff_recorded',
// never defaulted to 'granted'.
async function recordClientConsent(request, env, staff, applicationId) {
  const application = await env.DB.prepare("SELECT client_id FROM applications WHERE id = ?").bind(applicationId).first();
  if (!application) return notFound();

  const form = await request.formData();
  const channel = String(form.get("channel") || "").trim();
  const status = String(form.get("status") || "").trim();
  if (!isValidConsentChannel(channel)) return new Response("Invalid consent channel", { status: 400 });
  if (!isValidConsentStatus(status)) return new Response("Invalid consent status", { status: 400 });

  await setClientConsent(env.DB, { clientId: application.client_id, channel, status, source: "staff_recorded" });
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: `staff_recorded_consent_${status}`, targetTable: "client_channel_consents", targetId: application.client_id });

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

// Renders one application_status_history row for staff. A published row
// (client_visible = 1) is purely informational — status changes are never
// re-editable. A draft row (client_visible = 0) is the other half of the
// gated Translate & Preview flow in updateStatus/publishStatusUpdate
// above: staff sees the English note plus whatever the translation
// attempt produced, and only from here can they Confirm (publish) or
// Retry — nothing here is client-visible yet.
function renderStatusHistoryItem(basePath, row) {
  const statusText = escapeHtml(String(row.status).replace(/_/g, " "));

  if (row.client_visible) {
    let noteBlock = "";
    if (row.note) {
      noteBlock = `<p>${escapeHtml(row.note)}</p>`;
      if (row.note_translation_status === "ready" && row.note_translated) {
        const targetLabel = LANGUAGE_LABELS[row.note_target_language] || escapeHtml(row.note_target_language);
        noteBlock += `<p class="muted">Sent to client in ${escapeHtml(targetLabel)}: ${escapeHtml(row.note_translated)}</p>`;
      }
    }
    return `<div class="card">
      <p class="muted">${statusText} · ${escapeHtml(row.changed_at)}${row.changed_by_staff_email ? ` · ${escapeHtml(row.changed_by_staff_email)}` : ""}</p>
      ${noteBlock}
    </div>`;
  }

  const targetLabel = LANGUAGE_LABELS[row.note_target_language] || escapeHtml(row.note_target_language || "");
  let translationBlock;
  if (row.note_translation_status === "ready") {
    translationBlock = `<p><strong>Client-language preview (${targetLabel})</strong></p><p>${escapeHtml(row.note_translated)}</p>
      <form method="POST" action="${basePath}/status/${row.id}/publish"><button type="submit">Confirm &amp; Update Status</button></form>`;
  } else if (row.note_translation_status === "failed") {
    translationBlock = `<p class="muted">Translation unavailable.</p>
      <form method="POST" action="${basePath}/status/${row.id}/retry-translation"><button class="secondary" type="submit">Retry translation</button></form>`;
  } else {
    translationBlock = `<p class="muted">Translation in progress.</p>`;
  }
  return `<div class="card">
    <p class="muted">Pending status update (not yet visible to client) · proposed status: <strong>${statusText}</strong></p>
    <p><strong>English note</strong></p><p>${escapeHtml(row.note)}</p>
    ${translationBlock}
  </div>`;
}

// A draft (client_visible = 0) document request, mirroring the shape
// above: English original always shown, plus whatever the translation
// attempt produced, plus Request Document (publish) or Retry.
function renderDraftDocumentRequest(basePath, dr) {
  const targetLabel = LANGUAGE_LABELS[dr.label_target_language] || escapeHtml(dr.label_target_language || "");
  let translationBlock;
  if (dr.label_translation_status === "ready") {
    translationBlock = `<p><strong>Client-language preview (${targetLabel})</strong></p><p>${escapeHtml(dr.label_translated)}</p>
      <form method="POST" action="${basePath}/documents/${dr.id}/publish"><button type="submit">Request Document</button></form>`;
  } else if (dr.label_translation_status === "failed") {
    translationBlock = `<p class="muted">Translation unavailable.</p>
      <form method="POST" action="${basePath}/documents/${dr.id}/retry-translation"><button class="secondary" type="submit">Retry translation</button></form>`;
  } else {
    translationBlock = `<p class="muted">Translation in progress.</p>`;
  }
  return `<div class="card">
    <p class="muted">Pending document request (not yet visible to client)</p>
    <p><strong>English original</strong></p><p>${escapeHtml(dr.label)}</p>
    ${translationBlock}
  </div>`;
}

// A draft (client_visible = 0) payment request. amount_php is always shown
// as-is (structured data, never translated) alongside the translatable
// description's English original + preview/failure.
function renderDraftPaymentRequest(basePath, p) {
  const targetLabel = LANGUAGE_LABELS[p.description_target_language] || escapeHtml(p.description_target_language || "");
  let translationBlock;
  if (p.description_translation_status === "ready") {
    translationBlock = `<p><strong>Client-language preview (${targetLabel})</strong></p><p>${escapeHtml(p.description_translated)}</p>
      <form method="POST" action="${basePath}/payments/${p.id}/publish"><button type="submit">Create Payment Request</button></form>`;
  } else if (p.description_translation_status === "failed") {
    translationBlock = `<p class="muted">Translation unavailable.</p>
      <form method="POST" action="${basePath}/payments/${p.id}/retry-translation"><button class="secondary" type="submit">Retry translation</button></form>`;
  } else {
    translationBlock = `<p class="muted">Translation in progress.</p>`;
  }
  return `<div class="card">
    <p class="muted">Pending payment request (not yet visible to client) · Amount: PHP ${p.amount_php.toFixed(2)}</p>
    <p><strong>English description</strong></p><p>${escapeHtml(p.description)}</p>
    ${translationBlock}
  </div>`;
}

async function viewApplication(env, staff, id) {
  const application = await env.DB.prepare(
    `SELECT a.*, c.full_name, c.email FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?`
  )
    .bind(id)
    .first();
  if (!application) return notFound();

  const conversation = await getConversationByApplicationId(env.DB, id);
  const [{ results: docRequests }, { results: documents }, timeline, { results: payments }, client, consents, { results: statusHistory }] = await Promise.all([
    env.DB.prepare("SELECT * FROM document_requests WHERE application_id = ? ORDER BY created_at DESC").bind(id).all(),
    env.DB.prepare("SELECT * FROM documents WHERE application_id = ? ORDER BY created_at DESC").bind(id).all(),
    getMergedTimeline(env.DB, { applicationId: id, conversationId: conversation ? conversation.id : null }),
    env.DB.prepare("SELECT * FROM payment_requests WHERE application_id = ? ORDER BY created_at DESC").bind(id).all(),
    env.DB.prepare("SELECT * FROM clients WHERE id = ?").bind(application.client_id).first(),
    getConsentStatusMap(env.DB, application.client_id),
    env.DB.prepare("SELECT * FROM application_status_history WHERE application_id = ? ORDER BY changed_at DESC").bind(id).all(),
  ]);

  const statusOptionsHtml = STATUS_OPTIONS.map(
    (s) => `<option value="${s}" ${s === application.status ? "selected" : ""}>${s.replace(/_/g, " ")}</option>`
  ).join("");

  const publishedDocRequests = docRequests.filter((dr) => dr.client_visible);
  const draftDocRequests = docRequests.filter((dr) => !dr.client_visible);

  const docRequestRows = publishedDocRequests
    .map((dr) => {
      const matchingDoc = documents.find((d) => d.document_request_id === dr.id);
      if (dr.kind === "photo") {
        // application photograph: reviewed and prepared on its own page
        return `<tr data-photo-row="${dr.id}">
        <td>📷 ${escapeHtml(dr.label)}${dr.customer_choice === "later" ? ' <span class="muted">(customer will provide later)</span>' : ""}</td>
        <td><span class="status">${escapeHtml(dr.status)}</span></td>
        <td>${matchingDoc ? escapeHtml(matchingDoc.original_filename) : '<span class="muted">Not uploaded</span>'}</td>
        <td><a href="/staff/applications/${id}/photos/${dr.id}">Review &amp; prepare photograph</a></td>
      </tr>`;
      }
      return `<tr>
        <td>${escapeHtml(dr.label)}</td>
        <td><span class="status">${escapeHtml(dr.status)}</span></td>
        <td>${matchingDoc ? `<a href="/staff/applications/${id}/documents/${matchingDoc.id}/download">${escapeHtml(matchingDoc.original_filename)}</a>` : '<span class="muted">Not uploaded</span>'}</td>
        <td>${matchingDoc ? `<form method="POST" action="/staff/applications/${id}/documents/${dr.id}/status" style="display:inline"><input type="hidden" name="status" value="received"><button class="secondary" type="submit">Mark received</button></form>
             <form method="POST" action="/staff/applications/${id}/documents/${dr.id}/status" style="display:inline"><input type="hidden" name="status" value="rejected"><button class="secondary" type="submit">Reject</button></form>` : ""}</td>
      </tr>`;
    })
    .join("");
  const draftDocRequestHtml = draftDocRequests.map((dr) => renderDraftDocumentRequest(`/staff/applications/${id}`, dr)).join("");

  const otherDocs = documents.filter((d) => !d.document_request_id);
  const otherDocRows = otherDocs
    .map((d) => `<tr><td colspan="3"><a href="/staff/applications/${id}/documents/${d.id}/download">${escapeHtml(d.original_filename)}</a> <span class="muted">(${escapeHtml(d.uploaded_by)})</span></td></tr>`)
    .join("");

  const basePath = `/staff/applications/${id}`;
  const messageRows = timeline.map((item) => renderTimelineItem(basePath, item)).join("") || '<p class="muted">No messages yet.</p>';
  const preferredLabel = client && client.preferred_communication_language
    ? LANGUAGE_LABELS[client.preferred_communication_language] || escapeHtml(client.preferred_communication_language)
    : conversation && conversation.preferred_language
      ? LANGUAGE_LABELS[conversation.preferred_language] || escapeHtml(conversation.preferred_language)
      : "Not specified";

  const languageOptionsHtml = [...CANONICAL_LANGUAGES, "other"]
    .map((code) => `<option value="${code}" ${client && client.preferred_communication_language === code ? "selected" : ""}>${escapeHtml(LANGUAGE_LABELS[code] || code)}</option>`)
    .join("");
  // Phase 3.1 correction: only Email/Client Portal are offered as new
  // active-channel selections, but an existing client may already have an
  // inactive value on file from before this correction — represented
  // honestly as an extra, still-selected option rather than silently
  // showing no selection or a different channel as selected.
  const currentChannel = client && client.preferred_communication_channel;
  const channelOptionsHtml = ACTIVE_COMMUNICATION_CHANNELS
    .map((c) => `<option value="${c}" ${currentChannel === c ? "selected" : ""}>${escapeHtml(c)}</option>`)
    .join("") + (currentChannel && !ACTIVE_COMMUNICATION_CHANNELS.includes(currentChannel)
    ? `<option value="${escapeHtml(currentChannel)}" selected>${escapeHtml(currentChannel)} (not currently active)</option>`
    : "");
  const countryOptionsHtml = SUPPORTED_MOBILE_COUNTRIES.map((c) => `<option value="${c}">${c}</option>`).join("");
  const consentChannelOptionsHtml = CONSENT_CHANNELS.map((c) => `<option value="${c}">${escapeHtml(c)}</option>`).join("");
  const consentRows = CONSENT_CHANNELS
    .map((c) => `<tr><td>${escapeHtml(c)}</td><td>${consents[c] ? `<span class="status">${escapeHtml(consents[c])}</span>` : '<span class="muted">Not recorded</span>'}</td></tr>`)
    .join("");

  const publishedPayments = payments.filter((p) => p.client_visible);
  const draftPayments = payments.filter((p) => !p.client_visible);

  const paymentRows = publishedPayments
    .map(
      (p) => `<tr>
        <td>PHP ${p.amount_php.toFixed(2)}</td>
        <td>${escapeHtml(p.description)}</td>
        <td><span class="status">${escapeHtml(p.status)}</span></td>
        <td>${p.status === "submitted" ? `<a href="/staff/applications/${id}/payments/${p.id}/proof">View proof</a>` : ""}</td>
        <td>${p.status !== "paid" ? `<form method="POST" action="/staff/applications/${id}/payments/${p.id}/mark-paid">${paymentReceiptFieldsHtml(p.amount_php)}<button type="submit">Mark paid</button></form>` : `<span class="muted">Verified by ${escapeHtml(p.verified_by_staff_email || "")}</span>${receiptSummaryHtml(p)}`}</td>
      </tr>`
    )
    .join("");
  const draftPaymentHtml = draftPayments.map((p) => renderDraftPaymentRequest(`/staff/applications/${id}`, p)).join("");
  const statusHistoryHtml = statusHistory.map((row) => renderStatusHistoryItem(`/staff/applications/${id}`, row)).join("") || '<p class="muted">No status history yet.</p>';
  const biFormsCardHtml = await renderBiFormsCard(env, id);

  return staffPage(
    `Application ${application.reference}`,
    `<h1>Application ${escapeHtml(application.reference)}</h1>
     <div class="card">
       <p><strong>${escapeHtml(application.full_name)}</strong> &lt;${escapeHtml(application.email)}&gt;</p>
       <p><strong>Service:</strong> ${escapeHtml(application.service_slug)} &nbsp; <strong>Status:</strong> <span class="status">${escapeHtml(application.status)}</span></p>
       <form method="POST" action="/staff/applications/${id}/status">
         <label for="status">Update status</label>
         <select name="status" id="status">${statusOptionsHtml}</select>
         <label for="note">Note (client-visible)</label>
         <textarea name="note" id="note" rows="2" placeholder="Optional note shown to the client with this status change"></textarea>
         <button type="submit">Update status</button>
       </form>
     </div>

     <div class="card">
       <h2>Status History</h2>
       ${statusHistoryHtml}
     </div>

     ${biFormsCardHtml}

     <div class="card">
       <h2>Communication Preferences</h2>
       <p><strong>Language:</strong> ${escapeHtml(preferredLabel)}</p>
       <p><strong>Preferred contact:</strong> ${client && client.preferred_communication_channel ? escapeHtml(client.preferred_communication_channel) : "Not specified"}</p>
       <p><strong>Mobile:</strong> ${client && client.mobile_e164 ? escapeHtml(client.mobile_e164) : "Not provided"}</p>

       <details>
         <summary>Edit preferences</summary>
         <form method="POST" action="/staff/applications/${id}/communication">
           <label for="preferredCommunicationLanguage">Preferred language</label>
           <select name="preferredCommunicationLanguage" id="preferredCommunicationLanguage">
             <option value="">Not specified</option>
             ${languageOptionsHtml}
           </select>
           <label for="preferredCommunicationChannel">Preferred channel</label>
           <select name="preferredCommunicationChannel" id="preferredCommunicationChannel">
             <option value="">Not specified</option>
             ${channelOptionsHtml}
           </select>
           <label for="mobileNumber">Mobile number</label>
           <input type="text" name="mobileNumber" id="mobileNumber" value="${client && client.mobile_e164 ? escapeHtml(client.mobile_e164) : ""}" placeholder="e.g. +639171234567">
           <label for="mobileCountry">Country (only needed if not entering full international format)</label>
           <select name="mobileCountry" id="mobileCountry">
             <option value="">Select if needed</option>
             ${countryOptionsHtml}
           </select>
           <button type="submit">Save communication preferences</button>
         </form>
       </details>

       <details>
         <summary>Manage channel permissions</summary>
         <table>
           <tr><th>Channel</th><th>Consent status</th></tr>
           ${consentRows}
         </table>
         <div class="card">
           <h3>Record consent obtained outside the portal</h3>
           <p class="muted">Only use this if the client has genuinely agreed, outside the client portal, to be contacted through this channel. This action never defaults to granted.</p>
           <form method="POST" action="/staff/applications/${id}/communication/consent">
             <label for="consentChannel">Channel</label>
             <select name="channel" id="consentChannel">${consentChannelOptionsHtml}</select>
             <label for="consentStatus">Action</label>
             <select name="status" id="consentStatus">
               <option value="granted">Record granted</option>
               <option value="revoked">Record revoked</option>
             </select>
             <button type="submit">Save</button>
           </form>
         </div>
       </details>
     </div>

     <div class="card">
       <h2>Documents</h2>
       <table>
         <tr><th>Requested</th><th>Status</th><th>File</th><th>Action</th></tr>
         ${docRequestRows || '<tr><td colspan="4" class="muted">No documents requested yet.</td></tr>'}
         ${otherDocRows}
       </table>
       ${draftDocRequestHtml}
       <form method="POST" action="/staff/applications/${id}/documents/request">
         <label for="label">Request a document</label>
         <input type="text" name="label" id="label" placeholder="e.g. Passport bio page" required>
         <button type="submit">Request document</button>
       </form>
       <form method="POST" action="/staff/applications/${id}/photos/request" data-request-photo>
         <button type="submit" class="secondary">Request a 2 × 2 ID photograph (FIS prepares and prints it)</button>
       </form>
     </div>

     <div class="card">
       <h2>Messages</h2>
       <p class="muted">Preferred communication language: <strong>${escapeHtml(preferredLabel)}</strong></p>
       ${messageRows}
       <div class="card">
         <h3>Write a reply</h3>
         <p class="muted">Write in English. You will preview the translated version before anything is sent.</p>
         <form method="POST" action="/staff/applications/${id}/reply/translate">
           <label for="englishText">English reply</label>
           <textarea name="englishText" id="englishText" rows="3" required></textarea>
           <button type="submit">Translate &amp; Preview</button>
         </form>
       </div>
     </div>

     <div class="card">
       <h2>Payments</h2>
       <table>
         <tr><th>Amount</th><th>Description</th><th>Status</th><th>Proof</th><th>Action</th></tr>
         ${paymentRows || '<tr><td colspan="5" class="muted">No payment requests yet.</td></tr>'}
       </table>
       ${draftPaymentHtml}
       <form method="POST" action="/staff/applications/${id}/payments">
         <label for="amount">Amount due (PHP)</label>
         <input type="number" step="0.01" min="0" name="amount" id="amount" required>
         <label for="description">Description</label>
         <input type="text" name="description" id="description" placeholder="e.g. ACR I-Card processing fee" required>
         <p class="muted">The client sees the single, standard FIS QR Ph code automatically once it's configured in R2. No per-request upload needed.</p>
         <button type="submit">Create payment request</button>
       </form>
     </div>`,
    staff.email
  );
}

// A client-visible note is arbitrary staff prose. Its publication mode is
// resolved via resolveClientCommunicationLanguage/resolvePublicationMode
// (Phase 3.1 correction — see lib/languageResolution.js):
//   - ENGLISH or no note at all: applies immediately in one step, exactly
//     as before — the common case is unaffected, and no AI call is ever
//     made merely to publish a structured status with no custom note.
//   - SUPPORTED_TRANSLATION: creates an application_status_history row
//     with client_visible = 0 (never returned by the client-facing API,
//     which filters on client_visible = 1) and attempts translation
//     immediately. Nothing about the application's actual status changes,
//     and nothing becomes client-visible, until staff explicitly confirms
//     via publishStatusUpdate below. A second Translate & Preview before
//     the first is confirmed replaces the still-pending draft rather than
//     accumulating abandoned ones.
//   - MISSING or UNSUPPORTED: the ENTIRE action is blocked — neither the
//     note nor the structured status itself is applied — until staff
//     either removes the note or resolves the client's communication
//     language. NULL/'other' must never fall through to an English
//     publish merely because no non-English target exists.
async function updateStatus(request, env, staff, id) {
  const form = await request.formData();
  const status = String(form.get("status") || "");
  const note = String(form.get("note") || "").trim().slice(0, 1000) || null;
  if (!STATUS_OPTIONS.includes(status)) return new Response("Invalid status", { status: 400 });

  const client = await env.DB.prepare(
    "SELECT c.id AS client_id, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
  )
    .bind(id)
    .first();
  if (!client) return notFound();

  if (note) {
    const resolved = await resolveClientCommunicationLanguage(env.DB, {
      client: { id: client.client_id, preferred_communication_language: client.preferred_communication_language },
      applicationId: id,
    });
    const mode = resolvePublicationMode(resolved.language);

    if (mode === LANGUAGE_MODE.MISSING || mode === LANGUAGE_MODE.UNSUPPORTED) {
      return new Response(blockedPublicationMessage(mode), { status: 400 });
    }

    if (mode === LANGUAGE_MODE.SUPPORTED_TRANSLATION) {
      await env.DB.prepare("DELETE FROM application_status_history WHERE application_id = ? AND client_visible = 0")
        .bind(id)
        .run();
      const result = await translateFromEnglish(env, note, resolved.language);
      await env.DB.prepare(
        `INSERT INTO application_status_history
          (id, application_id, status, note, client_visible, changed_by_staff_email, note_translated, note_target_language, note_translation_status)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`
      )
        .bind(newId(), id, status, note, staff.email, result.text, resolved.language, result.status)
        .run();
      return Response.redirect(`${new URL(request.url).origin}/staff/applications/${id}`, 303);
    }
    // mode === ENGLISH falls through to the single-step publish below.
  }

  await env.DB.prepare("UPDATE applications SET status = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(status, id)
    .run();
  await env.DB.prepare(
    "INSERT INTO application_status_history (id, application_id, status, note, client_visible, changed_by_staff_email, note_translation_status) VALUES (?, ?, ?, ?, 1, ?, ?)"
  )
    .bind(newId(), id, status, note, staff.email, note ? "not_required" : null)
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "updated_status", targetTable: "applications", targetId: id });
  await notifyStatusUpdate(env, id, status);

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${id}`, 303);
}

async function notifyStatusUpdate(env, applicationId, status) {
  const application = await env.DB.prepare(
    "SELECT a.reference, c.full_name, c.email, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
  )
    .bind(applicationId)
    .first();
  if (!application) return;
  try {
    await sendApplicationStatusUpdate(env, {
      to: application.email,
      fullName: application.full_name,
      applicationReference: application.reference,
      status,
      lang: application.preferred_communication_language,
    });
  } catch (err) {
    console.error("Status update email failed:", err.message);
  }
}

// Step 2 of the gated status-update flow: staff explicitly confirms a
// translated (or translation-failed-but-now-ready... no: only ready/
// not_required) draft. Only now does applications.status actually change
// and only now does the history row become client_visible.
async function publishStatusUpdate(request, env, staff, applicationId, historyId) {
  const draft = await env.DB.prepare(
    "SELECT * FROM application_status_history WHERE id = ? AND application_id = ? AND client_visible = 0"
  )
    .bind(historyId, applicationId)
    .first();
  if (!draft) return notFound();
  if (!["ready", "not_required"].includes(draft.note_translation_status)) {
    return new Response("This status update has not been successfully translated yet", { status: 400 });
  }

  await env.DB.prepare("UPDATE applications SET status = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(draft.status, applicationId)
    .run();
  await env.DB.prepare("UPDATE application_status_history SET client_visible = 1 WHERE id = ?").bind(historyId).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "updated_status", targetTable: "applications", targetId: applicationId });
  await notifyStatusUpdate(env, applicationId, draft.status);

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function retryStatusTranslation(request, env, staff, applicationId, historyId) {
  const draft = await env.DB.prepare(
    "SELECT * FROM application_status_history WHERE id = ? AND application_id = ? AND client_visible = 0"
  )
    .bind(historyId, applicationId)
    .first();
  if (!draft) return notFound();

  const result = await translateFromEnglish(env, draft.note, draft.note_target_language);
  await env.DB.prepare(
    "UPDATE application_status_history SET note_translated = ?, note_translation_status = ? WHERE id = ?"
  )
    .bind(result.text, result.status, historyId)
    .run();

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

// Same gated-publish shape as updateStatus above, applied to
// document_requests.label — the request title/instructions staff type
// (e.g. "Passport bio page") is always non-empty client-facing prose, so
// unlike a status note there is no "nothing to translate" shortcut: MISSING
// or UNSUPPORTED blocks the request outright (nothing is created), never
// falling through to an English publish. Multiple concurrent pending
// (client_visible = 0) document requests for the same application are
// fine — each is independent, unlike a single application status.
async function requestDocument(request, env, staff, applicationId) {
  const form = await request.formData();
  const label = String(form.get("label") || "").trim().slice(0, 200);
  if (!label) return new Response("Label required", { status: 400 });

  const client = await env.DB.prepare(
    "SELECT c.id AS client_id, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
  )
    .bind(applicationId)
    .first();
  if (!client) return notFound();

  const resolved = await resolveClientCommunicationLanguage(env.DB, {
    client: { id: client.client_id, preferred_communication_language: client.preferred_communication_language },
    applicationId,
  });
  const mode = resolvePublicationMode(resolved.language);

  if (mode === LANGUAGE_MODE.MISSING || mode === LANGUAGE_MODE.UNSUPPORTED) {
    return new Response(blockedPublicationMessage(mode), { status: 400 });
  }

  if (mode === LANGUAGE_MODE.SUPPORTED_TRANSLATION) {
    const result = await translateFromEnglish(env, label, resolved.language);
    await env.DB.prepare(
      `INSERT INTO document_requests
        (id, application_id, label, requested_by_staff_email, client_visible, label_translated, label_target_language, label_translation_status)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
    )
      .bind(newId(), applicationId, label, staff.email, result.text, resolved.language, result.status)
      .run();
    return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
  }

  // mode === ENGLISH
  await env.DB.prepare(
    `INSERT INTO document_requests (id, application_id, label, requested_by_staff_email, client_visible, label_translation_status)
     VALUES (?, ?, ?, ?, 1, ?)`
  )
    .bind(newId(), applicationId, label, staff.email, "not_required")
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "requested_document", targetTable: "applications", targetId: applicationId });
  await notifyDocumentRequest(env, applicationId);

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function notifyDocumentRequest(env, applicationId) {
  const application = await env.DB.prepare(
    "SELECT a.reference, c.email, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
  )
    .bind(applicationId)
    .first();
  if (!application) return;
  try {
    await sendDocumentRequestNotification(env, { to: application.email, applicationReference: application.reference, lang: application.preferred_communication_language });
  } catch (err) {
    console.error("Document request email failed:", err.message);
  }
}

async function publishDocumentRequest(request, env, staff, applicationId, documentRequestId) {
  const draft = await env.DB.prepare(
    "SELECT * FROM document_requests WHERE id = ? AND application_id = ? AND client_visible = 0"
  )
    .bind(documentRequestId, applicationId)
    .first();
  if (!draft) return notFound();
  if (!["ready", "not_required"].includes(draft.label_translation_status)) {
    return new Response("This document request has not been successfully translated yet", { status: 400 });
  }

  await env.DB.prepare("UPDATE document_requests SET client_visible = 1 WHERE id = ?").bind(documentRequestId).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "requested_document", targetTable: "applications", targetId: applicationId });
  await notifyDocumentRequest(env, applicationId);

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function retryDocumentRequestTranslation(request, env, staff, applicationId, documentRequestId) {
  const draft = await env.DB.prepare(
    "SELECT * FROM document_requests WHERE id = ? AND application_id = ? AND client_visible = 0"
  )
    .bind(documentRequestId, applicationId)
    .first();
  if (!draft) return notFound();

  const result = await translateFromEnglish(env, draft.label, draft.label_target_language);
  await env.DB.prepare(
    "UPDATE document_requests SET label_translated = ?, label_translation_status = ? WHERE id = ?"
  )
    .bind(result.text, result.status, documentRequestId)
    .run();

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function downloadDocument(env, staff, applicationId, documentId) {
  const doc = await env.DB.prepare("SELECT * FROM documents WHERE id = ? AND application_id = ?")
    .bind(documentId, applicationId)
    .first();
  if (!doc) return notFound();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "viewed_document", targetTable: "documents", targetId: documentId });
  return streamObject(env.CLIENT_FILES, doc.r2_key, doc.original_filename, doc.content_type);
}

async function updateDocumentRequestStatus(request, env, staff, applicationId, documentRequestId) {
  const form = await request.formData();
  const status = String(form.get("status") || "");
  if (!["received", "rejected"].includes(status)) return new Response("Invalid status", { status: 400 });
  await env.DB.prepare("UPDATE document_requests SET status = ?, updated_at = datetime('now') WHERE id = ? AND application_id = ?")
    .bind(status, documentRequestId, applicationId)
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "document_request_" + status, targetTable: "document_requests", targetId: documentRequestId });
  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

// amount_php is structured payment data and is NEVER passed through
// translateFromEnglish — only `description` (staff-authored prose, e.g.
// "ACR I-Card processing fee") is translatable. Same gated-publish shape
// as requestDocument above: MISSING/UNSUPPORTED blocks the request
// outright (nothing is created) rather than publishing an English
// description a non-English client may not be able to read.
async function createPaymentRequest(request, env, staff, applicationId) {
  const form = await request.formData();
  const amount = parseFloat(form.get("amount"));
  const description = String(form.get("description") || "").trim().slice(0, 300);
  if (!amount || amount <= 0 || !description) return new Response("Amount and description required", { status: 400 });

  const client = await env.DB.prepare(
    "SELECT c.id AS client_id, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
  )
    .bind(applicationId)
    .first();
  if (!client) return notFound();

  const resolved = await resolveClientCommunicationLanguage(env.DB, {
    client: { id: client.client_id, preferred_communication_language: client.preferred_communication_language },
    applicationId,
  });
  const mode = resolvePublicationMode(resolved.language);

  if (mode === LANGUAGE_MODE.MISSING || mode === LANGUAGE_MODE.UNSUPPORTED) {
    return new Response(blockedPublicationMessage(mode), { status: 400 });
  }

  const paymentId = newId();

  if (mode === LANGUAGE_MODE.SUPPORTED_TRANSLATION) {
    const result = await translateFromEnglish(env, description, resolved.language);
    await env.DB.prepare(
      `INSERT INTO payment_requests
        (id, application_id, amount_php, description, client_visible, description_translated, description_target_language, description_translation_status)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
    )
      .bind(paymentId, applicationId, amount, description, result.text, resolved.language, result.status)
      .run();
    return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
  }

  // mode === ENGLISH
  await env.DB.prepare(
    `INSERT INTO payment_requests (id, application_id, amount_php, description, client_visible, description_translation_status)
     VALUES (?, ?, ?, ?, 1, ?)`
  )
    .bind(paymentId, applicationId, amount, description, "not_required")
    .run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "created_payment_request", targetTable: "payment_requests", targetId: paymentId });
  await notifyPaymentRequest(env, applicationId, amount);

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function notifyPaymentRequest(env, applicationId, amount) {
  const application = await env.DB.prepare(
    "SELECT a.reference, c.email, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
  )
    .bind(applicationId)
    .first();
  if (!application) return;
  try {
    await sendPaymentRequestNotification(env, { to: application.email, applicationReference: application.reference, amountPhp: amount, lang: application.preferred_communication_language });
  } catch (err) {
    console.error("Payment request email failed:", err.message);
  }
}

async function publishPaymentRequest(request, env, staff, applicationId, paymentId) {
  const draft = await env.DB.prepare(
    "SELECT * FROM payment_requests WHERE id = ? AND application_id = ? AND client_visible = 0"
  )
    .bind(paymentId, applicationId)
    .first();
  if (!draft) return notFound();
  if (!["ready", "not_required"].includes(draft.description_translation_status)) {
    return new Response("This payment request has not been successfully translated yet", { status: 400 });
  }

  await env.DB.prepare("UPDATE payment_requests SET client_visible = 1 WHERE id = ?").bind(paymentId).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "created_payment_request", targetTable: "payment_requests", targetId: paymentId });
  await notifyPaymentRequest(env, applicationId, draft.amount_php);

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function retryPaymentRequestTranslation(request, env, staff, applicationId, paymentId) {
  const draft = await env.DB.prepare(
    "SELECT * FROM payment_requests WHERE id = ? AND application_id = ? AND client_visible = 0"
  )
    .bind(paymentId, applicationId)
    .first();
  if (!draft) return notFound();

  const result = await translateFromEnglish(env, draft.description, draft.description_target_language);
  await env.DB.prepare(
    "UPDATE payment_requests SET description_translated = ?, description_translation_status = ? WHERE id = ?"
  )
    .bind(result.text, result.status, paymentId)
    .run();

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function markPaymentPaid(request, env, staff, applicationId, paymentId) {
  const existing = await env.DB.prepare(
    "SELECT status, amount_php FROM payment_requests WHERE id = ? AND application_id = ?"
  )
    .bind(paymentId, applicationId)
    .first();
  if (!existing) return notFound();

  if (existing.status !== "paid") {
    const receipt = await readPaymentReceipt(await request.formData(), { db: env.DB, paymentId, expectedPhp: existing.amount_php });
    if (receipt.shortfall) return new Response(`Less than the amount due was received (PHP ${receipt.amount.toFixed(2)} of ${Number(existing.amount_php).toFixed(2)}). Create a payment request for the balance instead of marking this one paid.`, { status: 409 });
    // Deliberately the ONLY place a payment_request can become 'paid' — a
    // manual staff action, never automatic. See routes/payments.js. The
    // "status != 'paid'" guard, combined with checking meta.changes below,
    // makes a duplicate/concurrent mark-paid submission a no-op rather than
    // a second audit event or a second confirmation email.
    const result = await env.DB.prepare(
      `UPDATE payment_requests SET status = 'paid', paid_at = datetime('now'), verified_by_staff_email = ?, ${RECEIPT_UPDATE_SQL} WHERE id = ? AND application_id = ? AND status != 'paid'`
    )
      .bind(staff.email, ...receiptBinds(receipt), paymentId, applicationId)
      .run();

    if (result.meta.changes > 0) {
      await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "marked_payment_paid", targetTable: "payment_requests", targetId: paymentId, metadata: JSON.stringify({ reference: receipt.reference, receivedOn: receipt.receivedOn, amount: receipt.amount }) });

      const application = await env.DB.prepare(
        "SELECT a.reference, c.email, c.preferred_communication_language FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?"
      )
        .bind(applicationId)
        .first();
      if (application) {
        try {
          await sendPaymentConfirmation(env, {
            to: application.email,
            applicationReference: application.reference,
            amountPhp: existing.amount_php,
            lang: application.preferred_communication_language,
          });
        } catch (err) {
          console.error("Payment confirmation email failed:", err.message);
        }
      }
    }
  }

  return Response.redirect(`${new URL(request.url).origin}/staff/applications/${applicationId}`, 303);
}

async function viewPaymentProof(env, staff, applicationId, paymentId) {
  const { results: proofs } = await env.DB.prepare(
    "SELECT * FROM payment_proofs WHERE payment_request_id = ? ORDER BY uploaded_at DESC"
  )
    .bind(paymentId)
    .all();
  if (!proofs.length) return notFound();

  const latest = proofs[0];
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "viewed_payment_proof", targetTable: "payment_proofs", targetId: latest.id });
  return streamObject(env.CLIENT_FILES, latest.r2_key, latest.original_filename, latest.content_type);
}
