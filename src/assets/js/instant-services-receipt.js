(function () {
  "use strict";

  // Customer-facing transaction record (Part VII §17 of the Order & Book
  // Online directive). Read-only: every field comes straight from
  // GET /api/instant-services/orders/:id/receipt (worker/src/routes/
  // checkoutCustomer.js handleGetOrderReceipt), which already strips any
  // itemized fee breakdown and translates raw payment/refund status into
  // receipt-safe wording (never "paid" before staff actually verify it).
  // "Downloadable or printable" is the browser's own Print/Save-as-PDF,
  // reusing this page rather than a second rendering pipeline -- see the
  // @media print rule in style.css that hides nav/footer/chrome here.
  var CANONICAL_LANGUAGES = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];

  var STRINGS = {
    en: {
      loading: "Loading your receipt...", errorGeneric: "This receipt could not be loaded. Please try again, or contact us directly.",
      nextStepsHeading: "What happens next", heading: "Receipt", referenceLabel: "Reference", dateLabel: "Date", customerLabel: "Customer",
      itemLabel: "Item", totalLabel: "Total", paymentStatusLabel: "Payment Status",
      deliveryLabel: "Delivery Charge", deliveryStatusLabel: "Delivery Payment Status",
      bookingHeading: "Booking Details", bookingFlightLabel: "Flight", bookingStatusLabel: "Booking Status",
      refundStatusLabel: "Refund Status", refundAmountLabel: "Refund Amount",
      separateGovernmentFeesNotice: "Government fees for this service vary and are assessed separately by the Bureau of Immigration, so they are not included in this price. FIS will tell you the exact amount and ask for it separately before paying it on your behalf — you are never charged without notice. International delivery charges are quoted separately.",
      allInclusiveNotice: "Listed prices include applicable government fees. International delivery charges are quoted separately.",
      scopeIncludedLabel: "Included in this price", scopeExcludedLabel: "Not included", scopeAgreementNote: "Anything not included is quoted and agreed with you before any additional charge.",
      printButton: "Print / Save as PDF",
      selectedProcessingOptionLabel: "Selected Processing Option",
      expressProcessingLabel: "Express Processing", regularProcessingLabel: "Regular Processing",
      estimatedProcessingTimeLabel: "Estimated processing time", businessDaysLabel: "business days",
      deliveryFreeDomesticLabel: "Free domestic delivery confirmed.",
      deliveryInternationalPendingLabel: "International delivery — charges to be quoted separately.",
    },
    "zh-CN": {
      loading: "正在加载您的收据...", errorGeneric: "无法加载此收据，请重试或直接与我们联系。",
      nextStepsHeading: "后续步骤", heading: "收据", referenceLabel: "参考编号", dateLabel: "日期", customerLabel: "客户",
      itemLabel: "项目", totalLabel: "总计", paymentStatusLabel: "付款状态",
      deliveryLabel: "邮寄费用", deliveryStatusLabel: "邮寄费用付款状态",
      bookingHeading: "预约详情", bookingFlightLabel: "航班", bookingStatusLabel: "预约状态",
      refundStatusLabel: "退款状态", refundAmountLabel: "退款金额",
      separateGovernmentFeesNotice: "本服务的政府费用因个案而异，由移民局另行核定，因此不包含在此价格中。FIS 会在代您缴纳前告知确切金额并另行收取——绝不会在未通知的情况下向您收费。国际配送费用另行报价。",
      allInclusiveNotice: "所列价格已包含适用的政府费用。国际配送费用另行报价。",
      scopeIncludedLabel: "此价格包含", scopeExcludedLabel: "不包含", scopeAgreementNote: "任何不包含的项目，都会在额外收费前向您报价并征得您的同意。",
      printButton: "打印/另存为 PDF",
      selectedProcessingOptionLabel: "已选处理方式",
      expressProcessingLabel: "加急处理", regularProcessingLabel: "普通处理",
      estimatedProcessingTimeLabel: "预计处理时间", businessDaysLabel: "个工作日",
      deliveryFreeDomesticLabel: "已确认国内免费配送。",
      deliveryInternationalPendingLabel: "国际配送——费用将另行报价。",
    },
    "zh-Hant": {
      loading: "正在載入您的收據...", errorGeneric: "無法載入此收據，請重試或直接與我們聯絡。",
      nextStepsHeading: "後續步驟", heading: "收據", referenceLabel: "參考編號", dateLabel: "日期", customerLabel: "客戶",
      itemLabel: "項目", totalLabel: "總計", paymentStatusLabel: "付款狀態",
      deliveryLabel: "郵寄費用", deliveryStatusLabel: "郵寄費用付款狀態",
      bookingHeading: "預約詳情", bookingFlightLabel: "航班", bookingStatusLabel: "預約狀態",
      refundStatusLabel: "退款狀態", refundAmountLabel: "退款金額",
      separateGovernmentFeesNotice: "本服務的政府費用因個案而異，由移民局另行核定，因此不包含在此價格中。FIS 會在代您繳納前告知確切金額並另行收取——絕不會在未通知的情況下向您收費。國際配送費用另行報價。",
      allInclusiveNotice: "所列價格已包含適用的政府費用。國際配送費用另行報價。",
      scopeIncludedLabel: "此價格包含", scopeExcludedLabel: "不包含", scopeAgreementNote: "任何不包含的項目，都會在額外收費前向您報價並徵得您的同意。",
      printButton: "列印/另存為 PDF",
      selectedProcessingOptionLabel: "已選處理方式",
      expressProcessingLabel: "加急處理", regularProcessingLabel: "一般處理",
      estimatedProcessingTimeLabel: "預計處理時間", businessDaysLabel: "個工作日",
      deliveryFreeDomesticLabel: "已確認國內免費配送。",
      deliveryInternationalPendingLabel: "國際配送——費用將另行報價。",
    },
    ko: {
      loading: "영수증을 불러오는 중입니다...", errorGeneric: "영수증을 불러올 수 없습니다. 다시 시도하시거나 저희에게 직접 문의해 주십시오.",
      nextStepsHeading: "다음 단계", heading: "영수증", referenceLabel: "참조번호", dateLabel: "날짜", customerLabel: "고객",
      itemLabel: "항목", totalLabel: "합계", paymentStatusLabel: "결제 상태",
      deliveryLabel: "배송비", deliveryStatusLabel: "배송비 결제 상태",
      bookingHeading: "예약 상세정보", bookingFlightLabel: "항공편", bookingStatusLabel: "예약 상태",
      refundStatusLabel: "환불 상태", refundAmountLabel: "환불 금액",
      separateGovernmentFeesNotice: "이 서비스의 정부 수수료는 사례마다 다르며 출입국관리청이 별도로 산정하므로 이 가격에 포함되어 있지 않습니다. FIS가 대신 납부하기 전에 정확한 금액을 안내하고 별도로 청구합니다. 사전 안내 없이 청구되는 일은 없습니다. 국제 배송료는 별도로 견적됩니다.",
      allInclusiveNotice: "표시된 가격에는 해당 정부 수수료가 포함되어 있습니다. 국제 배송료는 별도로 견적됩니다.",
      scopeIncludedLabel: "이 가격에 포함", scopeExcludedLabel: "불포함", scopeAgreementNote: "포함되지 않은 항목은 추가 요금을 청구하기 전에 견적을 안내하고 동의를 받습니다.",
      printButton: "인쇄/PDF로 저장",
      selectedProcessingOptionLabel: "선택한 처리 옵션",
      expressProcessingLabel: "신속 처리", regularProcessingLabel: "일반 처리",
      estimatedProcessingTimeLabel: "예상 처리 기간", businessDaysLabel: "영업일",
      deliveryFreeDomesticLabel: "국내 무료 배송이 확정되었습니다.",
      deliveryInternationalPendingLabel: "국제 배송 — 요금은 별도로 안내됩니다.",
    },
    ja: {
      loading: "領収書を読み込んでいます...", errorGeneric: "領収書を読み込めませんでした。もう一度お試しいただくか、直接お問い合わせください。",
      nextStepsHeading: "今後の流れ", heading: "領収書", referenceLabel: "参照番号", dateLabel: "日付", customerLabel: "お客様",
      itemLabel: "項目", totalLabel: "合計", paymentStatusLabel: "お支払い状況",
      deliveryLabel: "配送料", deliveryStatusLabel: "配送料のお支払い状況",
      bookingHeading: "予約詳細", bookingFlightLabel: "便名", bookingStatusLabel: "予約状況",
      refundStatusLabel: "返金状況", refundAmountLabel: "返金額",
      separateGovernmentFeesNotice: "このサービスの政府手数料は案件ごとに異なり、入国管理局が別途算定するため、この価格には含まれていません。FISがお客様に代わって納付する前に正確な金額をお知らせし、別途ご請求します。事前のご案内なしに請求することはありません。海外配送料は別途お見積りいたします。",
      allInclusiveNotice: "表示されている価格には適用される政府手数料が含まれています。海外配送料は別途お見積りいたします。",
      scopeIncludedLabel: "この価格に含まれるもの", scopeExcludedLabel: "含まれないもの", scopeAgreementNote: "含まれないものについては、追加料金が発生する前にお見積もりし、ご同意をいただきます。",
      printButton: "印刷 / PDFとして保存",
      selectedProcessingOptionLabel: "選択した処理オプション",
      expressProcessingLabel: "エクスプレス処理", regularProcessingLabel: "通常処理",
      estimatedProcessingTimeLabel: "処理予定期間", businessDaysLabel: "営業日",
      deliveryFreeDomesticLabel: "国内配送は無料で確定しています。",
      deliveryInternationalPendingLabel: "海外配送 — 料金は別途お見積りいたします。",
    },
    vi: {
      loading: "Đang tải biên lai của quý khách...", errorGeneric: "Không thể tải biên lai này. Vui lòng thử lại hoặc liên hệ trực tiếp với chúng tôi.",
      nextStepsHeading: "Các bước tiếp theo", heading: "Biên Lai", referenceLabel: "Mã Tham Chiếu", dateLabel: "Ngày", customerLabel: "Khách Hàng",
      itemLabel: "Mục", totalLabel: "Tổng Cộng", paymentStatusLabel: "Trạng Thái Thanh Toán",
      deliveryLabel: "Phí Giao Hàng", deliveryStatusLabel: "Trạng Thái Thanh Toán Phí Giao Hàng",
      bookingHeading: "Chi Tiết Đặt Lịch", bookingFlightLabel: "Chuyến Bay", bookingStatusLabel: "Trạng Thái Đặt Lịch",
      refundStatusLabel: "Trạng Thái Hoàn Tiền", refundAmountLabel: "Số Tiền Hoàn Lại",
      separateGovernmentFeesNotice: "Phí chính phủ của dịch vụ này khác nhau tùy trường hợp và do Cục Di trú tính riêng, vì vậy không bao gồm trong giá này. FIS sẽ thông báo số tiền chính xác và yêu cầu thanh toán riêng trước khi nộp thay quý khách — quý khách không bao giờ bị tính phí mà không được báo trước. Phí giao hàng quốc tế sẽ được báo giá riêng.",
      allInclusiveNotice: "Giá niêm yết đã bao gồm các phí chính phủ áp dụng. Phí giao hàng quốc tế sẽ được báo giá riêng.",
      scopeIncludedLabel: "Đã bao gồm trong giá này", scopeExcludedLabel: "Không bao gồm", scopeAgreementNote: "Mọi hạng mục không bao gồm sẽ được báo giá và có sự đồng ý của quý khách trước khi tính thêm phí.",
      printButton: "In / Lưu dưới dạng PDF",
      selectedProcessingOptionLabel: "Hình Thức Xử Lý Đã Chọn",
      expressProcessingLabel: "Xử Lý Nhanh", regularProcessingLabel: "Xử Lý Thường",
      estimatedProcessingTimeLabel: "Thời gian xử lý dự kiến", businessDaysLabel: "ngày làm việc",
      deliveryFreeDomesticLabel: "Đã xác nhận giao hàng nội địa miễn phí.",
      deliveryInternationalPendingLabel: "Giao hàng quốc tế — phí sẽ được báo giá riêng.",
    },
  };

  // the scope the price covered, as agreed when the price was frozen (IMP-04)
  function receiptScopeHtml(data) {
    var sc = data.priceSnapshot && data.priceSnapshot.scope;
    var x = sc ? (sc[lang] || sc.en) : null;
    if (!x || (!x.inclusions.length && !x.exclusions.length)) return "";
    var list = function (items) { return "<ul>" + items.map(function (v) { return "<li>" + escapeHtml(v) + "</li>"; }).join("") + "</ul>"; };
    return '<div class="context-note" data-receipt-scope>' +
      (x.inclusions.length ? "<p><strong>" + escapeHtml(t(lang, "scopeIncludedLabel")) + "</strong></p>" + list(x.inclusions) : "") +
      (x.exclusions.length ? "<p><strong>" + escapeHtml(t(lang, "scopeExcludedLabel")) + "</strong></p>" + list(x.exclusions) + '<p class="muted">' + escapeHtml(t(lang, "scopeAgreementNote")) + "</p>" : "") + "</div>";
  }
  function t(lang, key) {
    return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
  }

  function escapeHtml(str) {
    var div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  function formatPhp(amount) {
    var pesos = Number(amount) || 0;
    return "₱" + pesos.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso.replace(" ", "T") + "Z").toLocaleString();
    } catch (e) {
      return iso;
    }
  }

  var root = document.getElementById("instant-services-receipt-content");
  if (!root) return;

  var params = new URLSearchParams(window.location.search);
  var orderId = params.get("order");
  var lang = CANONICAL_LANGUAGES.indexOf(params.get("lang")) !== -1 ? params.get("lang") : "en";
  document.documentElement.lang = lang;

  if (!orderId) {
    root.innerHTML = '<p class="form-status" role="alert">' + escapeHtml(t(lang, "errorGeneric")) + "</p>";
    return;
  }

  root.innerHTML = '<p class="muted">' + escapeHtml(t(lang, "loading")) + "</p>";

  window
    .portalFetch("/api/instant-services/orders/" + orderId + "/receipt")
    .then(function (resp) {
      if (!resp.ok) return Promise.reject(new Error("not_found"));
      return resp.json();
    })
    .then(function (data) {
      var totalHtml = data.priceSnapshot
        ? "<tr><td>" + escapeHtml((data.service && data.service.priceLabel) || t(lang, "itemLabel")) + "</td><td>" + formatPhp(data.priceSnapshot.totalPhpCentavos / 100) + "</td></tr>" +
          "<tr><td><strong>" + escapeHtml(t(lang, "totalLabel")) + "</strong></td><td><strong>" + formatPhp(data.priceSnapshot.totalPhpCentavos / 100) + "</strong></td></tr>"
        : "";

      // The frozen, terms-at-purchase tier/lead-time/delivery figures --
      // never recomputed from the current catalogue, since a historical
      // receipt must keep showing what the customer actually paid for.
      var tierHtml = "";
      if (data.priceSnapshot && data.priceSnapshot.tierLabel) {
        var snap = data.priceSnapshot;
        var tierLabel = snap.processingTier === "express" ? t(lang, "expressProcessingLabel") : t(lang, "regularProcessingLabel");
        tierHtml =
          "<p><strong>" + escapeHtml(t(lang, "selectedProcessingOptionLabel")) + ":</strong> " + escapeHtml(tierLabel) + "</p>" +
          (snap.minBusinessDays != null && snap.maxBusinessDays != null
            ? "<p><strong>" + escapeHtml(t(lang, "estimatedProcessingTimeLabel")) + ":</strong> " + snap.minBusinessDays + "–" + snap.maxBusinessDays + " " + escapeHtml(t(lang, "businessDaysLabel")) + "</p>" +
              (data.service && data.service.processingBasisText ? '<p class="muted" data-processing-basis>' + escapeHtml(data.service.processingBasisText) + "</p>" : "")
            : "") +
          (snap.delivery
            ? "<p>" + escapeHtml(t(lang, snap.delivery.isInternational ? "deliveryInternationalPendingLabel" : "deliveryFreeDomesticLabel")) + "</p>"
            : "");
      }

      var bookingHtml = data.booking
        ? '<div class="card no-print-border">' +
          "<h3>" + escapeHtml(t(lang, "bookingHeading")) + "</h3>" +
          "<p><strong>" + escapeHtml(t(lang, "bookingFlightLabel")) + ":</strong> " + escapeHtml(data.booking.airline) + " " + escapeHtml(data.booking.flightNumber) +
          " &mdash; " + escapeHtml(data.booking.scheduledLocalDate) + " " + escapeHtml(data.booking.scheduledLocalTime) + "</p>" +
          "<p><strong>" + escapeHtml(t(lang, "bookingStatusLabel")) + ":</strong> " + escapeHtml(data.booking.statusLabel) + "</p>" +
          (data.booking.refundStatus
            ? "<p><strong>" + escapeHtml(t(lang, "refundStatusLabel")) + ":</strong> " + escapeHtml(data.booking.refundStatusLabel) +
              (data.booking.refundAmountPhpCentavos != null ? " (" + escapeHtml(t(lang, "refundAmountLabel")) + ": " + formatPhp(data.booking.refundAmountPhpCentavos / 100) + ")" : "") +
              "</p>"
            : "") +
          "</div>"
        : "";

      var deliveryHtml = data.delivery
        ? "<tr><td>" + escapeHtml(t(lang, "deliveryLabel")) + "</td><td>" + formatPhp(data.delivery.amountPhp) + "</td></tr>" +
          "<tr><td>" + escapeHtml(t(lang, "deliveryStatusLabel")) + "</td><td>" + escapeHtml(data.delivery.statusText) + "</td></tr>"
        : "";

      root.innerHTML =
        '<div class="card">' +
        "<h1>" + escapeHtml(t(lang, "heading")) + "</h1>" +
        "<p><strong>" + escapeHtml(t(lang, "referenceLabel")) + ":</strong> " + escapeHtml(data.reference) + "</p>" +
        "<p><strong>" + escapeHtml(t(lang, "dateLabel")) + ":</strong> " + escapeHtml(formatDate(data.createdAt)) + "</p>" +
        "<p><strong>" + escapeHtml(t(lang, "customerLabel")) + ":</strong> " + escapeHtml(data.customerName) + "</p>" +
        (data.service ? "<p><strong>" + escapeHtml(t(lang, "itemLabel")) + ":</strong> " + escapeHtml(data.service.title) + "</p>" : "") +
        '<table class="instant-services-price-table">' + totalHtml + deliveryHtml + "</table>" +
        tierHtml +
        receiptScopeHtml(data) +
        '<p class="muted" data-government-fees="' + escapeHtml((data.service && data.service.governmentCharges) || "included") + '">' + escapeHtml(t(lang, data.service && data.service.governmentCharges === "assessed_separately" ? "separateGovernmentFeesNotice" : "allInclusiveNotice")) + "</p>" +
        "<p><strong>" + escapeHtml(t(lang, "paymentStatusLabel")) + ":</strong> " + escapeHtml(data.payment.statusText) + "</p>" +
        "</div>" +
        bookingHtml +
        (data.postPurchaseInstructions ? '<div class="card" data-receipt-next-steps><h2>' + escapeHtml(t(lang, "nextStepsHeading")) + '</h2><p style="white-space:pre-line">' + escapeHtml(data.postPurchaseInstructions) + "</p></div>" : "") +
        '<p class="no-print"><button type="button" class="btn btn-secondary" id="instant-services-receipt-print">' + escapeHtml(t(lang, "printButton")) + "</button></p>";

      var printButton = document.getElementById("instant-services-receipt-print");
      if (printButton) printButton.addEventListener("click", function () { window.print(); });
    })
    .catch(function () {
      root.innerHTML = '<p class="form-status" role="alert">' + escapeHtml(t(lang, "errorGeneric")) + "</p>";
    });
})();
