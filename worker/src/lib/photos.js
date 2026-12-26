// Application photographs (Dec 2026) -- a lightweight extension of the
// document-request workflow: a photo request is a document request with
// kind='photo'; the customer's upload is an ordinary document (kept
// unchanged); staff prepare a print version in the browser (crop, resize,
// conservative whole-image adjustments -- no generative or facial editing)
// that is stored separately in photo_preparations; approval unlocks a
// print-ready JPEG and a print sheet at exact physical size.
// A missing or unsuitable photograph never blocks submission or payment.

import { newId } from "./crypto.js";
import { HttpError } from "./storage.js";
import { PHOTO_SPECS, PRINTABLE_SPECS, photoRequirementForForm } from "../../../bi-forms-library/engine/lib/photo-specs.js";

export { photoRequirementForForm, PHOTO_SPECS, PRINTABLE_SPECS };

// Customer-facing label of a photo request (fixed, six languages), per size.
export const PHOTO_LABELS = {
  "1x1": { en: "1 × 1 inch ID photograph (colour, plain white background)", "zh-CN": "1×1英寸证件照（彩色，纯白背景）", "zh-Hant": "1×1吋證件照（彩色，純白背景）", ko: "1×1인치 증명사진 (컬러, 흰색 배경)", ja: "1×1インチの証明写真（カラー・無地の白背景）", vi: "Ảnh thẻ 1 × 1 inch (ảnh màu, nền trắng trơn)" },
  "35x45mm": { en: "35 × 45 mm ID photograph (colour, plain white background)", "zh-CN": "35×45毫米证件照（彩色，纯白背景）", "zh-Hant": "35×45毫米證件照（彩色，純白背景）", ko: "35×45mm 증명사진 (컬러, 흰색 배경)", ja: "35×45mmの証明写真（カラー・無地の白背景）", vi: "Ảnh thẻ 35 × 45 mm (ảnh màu, nền trắng trơn)" },
  staff_confirms: { en: "ID photograph (FIS will confirm the exact size)", "zh-CN": "证件照（FIS 将确认具体尺寸）", "zh-Hant": "證件照（FIS 將確認具體尺寸）", ko: "증명사진 (정확한 크기는 FIS가 확인합니다)", ja: "証明写真（正確なサイズはFISが確認します）", vi: "Ảnh thẻ (FIS sẽ xác nhận kích thước chính xác)" },
};
export const PHOTO_LABEL = {
  en: "2 × 2 inch ID photograph (colour, plain white background)",
  "zh-CN": "2×2英寸证件照（彩色，纯白背景）",
  "zh-Hant": "2×2吋證件照（彩色，純白背景）",
  ko: "2×2인치 증명사진 (컬러, 흰색 배경)",
  ja: "2×2インチの証明写真（カラー・無地の白背景）",
  vi: "Ảnh thẻ 2 × 2 inch (ảnh màu, nền trắng trơn)",
};

