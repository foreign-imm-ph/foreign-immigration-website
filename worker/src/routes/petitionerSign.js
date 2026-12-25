// Public petitioner signing page and API (round 4, owner decision G).
//   GET  /sign/petitioner/:token             the page (six languages, ?lang=)
//   GET  /sign/petitioner/:token/info        what is being signed (JSON)
//   GET  /sign/petitioner/:token/signatures  the petitioner's signature, if any
//   POST /sign/petitioner/:token/signatures  sign (consumes the link)
//   GET  /sign/assets/interactive-form.js    the shared certification component
// No session: the single-use, expiring link is the credential
// (lib/biFormPetitioner.js). State-changing requests must come from this
// same origin.
import { HttpError } from "../lib/storage.js";
import { json } from "../lib/http.js";
import { getFormConfig } from "../lib/biFormEngine.js";
import { getFriendlyFormInfo } from "../lib/biForms.js";
import { createSignature, listActiveSignatures, publicSignature } from "../lib/biFormSignatures.js";
import { resolvePetitionerToken, markViewed, consumeLink } from "../lib/biFormPetitioner.js";
import { signatureConfig, printedNameFor } from "../../../bi-forms-library/engine/lib/signature-config.js";
import interactiveFormSource from "../../../src/assets/js/interactive-form.js";

const LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const T = {
  en: { title: "Petitioner signature", intro: "Foreign Immigration Services has asked you, as the petitioner, to review and sign the following application. Only the petitioner named on the form may sign here.", application: "Application", applicant: "Applicant", review: "By signing you confirm the petitioner's certification printed on the official form for this application. If you would like to see the complete application before signing, ask FIS for a copy first.", done: "Thank you — your signature has been recorded. FIS will include it in the application. You can close this page.", invalid: "This signing link is no longer valid (it may have been used, cancelled or expired). Please contact Foreign Immigration Services for a new link.", language: "Language" },
  "zh-CN": { title: "担保人签名", intro: "Foreign Immigration Services 请您作为担保人审阅并签署以下申请。只有表格上列明的担保人本人可以在此签名。", application: "申请", applicant: "申请人", review: "签名即表示您确认本申请官方表格上印有的担保人声明。如您希望在签名前查看完整申请，请先向 FIS 索取副本。", done: "谢谢，您的签名已记录。FIS 会将其纳入申请。您可以关闭此页面。", invalid: "此签名链接已失效（可能已使用、已取消或已过期）。请联系 Foreign Immigration Services 获取新链接。", language: "语言" },
  "zh-Hant": { title: "擔保人簽名", intro: "Foreign Immigration Services 請您以擔保人身分審閱並簽署以下申請。只有表格上列明的擔保人本人可以在此簽名。", application: "申請", applicant: "申請人", review: "簽名即表示您確認本申請官方表格上印有的擔保人聲明。如您希望在簽名前查看完整申請，請先向 FIS 索取副本。", done: "謝謝，您的簽名已記錄。FIS 會將其納入申請。您可以關閉此頁面。", invalid: "此簽名連結已失效（可能已使用、已取消或已過期）。請聯絡 Foreign Immigration Services 取得新連結。", language: "語言" },
  ko: { title: "청원인 서명", intro: "Foreign Immigration Services에서 청원인이신 귀하께 아래 신청서를 검토하고 서명해 주시기를 요청했습니다. 양식에 기재된 청원인 본인만 여기에 서명할 수 있습니다.", application: "신청", applicant: "신청인", review: "서명하시면 이 신청서의 공식 양식에 인쇄된 청원인 확인 내용을 확인하는 것입니다. 서명 전에 전체 신청서를 보고 싶으시면 먼저 FIS에 사본을 요청해 주십시오.", done: "감사합니다. 서명이 기록되었습니다. FIS가 신청서에 반영합니다. 이 페이지를 닫으셔도 됩니다.", invalid: "이 서명 링크는 더 이상 유효하지 않습니다(사용, 취소 또는 만료). 새 링크는 Foreign Immigration Services에 문의해 주십시오.", language: "언어" },
  ja: { title: "請願者の署名", intro: "Foreign Immigration Services より、請願者であるあなたに次の申請の確認と署名をお願いしています。ここで署名できるのは様式に記載された請願者ご本人のみです。", application: "申請", applicant: "申請者", review: "署名により、この申請の公式様式に記載された請願者の宣誓内容を確認したことになります。署名前に申請全体をご覧になりたい場合は、先に FIS に写しをご請求ください。", done: "ありがとうございます。署名が記録されました。FIS が申請に反映します。このページは閉じてかまいません。", invalid: "この署名リンクは無効です（使用済み、取り消し、または期限切れ）。新しいリンクは Foreign Immigration Services にお問い合わせください。", language: "言語" },
  vi: { title: "Chữ ký của người bảo lãnh", intro: "Foreign Immigration Services đề nghị quý vị, với tư cách người bảo lãnh, xem lại và ký hồ sơ dưới đây. Chỉ người bảo lãnh có tên trên mẫu đơn mới được ký tại đây.", application: "Hồ sơ", applicant: "Người nộp đơn", review: "Khi ký, quý vị xác nhận lời cam đoan của người bảo lãnh in trên mẫu đơn chính thức của hồ sơ này. Nếu muốn xem toàn bộ hồ sơ trước khi ký, vui lòng đề nghị FIS gửi bản sao trước.", done: "Cảm ơn quý vị — chữ ký đã được ghi nhận. FIS sẽ đưa vào hồ sơ. Quý vị có thể đóng trang này.", invalid: "Liên kết ký này không còn hiệu lực (có thể đã dùng, đã hủy hoặc đã hết hạn). Vui lòng liên hệ Foreign Immigration Services để nhận liên kết mới.", language: "Ngôn ngữ" },
};

