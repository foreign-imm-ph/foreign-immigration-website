// Recorded demonstrations (Dec 2026): shared helpers. These are training
// and acceptance recordings, not tests -- they drive the real application
// in the isolated local environment (local Worker + local D1/R2 + the
// local site build) with fictional data only. Run with
// `npx playwright test -c playwright.demo.config.js` (see e2e/demos/README.md).
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { ensureTestStaffAdmin, WORKER_BASE, SITE_BASE, PUBLIC_ORIGIN_HEADERS, d1Json, routeApiToLocalWorker, uniqueSuffix } = require("../fixtures/testHelpers");

const ASSETS = path.join(__dirname, "assets");
const OUT = process.env.FIS_DEMO_OUT || path.join(__dirname, "..", "..", "test-results", "demos");
const BUILD = (() => { try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch { return "unknown"; } })();

// Captions, environment badge and a visible pointer. Only the top frame
// shows them (the builder's preview iframe stays clean).
function overlayScript({ badge, position }) {
  return `(() => {
    if (window.top !== window) return;
    const css = "#fis-demo-cap{position:fixed;left:50%;transform:translateX(-50%);${position === "top" ? "top:6px" : "bottom:14px"};z-index:2147483646;max-width:94vw;background:rgba(13,61,37,.95);color:#fff;font:600 ${position === "top" ? 13 : 17}px/1.35 -apple-system,'Segoe UI',sans-serif;padding:${position === "top" ? "6px 10px" : "10px 18px"};border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.3);pointer-events:none;text-align:center;white-space:pre-line}" +
      "#fis-demo-badge{position:fixed;right:6px;${position === "top" ? "bottom:6px" : "top:6px"};z-index:2147483646;background:rgba(195,40,40,.92);color:#fff;font:600 11px/1.3 -apple-system,'Segoe UI',sans-serif;padding:3px 7px;border-radius:4px;pointer-events:none}" +
      "#fis-demo-ptr{position:fixed;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(195,150,59,.85);border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.35);z-index:2147483647;pointer-events:none;transition:transform .12s}" +
      "#fis-demo-ptr.down{transform:scale(1.9);background:rgba(195,40,40,.75)}";
    const ensure = () => {
      if (!document.body) return;
      if (!document.getElementById("fis-demo-style")) { const s = document.createElement("style"); s.id = "fis-demo-style"; s.textContent = css; document.head.appendChild(s); }
      let b = document.getElementById("fis-demo-badge"); if (!b) { b = document.createElement("div"); b.id = "fis-demo-badge"; b.textContent = ${JSON.stringify(badge)}; document.body.appendChild(b); }
      let p = document.getElementById("fis-demo-ptr"); if (!p) { p = document.createElement("div"); p.id = "fis-demo-ptr"; p.style.left = "-50px"; p.style.top = "-50px"; document.body.appendChild(p); }
      const t = sessionStorage.getItem("fisDemoCaption");
      let c = document.getElementById("fis-demo-cap");
      if (!t) { if (c) c.remove(); return; }
      if (!c) { c = document.createElement("div"); c.id = "fis-demo-cap"; document.body.appendChild(c); }
      c.textContent = t;
    };
    window.__fisDemoShow = ensure;
    document.addEventListener("DOMContentLoaded", ensure);
    if (document.readyState !== "loading") ensure();
    addEventListener("mousemove", (e) => { const p = document.getElementById("fis-demo-ptr"); if (p) { p.style.left = e.clientX + "px"; p.style.top = e.clientY + "px"; } }, true);
    addEventListener("mousedown", () => { const p = document.getElementById("fis-demo-ptr"); if (p) p.classList.add("down"); }, true);
    addEventListener("mouseup", () => { const p = document.getElementById("fis-demo-ptr"); if (p) setTimeout(() => p.classList.remove("down"), 150); }, true);
    new MutationObserver(() => { if (!document.getElementById("fis-demo-badge")) ensure(); }).observe(document.documentElement, { childList: true, subtree: false });
  })();`;
}

