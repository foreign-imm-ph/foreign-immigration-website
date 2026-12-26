// Client Portal: complimentary application photograph (Dec 2026).
// Shown for a document request of kind "photo" only (the service or form
// requires one). Three choices: take a photo with the phone camera against
// a plain white wall, upload a recent digital ID photo, or provide it later.
// Nothing here blocks submission or payment. FIS staff prepare, print and
// attach the photograph; the customer's original is kept unchanged.
(function () {
  var S = {
    en: {
      title: "Your ID photograph — prepared and printed by FIS at no extra charge",
      intro: "No studio visit needed. Take a photo with your phone, or upload a recent ID photo. FIS checks it, sizes it to 2 × 2 inches and prints it for your application.",
      take: "Take a photo now", upload: "Upload an existing photo", later: "I will provide it later",
      laterDone: "Noted — you can add your photograph here at any time. Your application continues meanwhile.",
      uploaded: "Thank you — FIS will check your photograph and let you know if a new one is needed.",
      replace: "FIS needs a new photograph:", failed: "The photo could not be uploaded. Please use a JPEG or PNG image and try again.",
      howTitle: "How to take a good ID photo with your phone",
      tips: [
        ["wall", "Stand about 50 cm in front of a plain white wall or door. No patterns, furniture or other people."],
        ["light", "Face a window or bright light so your face is evenly lit, with no shadows on your face or behind you. Avoid the camera flash."],
        ["camera", "Ask someone to hold the phone at your eye level about 1–1.5 m away, using the main (rear) camera. Head and shoulders in the frame, phone upright."],
        ["face", "Look straight at the camera with a neutral expression, eyes open and mouth closed. Keep your hair away from your face."],
        ["eyewear", "Remove glasses, coloured contact lenses, hats and head coverings (religious head coverings: FIS will advise)."],
        ["quality", "A sharp, recent colour photo (taken within the last 3 months). No filters, beauty modes, edits or screenshots — send the original file."],
      ],
    },
    "zh-CN": {
      title: "您的证件照——由FIS免费制作并打印",
      intro: "无需前往照相馆。用手机拍摄，或上传近期证件照。FIS会检查照片、裁剪为2×2英寸并为您的申请打印。",
      take: "立即拍照", upload: "上传已有照片", later: "稍后提供",
      laterDone: "已记录——您可以随时在此添加照片。您的申请会照常进行。",
      uploaded: "谢谢——FIS会检查您的照片，如需重新提供会通知您。",
      replace: "FIS需要新的照片：", failed: "照片上传失败。请使用JPEG或PNG图片后重试。",
      howTitle: "如何用手机拍出合格的证件照",
      tips: [
        ["wall", "站在纯白色墙面或门前约50厘米处。背景不要有图案、家具或其他人。"],
        ["light", "面向窗户或明亮光源，使面部光线均匀，脸上和身后都没有阴影。请勿使用闪光灯。"],
        ["camera", "请他人用后置主摄像头，在与您眼睛齐平、约1–1.5米的位置拍摄。头部和肩膀入镜，手机竖拿。"],
        ["face", "直视镜头，表情自然，睁开眼睛，闭上嘴巴。头发不要遮挡面部。"],
        ["eyewear", "摘下眼镜、彩色隐形眼镜、帽子和头饰（宗教头饰：FIS会另行说明）。"],
        ["quality", "清晰的近期彩色照片（3个月内拍摄）。不要使用滤镜、美颜、编辑或截图——请发送原始文件。"],
      ],
    },
    "zh-Hant": {
      title: "您的證件照——由FIS免費製作並列印",
      intro: "無需前往照相館。用手機拍攝，或上傳近期證件照。FIS會檢查照片、裁切為2×2吋並為您的申請列印。",
      take: "立即拍照", upload: "上傳現有照片", later: "稍後提供",
      laterDone: "已記錄——您可以隨時在此新增照片。您的申請會照常進行。",
      uploaded: "謝謝——FIS會檢查您的照片，如需重新提供會通知您。",
      replace: "FIS需要新的照片：", failed: "照片上傳失敗。請使用JPEG或PNG圖片後重試。",
      howTitle: "如何用手機拍出合格的證件照",
      tips: [
        ["wall", "站在純白色牆面或門前約50公分處。背景不要有圖案、家具或其他人。"],
        ["light", "面向窗戶或明亮光源，使面部光線均勻，臉上和身後都沒有陰影。請勿使用閃光燈。"],
        ["camera", "請他人用後置主鏡頭，在與您眼睛齊平、約1–1.5公尺的位置拍攝。頭部和肩膀入鏡，手機直拿。"],
        ["face", "直視鏡頭，表情自然，睜開眼睛，閉上嘴巴。頭髮不要遮住臉。"],
        ["eyewear", "摘下眼鏡、彩色隱形眼鏡、帽子和頭飾（宗教頭飾：FIS會另行說明）。"],
        ["quality", "清晰的近期彩色照片（3個月內拍攝）。不要使用濾鏡、美顏、編輯或截圖——請傳送原始檔案。"],
      ],
    },
    ko: {
      title: "증명사진 — FIS가 무료로 준비하고 인화해 드립니다",
      intro: "사진관에 가실 필요가 없습니다. 휴대폰으로 촬영하거나 최근 증명사진을 업로드하세요. FIS가 확인 후 2×2인치로 맞추어 신청서용으로 인화합니다.",
      take: "지금 촬영하기", upload: "기존 사진 업로드", later: "나중에 제출",
      laterDone: "확인되었습니다. 언제든지 여기에서 사진을 추가하실 수 있으며, 신청은 그대로 진행됩니다.",
      uploaded: "감사합니다. FIS가 사진을 확인하고 새 사진이 필요하면 알려 드립니다.",
      replace: "FIS에서 새 사진이 필요합니다:", failed: "사진을 업로드하지 못했습니다. JPEG 또는 PNG 이미지로 다시 시도해 주세요.",
      howTitle: "휴대폰으로 좋은 증명사진 찍는 방법",
      tips: [
        ["wall", "흰색 벽이나 문 앞 약 50cm 거리에 서세요. 무늬, 가구, 다른 사람이 없어야 합니다."],
        ["light", "창문이나 밝은 조명을 마주 보아 얼굴에 빛이 고르게 닿도록 하고, 얼굴과 뒤쪽에 그림자가 없게 하세요. 플래시는 사용하지 마세요."],
        ["camera", "다른 사람이 후면 카메라로 눈높이에서 약 1–1.5m 거리에서 촬영해 주세요. 머리와 어깨가 나오도록 휴대폰을 세로로 드세요."],
        ["face", "카메라를 정면으로 보고 자연스러운 표정으로 눈을 뜨고 입을 다무세요. 머리카락이 얼굴을 가리지 않게 하세요."],
        ["eyewear", "안경, 컬러 콘택트렌즈, 모자와 머리 장식을 벗어 주세요 (종교적 머리 덮개는 FIS가 안내해 드립니다)."],
        ["quality", "선명한 최근 컬러 사진(3개월 이내). 필터, 뷰티 모드, 편집, 스크린샷은 안 됩니다 — 원본 파일을 보내 주세요."],
      ],
    },
    ja: {
      title: "証明写真 — FISが無料で準備・印刷します",
      intro: "写真館に行く必要はありません。スマートフォンで撮影するか、最近の証明写真をアップロードしてください。FISが確認し、2×2インチに整えて申請用に印刷します。",
      take: "今すぐ撮影する", upload: "手元の写真をアップロード", later: "後で提出する",
      laterDone: "承知しました。写真はいつでもここから追加できます。申請はそのまま進みます。",
      uploaded: "ありがとうございます。FISが写真を確認し、撮り直しが必要な場合はお知らせします。",
      replace: "FISから新しい写真のお願いがあります：", failed: "写真をアップロードできませんでした。JPEGまたはPNG画像でもう一度お試しください。",
      howTitle: "スマートフォンできれいな証明写真を撮る方法",
      tips: [
        ["wall", "無地の白い壁やドアの前、約50cmの位置に立ってください。模様、家具、ほかの人が写らないようにします。"],
        ["light", "窓や明るい照明の方を向き、顔に均一に光が当たるようにして、顔や後ろに影ができないようにします。フラッシュは使わないでください。"],
        ["camera", "ほかの方に背面のメインカメラで、目の高さ・約1〜1.5mの距離から撮影してもらいます。頭と肩が入るよう、スマートフォンは縦向きで。"],
        ["face", "カメラを正面から見て、自然な表情で目を開け、口を閉じます。髪が顔にかからないようにします。"],
        ["eyewear", "眼鏡、カラーコンタクト、帽子や髪飾りを外してください（宗教上のかぶり物はFISからご案内します）。"],
        ["quality", "鮮明な最近のカラー写真（3か月以内）。フィルター、美肌モード、加工、スクリーンショットは不可です。元のファイルをお送りください。"],
      ],
    },
    vi: {
      title: "Ảnh thẻ của quý khách — FIS chuẩn bị và in miễn phí",
      intro: "Không cần đến tiệm ảnh. Hãy chụp bằng điện thoại hoặc tải lên ảnh thẻ gần đây. FIS sẽ kiểm tra, chỉnh về cỡ 2 × 2 inch và in cho hồ sơ của quý khách.",
      take: "Chụp ảnh ngay", upload: "Tải lên ảnh có sẵn", later: "Tôi sẽ gửi sau",
      laterDone: "Đã ghi nhận — quý khách có thể thêm ảnh tại đây bất cứ lúc nào. Hồ sơ vẫn được xử lý bình thường.",
      uploaded: "Cảm ơn quý khách — FIS sẽ kiểm tra ảnh và báo nếu cần ảnh mới.",
      replace: "FIS cần ảnh mới:", failed: "Không tải được ảnh. Vui lòng dùng ảnh JPEG hoặc PNG và thử lại.",
      howTitle: "Cách chụp ảnh thẻ đạt chuẩn bằng điện thoại",
      tips: [
        ["wall", "Đứng cách bức tường hoặc cửa màu trắng trơn khoảng 50 cm. Không có hoa văn, đồ đạc hay người khác."],
        ["light", "Quay mặt về phía cửa sổ hoặc nguồn sáng để mặt được chiếu sáng đều, không có bóng trên mặt hay phía sau. Không dùng đèn flash."],
        ["camera", "Nhờ người khác cầm điện thoại ngang tầm mắt, cách khoảng 1–1,5 m, dùng camera chính phía sau. Đầu và vai nằm trong khung, cầm máy dọc."],
        ["face", "Nhìn thẳng vào máy ảnh, nét mặt tự nhiên, mắt mở, miệng khép. Tóc không che mặt."],
        ["eyewear", "Tháo kính, kính áp tròng màu, mũ và khăn đội đầu (khăn đội đầu tôn giáo: FIS sẽ hướng dẫn)."],
        ["quality", "Ảnh màu rõ nét, gần đây (chụp trong vòng 3 tháng). Không dùng bộ lọc, chế độ làm đẹp, chỉnh sửa hay ảnh chụp màn hình — hãy gửi tệp gốc."],
      ],
    },
  };

  // Simple line illustrations (decorative; the text carries the instruction)
  var ICON = {
    wall: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="6" width="52" height="52" rx="3" fill="#fff" stroke="#9aa89f"/><circle cx="32" cy="27" r="9" fill="none" stroke="#0D3D25" stroke-width="2"/><path d="M16 56c2-10 9-15 16-15s14 5 16 15" fill="none" stroke="#0D3D25" stroke-width="2"/></svg>',
    light: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="14" cy="16" r="6" fill="#C3963B"/><path d="M22 18l10 6M20 26l10 2M22 10l10-2" stroke="#C3963B" stroke-width="2"/><circle cx="44" cy="30" r="9" fill="none" stroke="#0D3D25" stroke-width="2"/><path d="M30 58c2-9 8-13 14-13s12 4 14 13" fill="none" stroke="#0D3D25" stroke-width="2"/></svg>',
    camera: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="20" width="14" height="24" rx="2" fill="none" stroke="#0D3D25" stroke-width="2"/><path d="M22 32h16" stroke="#9aa89f" stroke-dasharray="3 3" stroke-width="2"/><circle cx="48" cy="26" r="7" fill="none" stroke="#0D3D25" stroke-width="2"/><path d="M38 52c2-8 6-11 10-11s8 3 10 11" fill="none" stroke="#0D3D25" stroke-width="2"/></svg>',
    face: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="20" fill="none" stroke="#0D3D25" stroke-width="2"/><circle cx="25" cy="28" r="2" fill="#0D3D25"/><circle cx="39" cy="28" r="2" fill="#0D3D25"/><path d="M26 41h12" stroke="#0D3D25" stroke-width="2"/></svg>',
    eyewear: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="22" cy="30" r="8" fill="none" stroke="#0D3D25" stroke-width="2"/><circle cx="42" cy="30" r="8" fill="none" stroke="#0D3D25" stroke-width="2"/><path d="M30 30h4" stroke="#0D3D25" stroke-width="2"/><path d="M10 52L54 8" stroke="#b3261e" stroke-width="3"/></svg>',
    quality: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="10" width="44" height="44" rx="4" fill="none" stroke="#0D3D25" stroke-width="2"/><path d="M20 33l8 8 16-18" fill="none" stroke="#2e7d32" stroke-width="3"/></svg>',
  };

  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }

  // Returns the HTML for one photo request (inside the documents list).
  function html(dr, lang) {
    var t = S[lang] || S.en;
    var pending = dr.status === "requested";
    var state = "";
    if (dr.replacementReason && pending) state = '<p class="portal-photo-replace" role="alert"><strong>' + esc(t.replace) + "</strong> " + esc(dr.replacementReason) + "</p>";
    else if (dr.status === "submitted" || dr.status === "received") state = '<p class="portal-photo-ok">' + esc(t.uploaded) + "</p>";
    else if (dr.customerChoice === "later") state = '<p class="muted">' + esc(t.laterDone) + "</p>";
    var actions = pending
      ? '<div class="portal-photo-actions">' +
        '<label class="btn btn-primary btn-sm portal-photo-btn">' + esc(t.take) + '<input type="file" accept="image/*" capture="user" class="portal-photo-input" data-photo-mode="camera" data-request-id="' + dr.id + '" hidden></label>' +
        '<label class="btn btn-secondary btn-sm portal-photo-btn">' + esc(t.upload) + '<input type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" class="portal-photo-input" data-photo-mode="upload" data-request-id="' + dr.id + '" hidden></label>' +
        (dr.customerChoice === "later" ? "" : '<button type="button" class="btn btn-secondary btn-sm portal-photo-later" data-request-id="' + dr.id + '">' + esc(t.later) + "</button>") +
        "</div>"
      : "";
    var tips = t.tips.map(function (p) { return '<li class="portal-photo-tip">' + ICON[p[0]] + "<span>" + esc(p[1]) + "</span></li>"; }).join("");
    return '<div class="portal-photo" data-photo-request="' + dr.id + '">' +
      "<h4>" + esc(t.title) + "</h4><p>" + esc(t.intro) + "</p>" + state + actions +
      "<details" + (pending ? " open" : "") + '><summary>' + esc(t.howTitle) + '</summary><ul class="portal-photo-tips">' + tips + "</ul></details>" +
      '<p class="portal-photo-error" role="alert" hidden>' + esc(t.failed) + "</p>" +
      "<style>.portal-photo{border:1px solid #d9e2dc;border-radius:8px;padding:12px;margin:6px 0;background:#f7faf8}.portal-photo h4{margin:0 0 6px}.portal-photo-actions{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.portal-photo-btn{cursor:pointer}.portal-photo-tips{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(15rem,1fr));gap:8px}.portal-photo-tip{display:flex;gap:8px;align-items:flex-start;font-size:.9rem}.portal-photo-tip svg{flex:0 0 44px;width:44px;height:44px}.portal-photo-replace{color:#8a1c12}</style>" +
      "</div>";
  }

  // Wires the controls rendered by html(); upload(path, file) -> Promise<bool>.
  function wire(root, applicationId, upload, reload) {
    root.querySelectorAll(".portal-photo-input").forEach(function (input) {
      input.addEventListener("change", function () {
        var file = input.files[0];
        if (!file) return;
        var box = input.closest(".portal-photo");
        upload("/api/applications/" + applicationId + "/documents?documentRequestId=" + input.dataset.requestId, file).then(function (ok) {
          if (ok) reload();
          else if (box) box.querySelector(".portal-photo-error").hidden = false;
        });
      });
    });
    root.querySelectorAll(".portal-photo-later").forEach(function (btn) {
      btn.addEventListener("click", function () {
        window.portalFetch("/api/applications/" + applicationId + "/document-requests/" + btn.dataset.requestId + "/later", { method: "POST" }).then(function () { reload(); });
      });
    });
  }

  window.FisPhotoRequest = { html: html, wire: wire, strings: S };
})();