// Replacement reasons staff can give (shown to the customer in their language).
export const REPLACEMENT_REASONS = {
  background: { en: "The background is not plain white, or there are shadows behind you.", "zh-CN": "背景不是纯白色，或身后有阴影。", "zh-Hant": "背景不是純白色，或身後有陰影。", ko: "배경이 흰색이 아니거나 뒤에 그림자가 있습니다.", ja: "背景が無地の白ではないか、後ろに影があります。", vi: "Nền không phải màu trắng trơn hoặc có bóng phía sau." },
  lighting: { en: "Your face is too dark, too bright or unevenly lit.", "zh-CN": "面部过暗、过亮或光线不均匀。", "zh-Hant": "面部過暗、過亮或光線不均勻。", ko: "얼굴이 너무 어둡거나 밝거나 조명이 고르지 않습니다.", ja: "顔が暗すぎる・明るすぎる、または光が均一ではありません。", vi: "Khuôn mặt quá tối, quá sáng hoặc ánh sáng không đều." },
  blurry: { en: "The photo is blurred or its resolution is too low to print at 2 × 2 inches.", "zh-CN": "照片模糊或分辨率过低，无法按2×2英寸打印。", "zh-Hant": "照片模糊或解析度過低，無法以2×2吋列印。", ko: "사진이 흐리거나 해상도가 낮아 2×2인치로 인쇄할 수 없습니다.", ja: "写真がぼやけているか、解像度が低く2×2インチで印刷できません。", vi: "Ảnh bị mờ hoặc độ phân giải quá thấp để in cỡ 2 × 2 inch." },
  framing: { en: "Please face the camera directly with your whole head and shoulders in the photo.", "zh-CN": "请正对镜头，头部和肩膀需完整入镜。", "zh-Hant": "請正對鏡頭，頭部和肩膀需完整入鏡。", ko: "카메라를 정면으로 보고 머리와 어깨 전체가 나오도록 해 주세요.", ja: "カメラを正面から見て、頭全体と肩が写るようにしてください。", vi: "Vui lòng nhìn thẳng vào máy ảnh, toàn bộ đầu và vai phải nằm trong ảnh." },
  eyewear: { en: "Please remove glasses, coloured contact lenses and any headwear.", "zh-CN": "请摘下眼镜、彩色隐形眼镜及任何头饰。", "zh-Hant": "請摘下眼鏡、彩色隱形眼鏡及任何頭飾。", ko: "안경, 컬러 콘택트렌즈, 모자 등을 벗어 주세요.", ja: "眼鏡、カラーコンタクトレンズ、帽子などを外してください。", vi: "Vui lòng tháo kính, kính áp tròng màu và mọi loại mũ, khăn đội đầu." },
  expression: { en: "Please keep a neutral expression with your eyes open and mouth closed.", "zh-CN": "请保持自然表情，睁开眼睛，闭上嘴巴。", "zh-Hant": "請保持自然表情，睜開眼睛，閉上嘴巴。", ko: "눈을 뜨고 입을 다문 자연스러운 표정을 지어 주세요.", ja: "目を開け、口を閉じた自然な表情でお願いします。", vi: "Vui lòng giữ nét mặt tự nhiên, mắt mở và miệng khép." },
  edited: { en: "The photo appears edited, filtered, scanned or not recent. Please send an original recent photo.", "zh-CN": "照片似乎经过编辑、加滤镜、扫描或不是近期拍摄。请提供近期原始照片。", "zh-Hant": "照片似乎經過編輯、加濾鏡、掃描或不是近期拍攝。請提供近期原始照片。", ko: "사진이 편집·필터·스캔되었거나 최근 사진이 아닌 것 같습니다. 최근 원본 사진을 보내 주세요.", ja: "写真が加工・フィルター・スキャンされたもの、または最近のものではないようです。最近の元の写真をお送りください。", vi: "Ảnh có vẻ đã chỉnh sửa, dùng bộ lọc, scan hoặc không phải ảnh gần đây. Vui lòng gửi ảnh gốc gần đây." },
  conventional: { en: "For this application please provide a recent printed photograph taken at a photo studio (FIS will tell you how to hand it over).", "zh-CN": "此申请需要您提供在照相馆拍摄的近期纸质照片（FIS会告知您如何递交）。", "zh-Hant": "此申請需要您提供在照相館拍攝的近期紙本照片（FIS會告知您如何遞交）。", ko: "이 신청에는 사진관에서 촬영한 최근 인화 사진이 필요합니다 (전달 방법은 FIS가 안내해 드립니다).", ja: "この申請には写真館で撮影した最近の紙焼き写真が必要です（お渡し方法はFISからご案内します）。", vi: "Hồ sơ này cần ảnh in gần đây chụp tại tiệm ảnh (FIS sẽ hướng dẫn cách gửi)." },
};
export const REPLACEMENT_REASON_KEYS = Object.keys(REPLACEMENT_REASONS);

export async function clientLanguage(db, applicationId) {
  const r = await db.prepare("SELECT c.preferred_communication_language AS lang FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?").bind(applicationId).first();
  return (r && r.lang) || "en";
}

