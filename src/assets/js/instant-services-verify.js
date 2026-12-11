(function () {
  "use strict";

  // Mirrors portal-verify.js exactly -- this redeems the token through the
  // SAME, unmodified /api/auth/verify endpoint (no Instant-Services-specific
  // verification route exists, by design). The only difference is where it
  // sends the customer afterwards: back into their own order's application
  // flow, carrying the language they started in, rather than the generic
  // Client Portal landing page.
  var STRINGS = {
    en: {
      heading: "Confirming Your Request",
      confirming: "Please wait while we confirm your request...",
      confirmed: "Confirmed. Redirecting...",
      missing: "This confirmation link is incomplete. Please start again from the Order & Book Online page.",
      invalid: "This confirmation link is invalid or has expired. Please start again from the Order & Book Online page and we'll send you a new link.",
    },
    "zh-CN": {
      heading: "正在确认您的申请",
      confirming: "正在确认您的申请，请稍候……",
      confirmed: "已确认，正在跳转……",
      missing: "此确认链接不完整。请从“在线订购与预约”页面重新开始。",
      invalid: "此确认链接无效或已过期。请从“在线订购与预约”页面重新开始，我们会向您发送新的链接。",
    },
    "zh-Hant": {
      heading: "正在確認您的申請",
      confirming: "正在確認您的申請，請稍候……",
      confirmed: "已確認，正在跳轉……",
      missing: "此確認連結不完整。請從「線上訂購與預約」頁面重新開始。",
      invalid: "此確認連結無效或已過期。請從「線上訂購與預約」頁面重新開始，我們會寄送新的連結給您。",
    },
    ko: {
      heading: "요청을 확인하는 중입니다",
      confirming: "요청을 확인하는 동안 잠시 기다려 주십시오...",
      confirmed: "확인되었습니다. 이동 중입니다...",
      missing: "이 확인 링크가 완전하지 않습니다. '온라인 주문·예약' 페이지에서 다시 시작해 주십시오.",
      invalid: "이 확인 링크가 유효하지 않거나 만료되었습니다. '온라인 주문·예약' 페이지에서 다시 시작하시면 새 링크를 보내드립니다.",
    },
    ja: {
      heading: "お申し込みを確認しています",
      confirming: "お申し込みを確認しています。しばらくお待ちください...",
      confirmed: "確認しました。移動しています...",
      missing: "この確認リンクは不完全です。「オンライン注文・予約」ページからもう一度お手続きください。",
      invalid: "この確認リンクは無効か、有効期限が切れています。「オンライン注文・予約」ページからもう一度お手続きいただくと、新しいリンクをお送りします。",
    },
    vi: {
      heading: "Đang Xác Nhận Yêu Cầu Của Quý Khách",
      confirming: "Vui lòng đợi trong khi chúng tôi xác nhận yêu cầu của quý khách...",
      confirmed: "Đã xác nhận. Đang chuyển hướng...",
      missing: "Liên kết xác nhận này không đầy đủ. Vui lòng bắt đầu lại từ trang Đặt Hàng & Đặt Lịch Trực Tuyến.",
      invalid: "Liên kết xác nhận này không hợp lệ hoặc đã hết hạn. Vui lòng bắt đầu lại từ trang Đặt Hàng & Đặt Lịch Trực Tuyến và chúng tôi sẽ gửi cho quý khách liên kết mới.",
    },
  };

  var status = document.getElementById("instant-services-verify-status");
  var params = new URLSearchParams(window.location.search);
  var token = params.get("token");
  var orderId = params.get("order");
  var lang = STRINGS[params.get("lang")] ? params.get("lang") : "en";
  function t(key) { return STRINGS[lang][key]; }

  document.documentElement.lang = lang;
  var heading = document.querySelector("h1");
  if (heading) heading.textContent = t("heading");
  status.textContent = t("confirming");

  if (!token || !orderId) {
    status.textContent = t("missing");
    return;
  }

  window
    .portalFetch("/api/auth/verify", { method: "POST", body: JSON.stringify({ token: token }) })
    .then(function (resp) {
      if (!resp.ok) return Promise.reject();
      status.textContent = t("confirmed");
      window.location.href = "/instant-services/apply/?order=" + encodeURIComponent(orderId) + "&lang=" + encodeURIComponent(lang);
    })
    .catch(function () {
      // The API's own error text is English-only; the localized message
      // says the same thing (invalid or expired) and what to do next.
      status.textContent = t("invalid");
    });
})();