class Demo {
  // A recording window of its own, opened only after any data setup, so the
  // video starts with the demonstration itself and the index times match it.
  static async open(browser, { name, title, position = "bottom", contextOptions = {} }) {
    const size = contextOptions.viewport || { width: 1440, height: 900 };
    const context = await browser.newContext({ viewport: size, ...contextOptions, recordVideo: { dir: path.join(OUT, ".raw"), size } });
    const page = await context.newPage();
    const demo = new Demo(page, { name, title, position });
    await demo.init();
    return demo;
  }
  constructor(page, { name, title, position = "bottom" }) {
    this.page = page; this.name = name; this.title = title; this.position = position;
    this.t0 = Date.now(); this.index = []; this.notes = [];
  }
  async init() {
    const badge = `DEMO · isolated test environment · build ${BUILD} · fictional data`;
    await this.page.context().addInitScript(overlayScript({ badge, position: this.position }));
    await routeApiToLocalWorker(this.page);
  }
  stamp() { const s = Math.max(0, Math.round((Date.now() - this.t0) / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; }
  async caption(text, ms = 2200) {
    this.index.push({ t: this.stamp(), text });
    if (process.env.FIS_DEMO_DEBUG) console.log(`[demo ${this.name} ${this.stamp()}] ${text}`);
    await this.page.evaluate((t) => { try { sessionStorage.setItem("fisDemoCaption", t); window.__fisDemoShow && window.__fisDemoShow(); } catch (e) {} }, text).catch(() => {});
    if (ms) await this.page.waitForTimeout(ms);
  }
  chapter(text) { this.index.push({ t: this.stamp(), chapter: text }); }
  note(text) { this.notes.push(text); }
  async pause(ms = 1200) { await this.page.waitForTimeout(ms); }
  async go(url, text, ms) {
    await this.page.goto(url);
    await this.page.waitForLoadState("domcontentloaded");
    if (text) await this.caption(text, ms); else await this.page.evaluate(() => window.__fisDemoShow && window.__fisDemoShow()).catch(() => {});
  }
  async type(locator, text, delay = 55) { await locator.click(); await locator.pressSequentially(text, { delay }); }
  async scrollTo(locator) { await locator.scrollIntoViewIfNeeded(); await this.page.waitForTimeout(500); }
  async slowScroll(px = 600, steps = 6) { for (let i = 0; i < steps; i++) { await this.page.mouse.wheel(0, px / steps); await this.page.waitForTimeout(160); } }
  async finish() {
    const ctx = this.page.context();
    const video = this.page.video();
    await this.page.close();
    fs.mkdirSync(OUT, { recursive: true });
    const webm = path.join(OUT, `${this.name}.webm`);
    if (video) await video.saveAs(webm);
    fs.writeFileSync(path.join(OUT, `${this.name}.index.json`), JSON.stringify({ title: this.title, build: BUILD, recordedAt: new Date().toISOString(), environment: "isolated local test environment (local Worker, local D1/R2, local site build) running the release-candidate code", index: this.index, notes: this.notes }, null, 2));
    await ctx.close().catch(() => {});
  }
}

// ---- fictional demo data, created through the real Staff Portal routes
async function titleCard(page, lines, ms = 6500) {
  await page.setContent(`<html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0D3D25;color:#fff;font-family:-apple-system,Segoe UI,sans-serif"><div style="max-width:980px;padding:40px"><p style="color:#C3963B;letter-spacing:.08em;font-weight:700">FOREIGN IMMIGRATION SERVICES · RECORDED DEMONSTRATION</p>${lines.map((l, i) => i === 0 ? `<h1 style="font-size:46px;margin:.2em 0 .6em">${l}</h1>` : `<p style="font-size:22px;line-height:1.45;margin:.35em 0;opacity:.92">${l}</p>`).join("")}</div></body></html>`);
  await page.waitForTimeout(ms);
}

async function staffPost(request, p, data, opts = {}) {
  const r = await request.post(`${WORKER_BASE}${p}`, { ...(opts.multipart ? { multipart: data } : { form: data }), headers: PUBLIC_ORIGIN_HEADERS, maxRedirects: 0 });
  if (r.status() >= 400) throw new Error(`${p}: HTTP ${r.status()} ${(await r.text()).slice(0, 300)}`);
  return r;
}
async function configureDemoQr(request) {
  await staffPost(request, "/staff/instant-services/payment-settings", {
    merchantDisplayName: "Foreign Immigration Services (DEMO)",
    customerInstructions: "DEMO ONLY — this is not a real QR Ph code. Pay the exact amount shown, then upload a screenshot of your payment confirmation.",
    enabled: "on",
    qrImage: { name: "demo-qr-not-real.png", mimeType: "image/png", buffer: fs.readFileSync(path.join(ASSETS, "demo-qr-not-real.png")) },
  }, { multipart: true });
}

const L = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
function travelRecordsContent() {
  return {
    en: { title: "Travel Records Certificate (demo)", shortDescription: "A Bureau of Immigration certificate listing your recorded arrivals and departures. FIS prepares the official request, files it and collects the certificate for you.", eligibilityText: "For foreign nationals who need proof of their travel history in the Philippines, for example for a visa, a court or an employer.", noticesText: "Demo service with fictional prices. The price includes the standard government fee for one certificate covering one period. The Bureau of Immigration decides every request and sets its own processing time.", postPurchaseInstructions: "1. Complete the official form online.\n2. Upload your passport bio page and travel stamps.\n3. FIS reviews everything and contacts you if anything is missing.", inclusions: ["Government fee for one certificate covering one period", "Preparation and filing of the official request", "Collection and complimentary delivery within the Philippines"], exclusions: ["Additional certificates or periods (quoted and agreed before any charge)", "International delivery"], expressNote: "Express shortens FIS preparation and filing; Bureau of Immigration processing time is unchanged.", priceLabel: "Certificate price" },
    "zh-CN": { title: "出入境记录证明（演示）", shortDescription: "移民局出具的证明，列出您在菲律宾的入境和出境记录。FIS 为您准备官方申请、递交并领取证明。", eligibilityText: "适用于需要证明其在菲律宾出行记录的外籍人士，例如用于签证、法院或雇主。", noticesText: "演示服务，价格为虚构。价格包含一份涵盖一个期间的证明的标准政府费用。", inclusions: ["一份涵盖一个期间的证明的政府费用", "准备并递交官方申请", "领取并在菲律宾境内免费配送"], exclusions: ["额外的证明或期间（收费前报价并征得同意）", "国际配送"], translationSource: "owner_approved_ai" },
    "zh-Hant": { title: "出入境紀錄證明（示範）", shortDescription: "移民局出具的證明，列出您在菲律賓的入境與出境紀錄。FIS 為您準備官方申請、遞交並領取證明。", eligibilityText: "適用於需要證明其在菲律賓出行紀錄的外籍人士，例如用於簽證、法院或雇主。", noticesText: "示範服務，價格為虛構。價格包含一份涵蓋一個期間的證明的標準政府費用。", inclusions: ["一份涵蓋一個期間的證明的政府費用", "準備並遞交官方申請", "領取並在菲律賓境內免費配送"], exclusions: ["額外的證明或期間（收費前報價並徵得同意）", "國際配送"], translationSource: "owner_approved_ai" },
    ko: { title: "출입국 기록 증명서 (데모)", shortDescription: "필리핀 입국 및 출국 기록이 기재된 출입국관리청 증명서입니다. FIS가 공식 신청서를 준비하여 접수하고 증명서를 수령해 드립니다.", eligibilityText: "비자, 법원 또는 고용주 등을 위해 필리핀 내 여행 기록 증명이 필요한 외국인을 위한 서비스입니다.", noticesText: "가상 가격의 데모 서비스입니다. 가격에는 한 기간을 다루는 증명서 1부의 표준 정부 수수료가 포함됩니다.", inclusions: ["한 기간을 다루는 증명서 1부의 정부 수수료", "공식 신청서 준비 및 접수", "수령 및 필리핀 국내 무료 배송"], exclusions: ["추가 증명서 또는 기간 (청구 전 견적 및 동의)", "국제 배송"], translationSource: "owner_approved_ai" },
    ja: { title: "出入国記録証明書（デモ）", shortDescription: "フィリピンでの入国・出国記録を記載した入国管理局の証明書です。FISが公式申請書を作成・提出し、証明書を受け取ります。", eligibilityText: "ビザ、裁判所、雇用主などのためにフィリピンでの渡航歴の証明が必要な外国籍の方が対象です。", noticesText: "架空の価格によるデモサービスです。価格には1期間分の証明書1通の標準的な政府手数料が含まれます。", inclusions: ["1期間分の証明書1通の政府手数料", "公式申請書の作成と提出", "受け取りとフィリピン国内の無料配送"], exclusions: ["追加の証明書または期間（請求前にお見積もりし同意を得ます）", "海外配送"], translationSource: "owner_approved_ai" },
    vi: { title: "Giấy chứng nhận lịch sử xuất nhập cảnh (bản trình diễn dành cho khách hàng nước ngoài)", shortDescription: "Giấy chứng nhận của Cục Di trú liệt kê các lần nhập cảnh và xuất cảnh đã được ghi nhận của quý khách tại Philippines. FIS chuẩn bị đơn chính thức, nộp hồ sơ và nhận giấy chứng nhận thay cho quý khách.", eligibilityText: "Dành cho người nước ngoài cần chứng minh lịch sử đi lại tại Philippines, ví dụ cho thị thực, tòa án hoặc nhà tuyển dụng.", noticesText: "Dịch vụ trình diễn với giá hư cấu. Giá đã bao gồm phí chính phủ tiêu chuẩn cho một giấy chứng nhận cho một khoảng thời gian.", inclusions: ["Phí chính phủ cho một giấy chứng nhận cho một khoảng thời gian", "Chuẩn bị và nộp đơn chính thức", "Nhận kết quả và giao hàng miễn phí trong Philippines"], exclusions: ["Giấy chứng nhận hoặc khoảng thời gian bổ sung (báo giá và đồng ý trước khi tính phí)", "Giao hàng quốc tế"], translationSource: "owner_approved_ai" },
  };
}
function ntspContent() {
  const c = {};
  for (const l of L) c[l] = { title: l === "en" ? "Not the Same Person Certificate (demo)" : `NTSP (demo, ${l})`, shortDescription: "A Bureau of Immigration certificate confirming you are not the person on a watchlist with a similar name.", eligibilityText: "For foreign nationals affected by a name match.", ...(l === "en" ? { inclusions: ["Government fee for one certificate", "Complimentary 2 × 2 photograph preparation and printing"] } : { translationSource: "owner_approved_ai" }) };
  return c;
}
async function seedDemoCatalogue(request, suffix) {
  const ids = { travel: `demo-travel-records-${suffix}`, ntsp: `demo-ntsp-${suffix}` };
  const file = { formatVersion: 1, services: [
    { id: ids.travel, serviceSlug: "document-verification", offeringType: "document_automated", biFormId: "2014-13-006", supportsDelivery: true, governmentCharges: "included", processingBasis: "fis_preparation_and_filing", displayOrder: 1,
      processing: { express: { enabled: true, price: "6900.00", minBusinessDays: 2, maxBusinessDays: 3 }, regular: { enabled: true, price: "4100.00", minBusinessDays: 7, maxBusinessDays: 10 } },
      content: travelRecordsContent(),
      requirements: [{ kind: "document", label: { en: "Pages with your Philippine arrival and departure stamps", ko: "필리핀 입출국 도장이 찍힌 페이지" } }, { kind: "document", label: { en: "Signed Special Power of Attorney (we send you the wording)", ko: "서명된 특별 위임장 (문구는 저희가 보내 드립니다)" } }] },
    { id: ids.ntsp, serviceSlug: "motions-blacklist", offeringType: "document_automated", biFormId: "CCS-A-NTSP-2016", supportsDelivery: true, processingBasis: "fis_preparation_and_filing", displayOrder: 2,
      processing: { express: { enabled: false }, regular: { enabled: true, price: "5800.00", minBusinessDays: 7, maxBusinessDays: 14 } }, content: ntspContent() },
  ] };
  const up = await request.post(`${WORKER_BASE}/staff/instant-services/catalogue/import`, { multipart: { file: { name: "demo-catalogue.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) } }, headers: PUBLIC_ORIGIN_HEADERS, maxRedirects: 0 });
  const importId = up.headers().location.split("/").pop();
  await staffPost(request, `/staff/instant-services/catalogue/import/${importId}/apply`, {});
  for (const id of Object.values(ids)) for (const status of ["approved", "active"]) await staffPost(request, `/staff/instant-services/catalogue/${id}/status`, { status });
  return ids;
}

function sqlAll(sql) { return d1Json(sql); }

module.exports = { Demo, titleCard, ASSETS, OUT, BUILD, configureDemoQr, seedDemoCatalogue, staffPost, ensureTestStaffAdmin, WORKER_BASE, SITE_BASE, d1Json: sqlAll, uniqueSuffix, PUBLIC_ORIGIN_HEADERS };
