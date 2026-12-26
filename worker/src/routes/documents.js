import { getSessionClient } from "../lib/session.js";
import { requireOwnedApplication } from "./applications.js";
import { readAndValidateUpload, documentKey, streamObject, HttpError } from "../lib/storage.js";
import { newId } from "../lib/crypto.js";
import { json } from "../lib/http.js";
import { REPLACEMENT_REASONS } from "../lib/photos.js";

async function requireClient(request, env) {
  const client = await getSessionClient(request, env);
  if (!client) throw new HttpError(401, "Sign in required");
  return client;
}

export async function handleListDocumentRequests(request, env, applicationId) {
  const client = await requireClient(request, env);
  await requireOwnedApplication(env, client, applicationId);

  // client_visible = 1 excludes a request still awaiting staff's explicit
  // Translate & Preview confirmation (see worker/src/routes/staff.js
  // requestDocument/publishDocumentRequest) — a client never sees a
  // document request whose title has not yet been successfully translated
  // (or determined not to need translation).
  const { results: rawRequests } = await env.DB.prepare(
    `SELECT id, label, label_translated, label_target_language, label_translation_status, status, note, created_at, kind, photo_spec, customer_choice, replacement_reason
     FROM document_requests WHERE application_id = ? AND client_visible = 1 ORDER BY created_at DESC`
  )
    .bind(applicationId)
    .all();
  const requests = rawRequests.map((r) => ({
    id: r.id,
    label: r.label,
    labelTranslated: r.label_translated,
    labelTranslationStatus: r.label_translation_status,
    status: r.status,
    createdAt: r.created_at,
    // application photographs: the portal shows the photo options and
    // instructions; a replacement reason is a fixed text in the customer's
    // language
    kind: r.kind || null,
    photoSpec: r.photo_spec || null,
    customerChoice: r.customer_choice || null,
    replacementReason: r.replacement_reason ? (REPLACEMENT_REASONS[r.replacement_reason] || {})[client.preferred_communication_language || "en"] || (REPLACEMENT_REASONS[r.replacement_reason] || {}).en || null : null,
  }));

  const { results: documents } = await env.DB.prepare(
    "SELECT id, document_request_id, original_filename, uploaded_by, created_at FROM documents WHERE application_id = ? ORDER BY created_at DESC"
  )
    .bind(applicationId)
    .all();

  return json({ documentRequests: requests, documents });
}

export async function handleUploadDocument(request, env, applicationId) {
  const client = await requireClient(request, env);
  const application = await requireOwnedApplication(env, client, applicationId);

  const documentRequestId = new URL(request.url).searchParams.get("documentRequestId") || null;
  let photoRequest = false;
  if (documentRequestId) {
    // Confirm the document request actually belongs to this application —
    // otherwise a client could attach an upload to someone else's request ID.
    const dr = await env.DB.prepare(
      "SELECT id, kind FROM document_requests WHERE id = ? AND application_id = ?"
    )
      .bind(documentRequestId, applicationId)
      .first();
    if (!dr) throw new HttpError(404, "Document request not found");
    photoRequest = dr.kind === "photo";
  }

  const { bytes, contentType, filename } = await readAndValidateUpload(request);
  if (photoRequest && !["image/jpeg", "image/png"].includes(contentType)) throw new HttpError(400, "Please upload the photograph as a JPEG or PNG image.");
  const key = documentKey(client.id, applicationId);

  await env.CLIENT_FILES.put(key, bytes, { httpMetadata: { contentType } });

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO documents
      (id, document_request_id, application_id, client_id, r2_key, original_filename, content_type, size_bytes, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'client')`
  )
    .bind(id, documentRequestId, applicationId, client.id, key, filename, contentType, bytes.byteLength)
    .run();

  if (documentRequestId) {
    await env.DB.prepare(
      "UPDATE document_requests SET status = 'submitted', customer_choice = NULL, updated_at = datetime('now') WHERE id = ?"
    )
      .bind(documentRequestId)
      .run();
  }

  return json({ id, filename }, { status: 201 });
}

export async function handleDownloadDocument(request, env, applicationId, documentId) {
  const client = await requireClient(request, env);
  await requireOwnedApplication(env, client, applicationId);

  // Ownership re-checked here too, not just at the application level —
  // client_id must match the SESSION, independent of the application check.
  const doc = await env.DB.prepare(
    "SELECT * FROM documents WHERE id = ? AND application_id = ? AND client_id = ?"
  )
    .bind(documentId, applicationId, client.id)
    .first();
  if (!doc) throw new HttpError(404, "Not found");

  // Phase 2 (BI Forms): a document's `kind` governs customer access
  // regardless of ownership -- the full staff PDF for a BI form is never
  // downloadable by a client-authenticated request through ANY route, and
  // a customer_preview is only downloadable once its owning
  // bi_form_submission has been explicitly published. Checked here, in
  // the one shared download path every application-scoped document goes
  // through, not only in a BI-forms-specific route -- see
  // bi-forms-library/BI_FORM_LIFECYCLE.md, "What approved and published
  // each gate".
  if (doc.kind === "staff_pdf") throw new HttpError(404, "Not found");
  if (doc.kind === "customer_preview" && doc.bi_form_submission_id) {
    const submission = await env.DB.prepare("SELECT published_at FROM bi_form_submissions WHERE id = ?")
      .bind(doc.bi_form_submission_id)
      .first();
    if (!submission || !submission.published_at) throw new HttpError(404, "Not found");
  }

  const response = await streamObject(env.CLIENT_FILES, doc.r2_key, doc.original_filename, doc.content_type);
  if (!response) throw new HttpError(404, "Not found");
  return response;
}

// "I will provide the photograph later" -- recorded for staff; nothing is
// blocked (submission and payment never wait for a photograph).
export async function handlePhotoLater(request, env, applicationId, documentRequestId) {
  const client = await requireClient(request, env);
  await requireOwnedApplication(env, client, applicationId);
  const r = await env.DB.prepare("UPDATE document_requests SET customer_choice = 'later', updated_at = datetime('now') WHERE id = ? AND application_id = ? AND kind = 'photo' AND status = 'requested'").bind(documentRequestId, applicationId).run();
  if (!r.meta.changes) throw new HttpError(404, "Photograph request not found");
  return json({ ok: true });
}
