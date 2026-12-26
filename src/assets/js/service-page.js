// Public service page (Dec 2026): renders a service's published page layout
// (or the standard layout) from the Worker. The order panel is always
// rendered by this file from the service's approved catalogue data -- the
// page layout can move it but never change or remove it. Editorial text is
// escaped; the small rich-text format (paragraphs, **bold**, *italic*,
// "- " lists, [links](https://...)) is converted after escaping, and the
// server only stores https/mailto/tel/site-relative links.
(function () {
  var root = document.getElementById("service-page");
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
  var lang = LANGS.indexOf(params.get("lang")) >= 0 ? params.get("lang") : (LANGS.indexOf(document.documentElement.lang) >= 0 ? document.documentElement.lang : "en");
  document.documentElement.lang = lang;
  var S = {
    en: { orderNow: "Order Now", bookNow: "Book Now", enquire: "Send an Enquiry", from: "From", express: "Express Processing", regular: "Regular Processing", time: "Estimated processing time", days: "business days",
      govIncluded: "Listed prices include applicable government fees.", govSeparate: "Government fees for this service vary and are assessed separately by the Bureau of Immigration, so they are not included in this price. FIS will tell you the exact amount and ask for it separately before paying it on your behalf — you are never charged without notice.",
      delivery: "Free regular nationwide delivery within the Philippines. International delivery charges are quoted separately. Processing times exclude delivery time.", quoted: "Quoted individually after you send an enquiry.",
      eligibility: "Who this service is for", included: "Included", excluded: "Not included", documents: "Documents you will need", notices: "Important information", unavailable: "This service is not available online at the moment.",
      preview: "Preview — not published. Customers cannot see this version.", back: "All services online", previewForm: "Preview Official BI Form", choose: "Choose Express or Regular when you order; nothing is preselected." },
    "zh-CN": { orderNow: "立即订购", bookNow: "立即预约", enquire: "发送咨询", from: "起", express: "加急处理", regular: "普通处理", time: "预计处理时间", days: "个工作日",
      govIncluded: "所列价格已包含适用的政府费用。", govSeparate: "本服务的政府费用因个案而异，由移民局另行核定，因此不包含在此价格中。FIS 会在代您缴纳前告知确切金额并另行收取——绝不会在未通知的情况下向您收费。",
      delivery: "菲律宾境内享免费普通全国配送。国际配送费用另行报价。处理时间不包含配送时间。", quoted: "发送咨询后单独报价。",
      eligibility: "适用对象", included: "包含内容", excluded: "不包含", documents: "所需文件", notices: "重要信息", unavailable: "此服务目前暂不提供在线办理。",
      preview: "预览——尚未发布。客户看不到此版本。", back: "所有在线服务", previewForm: "预览官方移民局表格", choose: "订购时选择加急或普通处理；不会预先选择。" },
    "zh-Hant": { orderNow: "立即訂購", bookNow: "立即預約", enquire: "傳送查詢", from: "起", express: "加急處理", regular: "一般處理", time: "預計處理時間", days: "個工作日",
      govIncluded: "所列價格已包含適用的政府費用。", govSeparate: "本服務的政府費用因個案而異，由移民局另行核定，因此不包含在此價格中。FIS 會在代您繳納前告知確切金額並另行收取——絕不會在未通知的情況下向您收費。",
      delivery: "菲律賓境內享免費一般全國配送。國際配送費用另行報價。處理時間不包含配送時間。", quoted: "傳送查詢後個別報價。",
      eligibility: "適用對象", included: "包含內容", excluded: "不包含", documents: "所需文件", notices: "重要資訊", unavailable: "此服務目前暫不提供線上辦理。",
      preview: "預覽——尚未發佈。客戶看不到此版本。", back: "所有線上服務", previewForm: "預覽官方移民局表格", choose: "訂購時選擇加急或一般處理；不會預先選擇。" },
    ko: { orderNow: "지금 주문", bookNow: "지금 예약", enquire: "문의 보내기", from: "부터", express: "신속 처리", regular: "일반 처리", time: "예상 처리 기간", days: "영업일",
      govIncluded: "표시된 가격에는 해당 정부 수수료가 포함되어 있습니다.", govSeparate: "이 서비스의 정부 수수료는 사례마다 다르며 출입국관리청이 별도로 산정하므로 이 가격에 포함되어 있지 않습니다. FIS가 대신 납부하기 전에 정확한 금액을 안내하고 별도로 청구합니다. 사전 안내 없이 청구되는 일은 없습니다.",
      delivery: "필리핀 국내 일반 배송은 무료입니다. 국제 배송료는 별도로 견적됩니다. 처리 기간에는 배송 기간이 포함되지 않습니다.", quoted: "문의를 보내시면 개별 견적을 안내해 드립니다.",
      eligibility: "이용 대상", included: "포함 사항", excluded: "불포함 사항", documents: "필요한 서류", notices: "중요 안내", unavailable: "이 서비스는 현재 온라인으로 이용할 수 없습니다.",
      preview: "미리보기 — 게시되지 않음. 고객에게는 보이지 않습니다.", back: "모든 온라인 서비스", previewForm: "공식 출입국관리청 양식 미리보기", choose: "주문 시 신속 또는 일반 처리를 선택하세요. 미리 선택되지 않습니다." },
    ja: { orderNow: "今すぐ注文", bookNow: "今すぐ予約", enquire: "お問い合わせ", from: "から", express: "エクスプレス処理", regular: "通常処理", time: "処理予定期間", days: "営業日",
      govIncluded: "表示されている価格には適用される政府手数料が含まれています。", govSeparate: "このサービスの政府手数料は案件ごとに異なり、入国管理局が別途算定するため、この価格には含まれていません。FISがお客様に代わって納付する前に正確な金額をお知らせし、別途ご請求します。事前のご案内なしに請求することはありません。",
      delivery: "フィリピン国内の通常配送は無料です。海外配送料は別途お見積りいたします。処理期間には配送期間は含まれません。", quoted: "お問い合わせ後に個別にお見積もりします。",
      eligibility: "対象となる方", included: "含まれるもの", excluded: "含まれないもの", documents: "必要な書類", notices: "重要なお知らせ", unavailable: "このサービスは現在オンラインではご利用いただけません。",
      preview: "プレビュー — 未公開。お客様にはこの版は表示されません。", back: "オンラインサービス一覧", previewForm: "公式入国管理局書式のプレビュー", choose: "ご注文時にエクスプレスまたは通常処理をお選びください。事前選択はありません。" },
    vi: { orderNow: "Đặt Ngay", bookNow: "Đặt Lịch Ngay", enquire: "Gửi Yêu Cầu", from: "Từ", express: "Xử Lý Nhanh", regular: "Xử Lý Thường", time: "Thời gian xử lý dự kiến", days: "ngày làm việc",
      govIncluded: "Giá niêm yết đã bao gồm các phí chính phủ áp dụng.", govSeparate: "Phí chính phủ của dịch vụ này khác nhau tùy trường hợp và do Cục Di trú tính riêng, vì vậy không bao gồm trong giá này. FIS sẽ thông báo số tiền chính xác và yêu cầu thanh toán riêng trước khi nộp thay quý khách — quý khách không bao giờ bị tính phí mà không được báo trước.",
      delivery: "Miễn phí giao hàng thông thường trên toàn quốc tại Philippines. Phí giao hàng quốc tế sẽ được báo giá riêng. Thời gian xử lý không bao gồm thời gian giao hàng.", quoted: "Báo giá riêng sau khi quý khách gửi yêu cầu.",
      eligibility: "Dịch vụ dành cho ai", included: "Bao gồm", excluded: "Không bao gồm", documents: "Giấy tờ cần chuẩn bị", notices: "Thông tin quan trọng", unavailable: "Dịch vụ này hiện chưa có trực tuyến.",
      preview: "Bản xem trước — chưa xuất bản. Khách hàng không thấy phiên bản này.", back: "Tất cả dịch vụ trực tuyến", previewForm: "Xem Trước Mẫu Đơn Chính Thức", choose: "Chọn Xử Lý Nhanh hoặc Xử Lý Thường khi đặt; không có lựa chọn sẵn." }
  };
  var t = S[lang] || S.en;
  var PREFIX = { en: "", "zh-CN": "/zh-cn", "zh-Hant": "/zh-hant", ko: "/ko", ja: "/ja", vi: "/vi" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function php(c) { return "₱" + (c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function inline(s) {
    return esc(s).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:|\/)[^\s)]*)\)/g, function (m, txt, url) { var ext = /^https?:/.test(url); return '<a href="' + url + '"' + (ext ? ' rel="noopener" target="_blank"' : "") + ">" + txt + "</a>"; });
  }
  function rich(s) {
    return String(s || "").split(/\n{2,}/).map(function (para) {
      var lines = para.split("\n");
      if (lines.every(function (l) { return /^\s*[-•]\s+/.test(l); })) return "<ul>" + lines.map(function (l) { return "<li>" + inline(l.replace(/^\s*[-•]\s+/, "")) + "</li>"; }).join("") + "</ul>";
      return "<p>" + lines.map(inline).join("<br>") + "</p>";
    }).join("");
  }
  function img(im, cls, sizes) {
    if (!im) return "";
    return '<img class="' + (cls || "") + '" src="' + esc(im.src) + '" srcset="' + esc(im.srcset) + '" sizes="' + esc(sizes || "(max-width: 700px) 100vw, 700px") + '" width="' + im.width + '" height="' + im.height + '" alt="' + esc(im.alt || "") + '" loading="lazy" decoding="async">';
  }
  function figure(im, aspect, cls, sizes) {
    if (!im) return "";
    return '<figure class="svc-figure ' + (cls || "") + '" data-aspect="' + esc(aspect || "original") + '">' + img(im, "", sizes) + (im.caption ? "<figcaption>" + esc(im.caption) + "</figcaption>" : "") + "</figure>";
  }
  function applyUrl(s) { return "/instant-services/apply/?service=" + encodeURIComponent(s.id) + "&lang=" + encodeURIComponent(lang); }

  function orderPanel(s) {
    var h = '<div class="svc-order" data-order-panel>';
    if (s.offeringType === "enquiry_service") {
      h += '<p class="svc-order__price">' + esc(s.priceLabel) + "</p><p class=\"muted\">" + esc(t.quoted) + "</p>";
    } else if (s.usesProcessingTiers) {
      // Express first, Regular second; nothing is selected here
      h += '<div class="svc-tiers">' + (s.processingTiers || []).map(function (tr) {
        var note = tr.tier === "express" ? s.expressNote : s.regularNote;
        return '<div class="svc-tier" data-tier="' + esc(tr.tier) + '"><p class="svc-tier__name">' + esc(tr.tier === "express" ? t.express : t.regular) + '</p><p class="svc-tier__price">' + php(tr.totalPhpCentavos) + "</p><p class=\"muted\">" + esc(t.time) + ": " + tr.minBusinessDays + "–" + tr.maxBusinessDays + " " + esc(t.days) + "</p>" + (note ? '<p class="svc-tier__note">' + esc(note) + "</p>" : "") + "</div>";
      }).join("") + "</div>";
      if ((s.processingTiers || []).length > 1) h += '<p class="muted small">' + esc(t.choose) + "</p>";
      if (s.processingBasisText) h += '<p class="svc-basis" data-processing-basis="' + esc(s.processingBasis) + '"><strong>' + esc(s.processingBasisText) + "</strong></p>";
      if (s.processingNote) h += "<p>" + esc(s.processingNote) + "</p>";
    } else if (s.hasApprovedPrice) {
      h += '<p class="svc-order__price">' + esc(s.priceLabel) + ": " + php(s.totalPhpCentavos) + "</p>";
    }
    if (s.offeringType !== "enquiry_service") h += '<p class="muted" data-government-fees="' + esc(s.governmentCharges) + '">' + esc(s.governmentCharges === "assessed_separately" ? t.govSeparate : t.govIncluded) + "</p>";
    if (s.supportsDelivery && s.offeringType !== "enquiry_service") h += '<p class="muted">' + esc(t.delivery) + "</p>";
    if (s.noticesText) h += '<div class="svc-notices"><p><strong>' + esc(t.notices) + "</strong></p>" + rich(s.noticesText) + "</div>";
    h += '<p class="svc-order__actions">';
    if (window.__svcAvailable === false) h += '<span class="muted">' + esc(t.unavailable) + "</span>";
    else if (s.offeringType === "enquiry_service") h += '<a class="btn btn-primary" href="' + (PREFIX[lang] || "") + "/contact/?service=" + encodeURIComponent(s.serviceSlug) + '">' + esc(t.enquire) + "</a>";
    else if (s.hasApprovedPrice) h += '<a class="btn btn-primary" href="' + applyUrl(s) + '" data-order-link>' + esc(s.offeringType === "bookable_service" ? t.bookNow : t.orderNow) + "</a>";
    if (s.hasOfficialFormPreview) h += ' <a class="btn btn-secondary" href="' + window.PORTAL_API_BASE + "/api/instant-services/catalogue/" + encodeURIComponent(s.id) + '/preview-form" target="_blank" rel="noopener">' + esc(t.previewForm) + "</a>";
    return h + "</p></div>";
  }
  function listBlock(title, items, attr) { return items && items.length ? '<div ' + attr + '><h2 class="svc-h">' + esc(title) + "</h2><ul class=\"svc-list\">" + items.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>" : ""; }

  function block(b, s) {
    var tx = b.text || {}, a = b.align || "left";
    switch (b.type) {
      case "heading": return tx.text ? (b.level === 3 ? "<h3" : "<h2") + ' class="svc-h" style="text-align:' + a + '">' + esc(tx.text) + (b.level === 3 ? "</h3>" : "</h2>") : "";
      case "text": return tx.body ? '<div class="svc-rich" style="text-align:' + a + '">' + rich(tx.body) + "</div>" : "";
      case "image": return b.image ? '<div class="svc-img svc-img--' + (b.size || "large") + " svc-align--" + a + '">' + figure(b.image, b.aspect, "", b.size === "small" ? "320px" : b.size === "medium" ? "(max-width: 700px) 100vw, 520px" : "(max-width: 1120px) 100vw, 1120px") + "</div>" : "";
      case "gallery": return (b.items || []).length ? '<div class="svc-gallery" style="--cols:' + (b.columns || 3) + '">' + b.items.map(function (it) { return figure(it.image, b.aspect || "4:3", "", "(max-width: 700px) 50vw, 360px"); }).join("") + "</div>" : "";
      case "image_text": return '<div class="svc-imgtext svc-imgtext--' + (b.imageSide || "left") + '">' + figure(b.image, b.aspect, "", "(max-width: 700px) 100vw, 540px") + '<div class="svc-imgtext__text">' + (tx.heading ? '<h2 class="svc-h">' + esc(tx.heading) + "</h2>" : "") + rich(tx.body) + "</div></div>";
      case "cards": return (b.items || []).length ? '<div class="svc-cards" style="--cols:' + (b.columns || 3) + '">' + b.items.map(function (it) { return '<div class="card svc-card"><h3>' + esc(it.text.title) + "</h3>" + rich(it.text.body) + "</div>"; }).join("") + "</div>" : "";
      case "faq": return (b.items || []).length ? '<div class="svc-faq">' + b.items.map(function (it) { return "<details><summary>" + esc(it.text.q) + "</summary>" + rich(it.text.a) + "</details>"; }).join("") + "</div>" : "";
      case "notice": return '<div class="svc-notice svc-notice--' + (b.tone || "info") + '" role="note">' + (tx.title ? "<p><strong>" + esc(tx.title) + "</strong></p>" : "") + rich(tx.body) + "</div>";
      case "divider": return '<hr class="svc-divider">';
      case "spacer": return '<div class="svc-spacer svc-spacer--' + (b.space || "m") + '" aria-hidden="true"></div>';
      case "order": return orderPanel(s);
      case "eligibility": return s.eligibilityText ? '<div data-eligibility><h2 class="svc-h">' + esc(tx.heading || t.eligibility) + "</h2>" + rich(s.eligibilityText) + "</div>" : "";
      case "scope": return (s.inclusions.length || s.exclusions.length) ? '<div class="svc-scope" data-scope>' + (tx.heading ? '<h2 class="svc-h">' + esc(tx.heading) + "</h2>" : "") + '<div class="svc-scope__cols">' + listBlock(t.included, s.inclusions, "data-included") + listBlock(t.excluded, s.exclusions, "data-excluded") + "</div></div>" : "";
      case "requirements": return (s.documentGuidance || []).length ? '<div data-requirements><h2 class="svc-h">' + esc(tx.heading || t.documents) + "</h2><ul class=\"svc-list\">" + s.documentGuidance.map(function (d) { return "<li>" + esc(d.label) + "</li>"; }).join("") + "</ul></div>" : "";
    }
    return "";
  }
  function render(data) {
    var s = data.service, p = data.page;
    window.__svcAvailable = data.available;
    document.title = s.title + " — Foreign Immigration Services";
    if (params.get("view") === "card") {
      root.innerHTML = '<div class="card card--instant-service svc-card-preview" data-card-preview>' + (p.cover ? '<div class="svc-card-cover">' + img(p.cover, "", "400px") + "</div>" : "") + "<h3>" + esc(s.title) + "</h3><p>" + esc(s.shortDescription) + "</p>" +
        (s.hasApprovedPrice ? '<p class="instant-service-card__price">' + esc(s.priceLabel) + ": " + (s.priceIsFrom ? esc(t.from) + " " : "") + php(s.totalPhpCentavos) + "</p>" : '<p class="muted">' + esc(s.priceLabel) + "</p>") + "</div>";
      return;
    }
    var h = (data.preview ? '<p class="svc-preview-banner" role="status">' + esc(t.preview) + "</p>" : "") +
      '<p class="svc-back"><a href="' + (PREFIX[lang] || "") + '/instant-services/">← ' + esc(t.back) + "</a></p>" +
      '<header class="svc-hero' + (p.cover ? " svc-hero--cover" : "") + '">' + (p.cover ? '<div class="svc-hero__img">' + img(p.cover, "", "(max-width: 1120px) 100vw, 1120px") + "</div>" : "") + '<div class="svc-hero__text"><h1>' + esc(s.title) + "</h1><p class=\"svc-lead\">" + esc(s.shortDescription) + "</p></div></header>";
    // consecutive half-width blocks share a row on large screens
    var rows = [], cur = null;
    p.blocks.forEach(function (b) { var html = block(b, s); if (!html) return; if (b.width === "half") { if (cur && cur.length < 2) { cur.push(html); } else { cur = [html]; rows.push(cur); } } else { cur = null; rows.push(html); } });
    h += rows.map(function (r) { return Array.isArray(r) ? '<div class="svc-row svc-row--split">' + r.map(function (x) { return '<div class="svc-col">' + x + "</div>"; }).join("") + "</div>" : '<div class="svc-row">' + r + "</div>"; }).join("");
    root.innerHTML = h;
  }
  if (!params.get("id")) { root.innerHTML = '<p class="muted">' + esc(t.unavailable) + "</p>"; return; }
  var q = "/api/instant-services/catalogue/" + encodeURIComponent(params.get("id")) + "/page?lang=" + encodeURIComponent(lang) + (params.get("preview") ? "&preview=" + encodeURIComponent(params.get("preview")) : "");
  (window.portalFetch ? window.portalFetch(q, { method: "GET" }) : fetch(q)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(render).catch(function () {
    root.innerHTML = '<p class="muted">' + esc(t.unavailable) + '</p><p><a href="' + (PREFIX[lang] || "") + '/instant-services/">' + esc(t.back) + "</a></p>";
  });
})();