/** Creates (once per application and spec) the customer's photo request. */
export async function createPhotoRequest(db, { applicationId, spec = "2x2", staffEmail = "system:photo-requirement", serviceRequirementId = null }) {
  if (!PHOTO_SPECS[spec]) throw new HttpError(400, "Unknown photograph specification.");
  // one photograph request per application and size; a request "size
  // confirmed by staff" is satisfied by any concrete-size request
  const existing = await db.prepare("SELECT id FROM document_requests WHERE application_id = ? AND kind = 'photo' AND (photo_spec = ? OR ? = 'staff_confirms' OR photo_spec = 'staff_confirms')").bind(applicationId, spec, spec).first();
  if (existing) return existing.id;
  const lang = await clientLanguage(db, applicationId);
  const L = spec === "2x2" ? PHOTO_LABEL : PHOTO_LABELS[spec];
  const id = newId();
  await db.prepare(
    `INSERT INTO document_requests (id, application_id, label, requested_by_staff_email, client_visible, label_translated, label_target_language, label_translation_status, service_requirement_id, kind, photo_spec)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, 'photo', ?)`
  ).bind(id, applicationId, L.en, staffEmail, lang === "en" ? null : L[lang] || null, lang === "en" ? null : lang, lang === "en" ? "not_required" : L[lang] ? "ready" : "pending", serviceRequirementId, spec).run();
  return id;
}

/** For an order's new application: the form's own "always" photograph. */
export async function createFormPhotoRequest(db, { applicationId, biFormId }) {
  const req = photoRequirementForForm(biFormId);
  if (!req || req.when !== "always") return null;
  return createPhotoRequest(db, { applicationId, spec: req.spec });
}

// --- JPEG helpers (no image library: dimensions from the SOF marker,
// print density written into the JFIF header)
export function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

// Sets (or inserts) a JFIF APP0 header with the given dots-per-inch, so a
// print shop or photo printer reads the intended physical size.
export function withJfifDpi(bytes, dpi) {
  const app0 = (b) => b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a && b[7] === 0x46 && b[8] === 0x49 && b[9] === 0x46 && b[10] === 0x00;
  const out = new Uint8Array(bytes);
  if (app0(out)) {
    out[13] = 1; out[14] = dpi >> 8; out[15] = dpi & 0xff; out[16] = dpi >> 8; out[17] = dpi & 0xff;
    return out;
  }
  const seg = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff, 0x00, 0x00]);
  const merged = new Uint8Array(bytes.length + seg.length);
  merged.set(bytes.subarray(0, 2), 0); merged.set(seg, 2); merged.set(bytes.subarray(2), 2 + seg.length);
  return merged;
}

// Print output at exact physical size: engine/lib/photo-print.js (CommonJS,
// loaded lazily -- the same pdf-lib loading path as the document engine).
export async function photoPrintPdf(jpegBytes, specKey, opts = {}) {
  const { photoPrintPdf: build } = await import("../../../bi-forms-library/engine/lib/photo-print.js");
  return build(jpegBytes, PHOTO_SPECS[specKey], opts);
}

export async function currentPreparation(db, documentRequestId) {
  return db.prepare("SELECT * FROM photo_preparations WHERE document_request_id = ? AND superseded_at IS NULL ORDER BY prepared_at DESC, rowid DESC LIMIT 1").bind(documentRequestId).first();
}

// One-line state for staff lists and the readiness card.
export async function photoState(db, applicationId) {
  const { results } = await db.prepare("SELECT * FROM document_requests WHERE application_id = ? AND kind = 'photo' ORDER BY created_at").bind(applicationId).all();
  const out = [];
  for (const r of results || []) {
    const prep = await currentPreparation(db, r.id);
    let state = "awaiting_photo";
    if (r.customer_choice === "later" && r.status === "requested") state = "customer_provides_later";
    if (r.status === "submitted") state = "uploaded_for_review";
    if (r.status === "requested" && r.replacement_reason) state = "replacement_requested";
    if (prep) state = prep.approved_at ? "approved_for_printing" : "prepared";
    out.push({ request: r, preparation: prep, state });
  }
  return out;
}

export const PHOTO_STATE_LABEL = {
  awaiting_photo: "Photograph not provided yet",
  customer_provides_later: "Customer will provide the photograph later",
  uploaded_for_review: "Photograph uploaded — review and prepare",
  replacement_requested: "Replacement requested from the customer",
  prepared: "Prepared — approve for printing",
  approved_for_printing: "Approved for printing",
};