function esc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function html(body, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
}

function page(lang, inner) {
  const t = T[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(t.title)} — Foreign Immigration Services</title>
<style>body{margin:0;background:#f7f5f0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d2a22}main{max-width:760px;margin:0 auto;padding:16px}header{background:#0d3d25;color:#fff;padding:12px 16px;font-weight:700;letter-spacing:.02em}.card{background:#fff;border:1px solid #d9dfd9;border-radius:8px;padding:16px;margin:12px 0}h1{font-size:1.35rem;margin:.2rem 0 .6rem}.muted{color:#5c665f}dl{display:grid;grid-template-columns:max-content 1fr;gap:.3rem .8rem;margin:.5rem 0}dt{font-weight:600}select{font-size:1rem}</style></head>
<body><header>FOREIGN IMMIGRATION SERVICES</header><main>${inner}</main></body></html>`;
}

function langOf(url) {
  const l = url.searchParams.get("lang");
  return LANGS.includes(l) ? l : "en";
}

async function signingInfo(env, submission) {
  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);
  const el = signatureConfig(coordinateMap);
  const signatory = el && el.signatories.find((s) => s.role === "petitioner");
  if (!signatory) throw new HttpError(404, "Not found");
  const answers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const friendly = await getFriendlyFormInfo(env.DB, submission.bi_form_id, submission.id, "en");
  // only what the petitioner needs: which application, whose, and their
  // own printed name (prefilled from the answers, correctable)
  const prefill = {};
  for (const k of signatory.printedNameFrom || []) prefill[k] = answers[k];
  return {
    form: { title: friendly.title, biFormId: submission.bi_form_id },
    applicantName: printedNameFor(coordinateMap, "applicant", answers),
    signing: { signatories: [{ role: "petitioner", optional: false, printedNameFrom: signatory.printedNameFrom || [] }], sworn: !!el.sworn, organisationName: null },
    prefill,
    coordinateMap,
    questionnaire,
  };
}

export async function handlePetitionerSign(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  if (path === "/sign/assets/interactive-form.js" && method === "GET") {
    return new Response(interactiveFormSource, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300" } });
  }
  const m = path.match(/^\/sign\/petitioner\/([A-Za-z0-9_-]+)(\/info|\/signatures)?$/);
  if (!m) return null;
  const token = m[1];
  const sub = m[2] || "";
  const lang = langOf(url);
  if (method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin !== url.origin) throw new HttpError(403, "Request rejected");
  }
  const resolved = await resolvePetitionerToken(env, token);
  if (!resolved) {
    if (!sub) return html(page(lang, `<div class="card" data-petitioner-invalid><h1>${esc(T[lang].title)}</h1><p>${esc(T[lang].invalid)}</p></div>`), 410);
    throw new HttpError(410, T.en.invalid);
  }
  const { link, submission } = resolved;
  if (!sub && method === "GET") {
    await markViewed(env, link);
    const info = await signingInfo(env, submission);
    const t = T[lang];
    const langSel = `<label class="muted">${esc(t.language)} <select onchange="location.search='?lang='+this.value">${LANGS.map((l) => `<option value="${l}"${l === lang ? " selected" : ""}>${{ en: "English", "zh-CN": "简体中文", "zh-Hant": "繁體中文", ko: "한국어", ja: "日本語", vi: "Tiếng Việt" }[l]}</option>`).join("")}</select></label>`;
    const boot = JSON.stringify({ lang, signing: info.signing, prefill: info.prefill, base: `/sign/petitioner/${token}`, done: t.done }).replace(/</g, "\\u003c");
    return html(page(lang, `<div class="card" data-petitioner-page>${langSel}<h1>${esc(t.title)}</h1><p>${esc(t.intro)}</p>
      <dl><dt>${esc(t.application)}</dt><dd>${esc(info.form.title)} <span class="muted">(BI ${esc(info.form.biFormId)})</span></dd><dt>${esc(t.applicant)}</dt><dd>${esc(info.applicantName || "—")}</dd></dl>
      <p class="muted">${esc(t.review)}</p></div>
      <div class="card fif" id="cert"></div>
      <script src="/sign/assets/interactive-form.js"></script>
      <script>(function(){var b=${boot};var host=document.getElementById("cert");
        function call(p,init){return fetch(b.base+p,Object.assign({credentials:"omit",headers:{"Content-Type":"application/json"}},init||{})).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||("HTTP "+r.status));return j;});});}
        FisInteractiveForm.mountCertification(host,{lang:b.lang,signing:b.signing,cacheKey:"petitioner",petitionerPage:true,editable:true,getAnswers:function(){return b.prefill;},
          api:{key:"petitioner",list:function(){return call("/signatures").then(function(j){return j.signatures;});},sign:function(body){return call("/signatures",{method:"POST",body:JSON.stringify(body)}).then(function(j){host.innerHTML="";var p=document.createElement("p");p.setAttribute("data-petitioner-done","");p.textContent=b.done;host.appendChild(p);return j.signatures;});},withdraw:function(){return Promise.resolve();}}});
      })();</script>`));
  }
  if (sub === "/info" && method === "GET") {
    const info = await signingInfo(env, submission);
    return json({ form: info.form, applicantName: info.applicantName, signing: info.signing, prefill: info.prefill });
  }
  if (sub === "/signatures" && method === "GET") {
    const rows = (await listActiveSignatures(env.DB, submission.id)).filter((r) => r.role === "petitioner");
    return json({ signatures: rows.map((r) => publicSignature(r, { includeImage: false })) });
  }
  if (sub === "/signatures" && method === "POST") {
    const info = await signingInfo(env, submission);
    let body;
    try { body = await request.json(); } catch { throw new HttpError(400, "Invalid request"); }
    // the petitioner signs only as the petitioner, electronically, with
    // their own identity declaration (enforced in createSignature)
    if (body.role !== "petitioner" || body.method !== "electronic") throw new HttpError(400, "Only the petitioner's own electronic signature can be given here.");
    const id = await createSignature(env, request, { submission, client: null, coordinateMap: info.coordinateMap, questionnaire: info.questionnaire, body, via: "petitioner_link" });
    await consumeLink(env, link, id);
    const rows = (await listActiveSignatures(env.DB, submission.id)).filter((r) => r.role === "petitioner");
    return json({ signatures: rows.map((r) => publicSignature(r, { includeImage: false })) }, { status: 201 });
  }
  return null;
}
