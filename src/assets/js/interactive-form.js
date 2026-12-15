/*
 * FIS interactive official application form renderer.
 *
 * One renderer for customers (Client Portal) and staff (Staff Portal):
 * it draws the ACTUAL official BI form (a pre-rendered background image,
 * asset-level cropped for customers) and places editable controls directly
 * over the form's own boxes, positioned from the layout JSON produced by
 * bi-forms-library/engine/lib/interactive-layout.js (which derives every
 * rect from the existing coordinate-map.json -- no second coordinate
 * schema). Answers stay in the existing shapes: customer answers keyed by
 * question dataKey (+ __unsureFields), staff answers keyed by staff field
 * key. Nothing drawn by this file (highlights, markers, guidance,
 * translations) ever reaches a generated PDF: documents are still produced
 * only by the server-side engine from the saved answers.
 *
 * Loaded as a plain script in the browser (window.FisInteractiveForm) and
 * as a CommonJS module in Node for tests (pure helpers only).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FisInteractiveForm = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
  var MONTH_CODES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  // ---------------------------------------------------------------------
  // Strings. Customer-facing strings exist in all six site languages;
  // staff-mode strings are English (the Staff Portal is English-only).
  // Drafted by FIS engineering -- native-speaker review still pending.
  // ---------------------------------------------------------------------
  var STRINGS = {
    en: {
      sectionOf: "Section {n} of {total}",
      review: "Review and submit",
      supplementary: "A few details for FIS",
      next: "Next section",
      back: "Back",
      done: "Done",
      prevField: "Previous",
      nextField: "Next",
      saving: "Saving…",
      saved: "All changes saved",
      saveFailed: "Not saved yet — will retry",
      showTranslations: "Show translated guidance for this section",
      guidance: "Guidance",
      officialWording: "Official form wording",
      optional: "Optional",
      notSure: "I'm not sure — let FIS help me",
      notSureBadge: "FIS will help",
      fieldMissing: "Please complete this field, or tick “I'm not sure”.",
      sectionIncomplete: "Some required fields in this section are still empty.",
      overflow: "This answer has {n} more character(s) than the {max} boxes on the official form. Shorten it if you can — otherwise FIS staff will review it with you before anything is filed. Nothing is cut off.",
      invalidDate: "This date does not exist. Please check the day, month and year.",
      dateInFuture: "A date of birth cannot be in the future.",
      dayFormat: "Day: 1–31, e.g. 05",
      yearFormat: "Year: 4 digits, e.g. 1990",
      monthFormat: "Month: choose from the list",
      boxesHint: "{n} boxes on the form — one character per box, printed in capitals.",
      translationPending: "Translation not yet available — shown in English.",
      submit: "Submit to FIS",
      submitting: "Submitting…",
      missingBeforeSubmit: "Please complete the highlighted fields before submitting, or tick “I'm not sure”.",
      readyToSubmit: "Everything required is filled in. Check the form above, then submit.",
      useClassic: "Prefer a simple list of questions? Use the classic questionnaire",
      editField: "Edit: {label}",
      showGuidance: "Show guidance: {label}",
      close: "Close",
      genderM: "Male",
      genderF: "Female",
      notApplicable: "Not applicable",
      intro: "This is the official BI form. Tap or click a row of boxes to fill it in — your answers appear exactly where they will be printed. Highlights and translations are guidance only and are never printed.",
      chooseMonth: "Choose a month",
      yes: "Yes",
      no: "No",
      missingCount: "{n} required field(s) still empty",
      overflowCount: "{n} answer(s) longer than the official boxes",
      unsureCount: "{n} field(s) marked for FIS help",
      selectOption: "Choose one"
    },
    "zh-CN": {
      sectionOf: "第 {n} 部分，共 {total} 部分",
      review: "检查并提交",
      supplementary: "需要提供给 FIS 的补充信息",
      next: "下一部分",
      back: "返回",
      done: "完成",
      prevField: "上一项",
      nextField: "下一项",
      saving: "正在保存…",
      saved: "所有更改已保存",
      saveFailed: "尚未保存——将自动重试",
      showTranslations: "显示本部分的翻译说明",
      guidance: "填写说明",
      officialWording: "表格原文",
      optional: "选填",
      notSure: "我不确定——请 FIS 协助",
      notSureBadge: "FIS 将协助",
      fieldMissing: "请填写此项，或勾选“我不确定”。",
      sectionIncomplete: "本部分仍有必填项未填写。",
      overflow: "此答案比官方表格上的 {max} 个方格多 {n} 个字符。如可以请缩短；否则 FIS 工作人员会在提交前与您核对。内容不会被截断。",
      invalidDate: "此日期不存在，请检查日、月、年。",
      dateInFuture: "出生日期不能晚于今天。",
      dayFormat: "日：1–31，例如 05",
      yearFormat: "年：4 位数字，例如 1990",
      monthFormat: "月：请从列表中选择",
      boxesHint: "表格上共 {n} 个方格——每格一个字符，以大写字母打印。",
      translationPending: "暂无翻译——以英文显示。",
      submit: "提交给 FIS",
      submitting: "正在提交…",
      missingBeforeSubmit: "提交前请填写标出的项目，或勾选“我不确定”。",
      readyToSubmit: "所有必填项均已填写。请检查上方表格后提交。",
      useClassic: "想使用简单的问题列表？改用经典问卷",
      editField: "编辑：{label}",
      showGuidance: "显示说明：{label}",
      close: "关闭",
      genderM: "男",
      genderF: "女",
      notApplicable: "不适用",
      intro: "这是官方 BI 表格。点击一行方格即可填写——您的答案会显示在将要打印的位置。高亮和翻译仅供参考，不会被打印。",
      chooseMonth: "选择月份",
      yes: "是",
      no: "否",
      missingCount: "仍有 {n} 个必填项未填写",
      overflowCount: "{n} 个答案超出官方方格长度",
      unsureCount: "{n} 个项目已标记为需要 FIS 协助",
      selectOption: "请选择"
    },
    "zh-Hant": {
      sectionOf: "第 {n} 部分，共 {total} 部分",
      review: "檢查並提交",
      supplementary: "需要提供給 FIS 的補充資料",
      next: "下一部分",
      back: "返回",
      done: "完成",
      prevField: "上一項",
      nextField: "下一項",
      saving: "正在儲存…",
      saved: "所有變更已儲存",
      saveFailed: "尚未儲存——將自動重試",
      showTranslations: "顯示本部分的翻譯說明",
      guidance: "填寫說明",
      officialWording: "表格原文",
      optional: "選填",
      notSure: "我不確定——請 FIS 協助",
      notSureBadge: "FIS 將協助",
      fieldMissing: "請填寫此項，或勾選「我不確定」。",
      sectionIncomplete: "本部分仍有必填項未填寫。",
      overflow: "此答案比官方表格上的 {max} 個方格多 {n} 個字元。如可以請縮短；否則 FIS 工作人員會在提交前與您核對。內容不會被截斷。",
      invalidDate: "此日期不存在，請檢查日、月、年。",
      dateInFuture: "出生日期不能晚於今天。",
      dayFormat: "日：1–31，例如 05",
      yearFormat: "年：4 位數字，例如 1990",
      monthFormat: "月：請從清單中選擇",
      boxesHint: "表格上共 {n} 個方格——每格一個字元，以大寫字母列印。",
      translationPending: "暫無翻譯——以英文顯示。",
      submit: "提交給 FIS",
      submitting: "正在提交…",
      missingBeforeSubmit: "提交前請填寫標出的項目，或勾選「我不確定」。",
      readyToSubmit: "所有必填項均已填寫。請檢查上方表格後提交。",
      useClassic: "想使用簡單的問題清單？改用經典問卷",
      editField: "編輯：{label}",
      showGuidance: "顯示說明：{label}",
      close: "關閉",
      genderM: "男",
      genderF: "女",
      notApplicable: "不適用",
      intro: "這是官方 BI 表格。點選一行方格即可填寫——您的答案會顯示在將要列印的位置。醒目標示和翻譯僅供參考，不會被列印。",
      chooseMonth: "選擇月份",
      yes: "是",
      no: "否",
      missingCount: "仍有 {n} 個必填項未填寫",
      overflowCount: "{n} 個答案超出官方方格長度",
      unsureCount: "{n} 個項目已標記為需要 FIS 協助",
      selectOption: "請選擇"
    },
    ko: {
      sectionOf: "{total}개 중 {n}번째 섹션",
      review: "검토 및 제출",
      supplementary: "FIS에 필요한 추가 정보",
      next: "다음 섹션",
      back: "뒤로",
      done: "완료",
      prevField: "이전",
      nextField: "다음",
      saving: "저장 중…",
      saved: "모든 변경 사항이 저장되었습니다",
      saveFailed: "아직 저장되지 않음 — 다시 시도합니다",
      showTranslations: "이 섹션의 번역 안내 표시",
      guidance: "안내",
      officialWording: "양식 원문",
      optional: "선택 사항",
      notSure: "잘 모르겠습니다 — FIS에 도움 요청",
      notSureBadge: "FIS가 도와드립니다",
      fieldMissing: "이 항목을 입력하거나 “잘 모르겠습니다”를 선택하세요.",
      sectionIncomplete: "이 섹션에 아직 입력하지 않은 필수 항목이 있습니다.",
      overflow: "이 답변은 공식 양식의 {max}칸보다 {n}자 더 깁니다. 가능하면 줄여 주세요. 그렇지 않으면 제출 전에 FIS 직원이 함께 확인합니다. 내용이 잘리지 않습니다.",
      invalidDate: "존재하지 않는 날짜입니다. 일, 월, 연도를 확인하세요.",
      dateInFuture: "생년월일은 미래 날짜일 수 없습니다.",
      dayFormat: "일: 1–31, 예: 05",
      yearFormat: "연도: 4자리, 예: 1990",
      monthFormat: "월: 목록에서 선택",
      boxesHint: "양식에 {n}칸 — 한 칸에 한 글자, 대문자로 인쇄됩니다.",
      translationPending: "아직 번역이 없어 영어로 표시됩니다.",
      submit: "FIS에 제출",
      submitting: "제출 중…",
      missingBeforeSubmit: "제출하기 전에 표시된 항목을 입력하거나 “잘 모르겠습니다”를 선택하세요.",
      readyToSubmit: "필수 항목이 모두 입력되었습니다. 위의 양식을 확인한 후 제출하세요.",
      useClassic: "간단한 질문 목록이 더 편하신가요? 기존 설문 사용",
      editField: "수정: {label}",
      showGuidance: "안내 보기: {label}",
      close: "닫기",
      genderM: "남성",
      genderF: "여성",
      notApplicable: "해당 없음",
      intro: "공식 BI 양식입니다. 칸이 있는 줄을 누르거나 클릭하여 입력하세요. 답변은 인쇄될 위치에 그대로 표시됩니다. 강조 표시와 번역은 안내용이며 인쇄되지 않습니다.",
      chooseMonth: "월 선택",
      yes: "예",
      no: "아니요",
      missingCount: "필수 항목 {n}개 미입력",
      overflowCount: "공식 칸보다 긴 답변 {n}개",
      unsureCount: "FIS 도움 요청 항목 {n}개",
      selectOption: "선택하세요"
    },
    ja: {
      sectionOf: "セクション {n} / {total}",
      review: "確認して送信",
      supplementary: "FIS へのその他の情報",
      next: "次のセクション",
      back: "戻る",
      done: "完了",
      prevField: "前へ",
      nextField: "次へ",
      saving: "保存中…",
      saved: "すべての変更を保存しました",
      saveFailed: "まだ保存されていません — 再試行します",
      showTranslations: "このセクションの翻訳ガイドを表示",
      guidance: "記入ガイド",
      officialWording: "様式の原文",
      optional: "任意",
      notSure: "わからない — FIS にサポートを依頼",
      notSureBadge: "FIS がサポート",
      fieldMissing: "この項目を入力するか、「わからない」にチェックしてください。",
      sectionIncomplete: "このセクションには未入力の必須項目があります。",
      overflow: "この回答は公式様式の {max} マスより {n} 文字長くなっています。可能であれば短くしてください。そうでない場合は、提出前に FIS スタッフが一緒に確認します。内容は切り捨てられません。",
      invalidDate: "存在しない日付です。日・月・年を確認してください。",
      dateInFuture: "生年月日を未来の日付にすることはできません。",
      dayFormat: "日：1〜31（例：05）",
      yearFormat: "年：4 桁（例：1990）",
      monthFormat: "月：一覧から選択",
      boxesHint: "様式のマスは {n} 個 — 1 マスに 1 文字、大文字で印刷されます。",
      translationPending: "翻訳はまだありません — 英語で表示しています。",
      submit: "FIS に送信",
      submitting: "送信中…",
      missingBeforeSubmit: "送信する前に、強調表示された項目を入力するか「わからない」にチェックしてください。",
      readyToSubmit: "必須項目はすべて入力済みです。上の様式を確認してから送信してください。",
      useClassic: "質問リスト形式がよろしいですか？従来の質問票を使う",
      editField: "編集：{label}",
      showGuidance: "ガイドを表示：{label}",
      close: "閉じる",
      genderM: "男性",
      genderF: "女性",
      notApplicable: "該当なし",
      intro: "これは公式の BI 様式です。マスの行をタップまたはクリックして入力してください。回答は印刷される位置にそのまま表示されます。強調表示と翻訳は案内用で、印刷されることはありません。",
      chooseMonth: "月を選択",
      yes: "はい",
      no: "いいえ",
      missingCount: "未入力の必須項目 {n} 件",
      overflowCount: "公式のマスより長い回答 {n} 件",
      unsureCount: "FIS のサポート依頼 {n} 件",
      selectOption: "選択してください"
    },
    vi: {
      sectionOf: "Phần {n} / {total}",
      review: "Xem lại và gửi",
      supplementary: "Một vài thông tin cho FIS",
      next: "Phần tiếp theo",
      back: "Quay lại",
      done: "Xong",
      prevField: "Trước",
      nextField: "Tiếp",
      saving: "Đang lưu…",
      saved: "Đã lưu mọi thay đổi",
      saveFailed: "Chưa lưu — sẽ thử lại",
      showTranslations: "Hiển thị hướng dẫn đã dịch cho phần này",
      guidance: "Hướng dẫn",
      officialWording: "Nội dung gốc trên mẫu đơn",
      optional: "Không bắt buộc",
      notSure: "Tôi không chắc — nhờ FIS hỗ trợ",
      notSureBadge: "FIS sẽ hỗ trợ",
      fieldMissing: "Vui lòng điền mục này, hoặc chọn “Tôi không chắc”.",
      sectionIncomplete: "Phần này vẫn còn mục bắt buộc chưa điền.",
      overflow: "Câu trả lời này dài hơn {max} ô trên mẫu đơn chính thức {n} ký tự. Hãy rút gọn nếu có thể — nếu không, nhân viên FIS sẽ cùng bạn xem lại trước khi nộp. Không có nội dung nào bị cắt.",
      invalidDate: "Ngày này không tồn tại. Vui lòng kiểm tra ngày, tháng và năm.",
      dateInFuture: "Ngày sinh không thể ở tương lai.",
      dayFormat: "Ngày: 1–31, ví dụ 05",
      yearFormat: "Năm: 4 chữ số, ví dụ 1990",
      monthFormat: "Tháng: chọn trong danh sách",
      boxesHint: "Mẫu đơn có {n} ô — mỗi ô một ký tự, in bằng chữ hoa.",
      translationPending: "Chưa có bản dịch — hiển thị bằng tiếng Anh.",
      submit: "Gửi cho FIS",
      submitting: "Đang gửi…",
      missingBeforeSubmit: "Vui lòng điền các mục được đánh dấu trước khi gửi, hoặc chọn “Tôi không chắc”.",
      readyToSubmit: "Đã điền đủ các mục bắt buộc. Hãy kiểm tra mẫu đơn phía trên rồi gửi.",
      useClassic: "Muốn dùng danh sách câu hỏi đơn giản? Dùng bảng câu hỏi cổ điển",
      editField: "Sửa: {label}",
      showGuidance: "Xem hướng dẫn: {label}",
      close: "Đóng",
      genderM: "Nam",
      genderF: "Nữ",
      notApplicable: "Không áp dụng",
      intro: "Đây là mẫu đơn BI chính thức. Chạm hoặc nhấp vào một hàng ô để điền — câu trả lời hiển thị đúng vị trí sẽ được in. Phần tô sáng và bản dịch chỉ để hướng dẫn và không bao giờ được in.",
      chooseMonth: "Chọn tháng",
      yes: "Có",
      no: "Không",
      missingCount: "Còn {n} mục bắt buộc chưa điền",
      overflowCount: "{n} câu trả lời dài hơn số ô chính thức",
      unsureCount: "{n} mục cần FIS hỗ trợ",
      selectOption: "Hãy chọn"
    }
  };

  var STAFF_STRINGS = {
    staffTitle: "Interactive official form — staff editor",
    legendCustomer: "Customer field",
    legendStaff: "Staff field",
    legendReview: "Needs review",
    legendProtected: "Protected — BI use / wet ink",
    legendNote: "Colours, outlines and labels are editor markers only and are never printed.",
    saveChanges: "Save changes",
    unsaved: "{n} unsaved change(s)",
    noChanges: "No unsaved changes",
    saving: "Saving…",
    saveError: "Save failed: {msg}",
    readOnly: "Read-only in this status",
    staffRequired: "Required before approval",
    customerAnswer: "Customer answer",
    changedByStaff: "Changed by staff (unsaved)",
    assistance: "Customer asked FIS for help",
    blankNotAllowed: "A customer answer cannot be cleared here — enter the corrected value instead.",
    notEditableHere: "Not editable in this editor — use the classic staff view.",
    governmentSections: "Government-reserved sections (never filled by FIS)"
  };

  function fmt(s, vars) {
    return String(s).replace(/\{(\w+)\}/g, function (_, k) { return vars && vars[k] !== undefined ? vars[k] : "{" + k + "}"; });
  }

  // ---------------------------------------------------------------------
  // Pure helpers (also exported for Node tests)
  // ---------------------------------------------------------------------

  // Mirrors engine/lib/interactive-layout.js valueForField (both are
  // checked against field-bindings.js resolveFieldValues in
  // bi-forms-library/tests/interactive-layout.test.js).
  function directValue(data, key) {
    var v = data[key];
    return typeof v === "string" || typeof v === "number" ? { text: v } : null;
  }
  function valueForField(field, data) {
    var s = field.source;
    if (s.type === "checkboxOption") {
      var c = data[s.dataKey];
      return { marked: c !== undefined && c !== null && c !== "" && c === s.value };
    }
    if (s.type === "none") return { marked: false };
    if (s.type === "repeatItem") {
      var items = Array.isArray(data[s.dataKey]) ? data[s.dataKey] : [];
      if (s.index >= items.length) return directValue(data, field.key);
      var item = items[s.index] || {};
      return { text: item[s.subKey] === undefined || item[s.subKey] === null ? "" : item[s.subKey] };
    }
    if (s.type === "conditionalFallback") {
      if (!data[s.gateDataKey]) return { text: s.fallbackValue };
      var cv = data[s.dataKey];
      return { text: String(cv === undefined || cv === null ? s.fallbackValue : cv) };
    }
    if (s.type === "wrappedLine") {
      var combined = data[s.dataKey];
      if (combined !== undefined && combined !== null) return { wrapped: String(combined), line: s.line };
      return directValue(data, field.key);
    }
    return directValue(data, s.dataKey);
  }

  function normalizeMonth(value) {
    if (!value) return "";
    var v = String(value).trim().toUpperCase();
    if (MONTH_CODES.indexOf(v) !== -1) return v;
    if (/^\d{1,2}$/.test(v) && +v >= 1 && +v <= 12) return MONTH_CODES[+v - 1];
    var prefix = v.slice(0, 3);
    return MONTH_CODES.indexOf(prefix) !== -1 ? prefix : "";
  }

  // Validates a DD / MMM / YYYY triple. Returns null when fine OR not yet
  // complete (an unfinished date is "missing", not "invalid"), otherwise
  // an error code. `noFuture` applies to dates of birth.
  function validateDate(day, month, year, noFuture) {
    if (noFuture === undefined) noFuture = true;
    var d = String(day || "").trim(), m = normalizeMonth(month), y = String(year || "").trim();
    if (d && !/^\d{1,2}$/.test(d)) return "dayFormat";
    if (d && (+d < 1 || +d > 31)) return "dayFormat";
    if (y && !/^\d{4}$/.test(y)) return "yearFormat";
    if (!d || !m || !y) return null;
    var mi = MONTH_CODES.indexOf(m);
    var dt = new Date(Date.UTC(+y, mi, +d));
    if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== mi || dt.getUTCDate() !== +d) return "invalidDate";
    if (+y < 1900) return "yearFormat";
    if (noFuture && dt.getTime() > Date.now()) return "dateInFuture";
    return null;
  }

  // Same rule as the final approval guard (value.length > nBoxes).
  function overflowCount(field, text) {
    if (field.kind !== "charBox") return 0;
    var n = String(text === undefined || text === null ? "" : text).toUpperCase().length - field.nBoxes;
    return n > 0 ? n : 0;
  }

  function questionKey(q) { return q.type === "repeatable-group" ? q.groupDataKey : q.dataKey; }
  function isGateSatisfied(showIf, answers) { return !showIf || answers[showIf.questionId] === showIf.equals; }
  function hasValue(q, answers) {
    var v = answers[questionKey(q)];
    if (q.type === "repeatable-group") return Array.isArray(v) && v.some(function (it) { return it && Object.keys(it).some(function (k) { return it[k]; }); });
    if (q.type === "yesno") return typeof v === "boolean";
    return v !== undefined && v !== null && String(v).trim() !== "";
  }

  // ---------------------------------------------------------------------
  // Styles (scoped under .fif, injected once)
  // ---------------------------------------------------------------------
  var CSS = [
    /* Breaks out of a narrow host card (the portal/apply pages are ~40rem)
       to a usable working width, centred on the host, never wider than the
       viewport minus a gutter. Margins only -- a transform here would
       re-anchor the fixed-position bottom sheet to this element. */
    ".fif{--fif-green:#0D3D25;--fif-gold:#C3963B;--fif-gold-text:#816327;--fif-cream:#F7F4EF;--fif-ink:#111;--fif-red:#B3261E;--fif-blue:#2F5D8A;--fif-w:min(1180px,calc(100vw - 48px));color:#242824;font-size:16px;line-height:1.45;width:var(--fif-w);margin:0 0 0 calc((100% - var(--fif-w)) / 2);box-sizing:border-box;container-type:inline-size}",
    "@media (max-width:760px){.fif{--fif-w:calc(100vw - 32px)}}",
    /* An opaque workspace panel, so a narrower host card's borders never show through. */
    ".fif{position:relative;z-index:1;background:#fff;border:1px solid #e3ddd0;border-radius:8px;padding:18px;box-shadow:0 2px 10px rgba(13,61,37,.06)}",
    "@media (max-width:760px){.fif{padding:12px}}",
    ".fif *,.fif *::before,.fif *::after{box-sizing:border-box}",
    ".fif-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;justify-content:space-between;margin:0 0 12px}",
    ".fif-title{margin:0;font-size:1.25rem;color:var(--fif-green);font-weight:700}",
    ".fif-sub{color:#626862;font-size:.85rem}",
    ".fif-save{font-size:.85rem;color:var(--fif-green);min-height:1.2em}",
    ".fif-save[data-state=error]{color:var(--fif-red)}",
    ".fif-intro{background:#fff;border-left:4px solid var(--fif-gold);padding:10px 14px;margin:0 0 14px;font-size:.92rem;border-radius:4px}",
    ".fif-progress{margin:0 0 14px}",
    ".fif-progress-label{font-size:.85rem;color:#626862;margin-bottom:6px}",
    ".fif-bar{height:6px;background:#e6e1d6;border-radius:3px;overflow:hidden}",
    ".fif-bar>span{display:block;height:100%;background:var(--fif-gold);transition:width .25s}",
    ".fif-steps{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0;padding:0;list-style:none}",
    ".fif-step{font:inherit;font-size:.8rem;border:1px solid #d8d1c2;background:#fff;color:var(--fif-green);border-radius:999px;padding:4px 10px;cursor:pointer;min-height:32px}",
    ".fif-step[aria-current=step]{background:var(--fif-green);color:#fff;border-color:var(--fif-green)}",
    ".fif-step[data-complete=true]::before{content:'✓ ';color:var(--fif-gold)}",
    ".fif-step:disabled{cursor:default;opacity:.55}",
    ".fif-body{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:20px;align-items:start}",
    "@container (max-width:980px){.fif-body{grid-template-columns:minmax(0,1fr)}}",
    ".fif-paperwrap{position:relative;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);border:1px solid #ddd6c8;border-radius:4px;overflow:hidden}",
    ".fif-paper{position:relative;width:100%;--s:1}",
    ".fif-bg{display:block;width:100%;height:auto;user-select:none;-webkit-user-select:none;pointer-events:none}",
    ".fif-layer{position:absolute;inset:0}",
    ".fif-dim{position:absolute;left:0;right:0;background:rgba(247,244,239,.72);pointer-events:none;transition:top .2s,height .2s}",
    ".fif-field{position:absolute;border-radius:2px}",
    ".fif-field[data-editable=true]{cursor:text}",
    ".fif-field[data-editable=true]:hover{outline:1px dashed var(--fif-gold)}",
    ".fif-field[data-active=true]{outline:2px solid var(--fif-gold);background:rgba(195,150,59,.12)}",
    ".fif-field[data-missing=true]{outline:2px dashed var(--fif-red);background:rgba(179,38,30,.07)}",
    ".fif-field[data-error=true]{outline:2px solid var(--fif-red);background:rgba(179,38,30,.07)}",
    ".fif-field[data-disabled=true]{background:repeating-linear-gradient(45deg,rgba(98,104,98,.12) 0 4px,transparent 4px 8px)}",
    ".fif-char{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;color:var(--fif-ink);pointer-events:none;line-height:1}",
    ".fif-char[data-caret=true]{background:rgba(195,150,59,.35)}",
    ".fif-char[data-auto=true]{color:#6b6b6b}",
    ".fif-free{position:absolute;left:0;right:0;white-space:nowrap;overflow:hidden;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;color:var(--fif-ink);pointer-events:none}",
    ".fif-check{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:Helvetica,Arial,sans-serif;font-weight:700;color:var(--fif-ink);pointer-events:none}",
    ".fif-over{position:absolute;top:50%;transform:translateY(-50%);left:calc(100% + 2px);background:var(--fif-red);color:#fff;font-size:11px;font-weight:700;border-radius:8px;padding:1px 5px;white-space:nowrap;pointer-events:none;z-index:2}",
    ".fif-unsure-mark{position:absolute;top:-9px;right:0;background:var(--fif-blue);color:#fff;font-size:10px;border-radius:6px;padding:0 5px;white-space:nowrap;pointer-events:none;z-index:2}",
    ".fif-input{position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0;margin:0;padding:0;font-size:16px;cursor:text;background:transparent}",
    ".fif-input.fif-input--free{opacity:1;color:transparent;caret-color:var(--fif-green);background:transparent;outline:none;font-family:Helvetica,Arial,sans-serif;padding-left:calc(var(--s)*3px)}",
    "select.fif-input{cursor:pointer}",
    ".fif-hit{position:absolute;inset:-4px 0;width:100%;background:transparent;border:0;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:rgba(195,150,59,.25)}",
    ".fif-hit:focus-visible,.fif-cb:focus-visible{outline:3px solid var(--fif-green);outline-offset:1px}",
    ".fif-cb{position:absolute;inset:-3px;width:calc(100% + 6px);height:calc(100% + 6px);background:transparent;border:0;cursor:pointer;padding:0}",
    ".fif-tr{--d:clamp(18px,calc(var(--s) * 16px),24px);position:absolute;width:var(--d);height:var(--d);margin-top:calc(var(--d) / -2);border-radius:50%;border:1px solid var(--fif-gold);background:var(--fif-cream);color:var(--fif-gold-text);font-size:calc(var(--d) * .5);font-weight:700;line-height:calc(var(--d) - 2px);text-align:center;cursor:pointer;padding:0;z-index:3;box-shadow:0 1px 2px rgba(0,0,0,.15)}",
    ".fif-tr:hover,.fif-tr[aria-expanded=true]{background:var(--fif-gold);color:#fff}",
    ".fif-tr:focus-visible{outline:3px solid var(--fif-green);outline-offset:2px}",
    ".fif-bubble{position:absolute;z-index:5;max-width:min(340px,92%);background:var(--fif-cream);border:1px solid var(--fif-gold);border-left:4px solid var(--fif-gold);border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.18);padding:10px 34px 10px 12px;font-size:.9rem;color:#242824}",
    ".fif-bubble-close{position:absolute;top:4px;right:4px;width:28px;height:28px;border:0;background:transparent;font-size:18px;line-height:1;cursor:pointer;color:var(--fif-green)}",
    ".fif-g-label{font-weight:700;color:var(--fif-green)}",
    ".fif-g-official{font-size:.78rem;color:#626862;margin-top:2px}",
    ".fif-g-hint{margin-top:4px}",
    ".fif-g-pending{font-size:.78rem;color:var(--fif-gold-text);font-style:italic}",
    ".fif-tag{position:absolute;z-index:4;background:var(--fif-green);color:#fff;font-size:.78rem;border-radius:4px;padding:2px 26px 2px 8px;white-space:nowrap;max-width:94%;overflow:hidden;text-overflow:ellipsis}",
    ".fif-tag button{position:absolute;right:0;top:0;bottom:0;width:24px;border:0;background:transparent;color:#fff;cursor:pointer;font-size:14px}",
    ".fif-guide{background:#fff;border:1px solid #e3ddd0;border-radius:6px;padding:14px}",
    ".fif-guide h3{margin:0 0 8px;font-size:1.05rem;color:var(--fif-green)}",
    ".fif-toggle{display:flex;gap:8px;align-items:flex-start;font-size:.88rem;margin:0 0 10px;cursor:pointer}",
    ".fif-toggle input{margin-top:3px;width:18px;height:18px;flex:none}",
    ".fif-entries{list-style:none;margin:0;padding:0}",
    ".fif-entry{border-top:1px solid #eee8dc;padding:8px 0}",
    ".fif-entry[data-active=true]{background:rgba(195,150,59,.08)}",
    ".fif-entry-btn{font:inherit;text-align:left;background:none;border:0;padding:0;color:var(--fif-green);cursor:pointer;font-weight:600;text-decoration:underline;text-decoration-color:var(--fif-gold);text-underline-offset:3px}",
    ".fif-entry-val{font-family:Helvetica,Arial,sans-serif;font-size:.85rem;color:#242824;word-break:break-word}",
    ".fif-entry-tr{margin-top:4px;padding:6px 8px;background:var(--fif-cream);border-left:3px solid var(--fif-gold);font-size:.85rem}",
    ".fif-opt{font-size:.75rem;color:#626862;font-weight:400;margin-left:4px}",
    ".fif-msg{font-size:.83rem;margin-top:4px}",
    ".fif-msg--err{color:var(--fif-red)}",
    ".fif-msg--warn{color:#8a5a00}",
    ".fif-unsure{display:flex;gap:6px;align-items:flex-start;font-size:.83rem;margin-top:4px;cursor:pointer}",
    ".fif-unsure input{width:18px;height:18px;margin-top:1px;flex:none}",
    ".fif-nav{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;margin-top:14px}",
    ".fif-btn{font:inherit;font-weight:600;border-radius:4px;padding:10px 18px;min-height:44px;cursor:pointer;border:2px solid var(--fif-green);background:var(--fif-green);color:#fff}",
    ".fif-btn--ghost{background:#fff;color:var(--fif-green)}",
    ".fif-btn:disabled{opacity:.6;cursor:default}",
    ".fif-btn:focus-visible{outline:3px solid var(--fif-gold);outline-offset:2px}",
    ".fif-classic{display:inline-block;margin-top:12px;font-size:.88rem;background:none;border:0;padding:0;color:var(--fif-green);text-decoration:underline;cursor:pointer;font:inherit;font-size:.88rem}",
    ".fif-alert{border-radius:4px;padding:10px 12px;margin:10px 0;font-size:.9rem}",
    ".fif-alert--err{background:#fbeceb;color:var(--fif-red);border:1px solid #efc6c3}",
    ".fif-alert--ok{background:#eef2ee;color:var(--fif-green);border:1px solid #cfdccf}",
    ".fif-sheet{position:fixed;left:0;right:0;bottom:0;z-index:1000;background:#fff;border-top:3px solid var(--fif-gold);border-radius:14px 14px 0 0;box-shadow:0 -6px 24px rgba(0,0,0,.22);padding:14px 16px calc(14px + env(safe-area-inset-bottom));max-height:62vh;overflow:auto}",
    ".fif-sheet[hidden]{display:none}",
    ".fif-sheet-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}",
    ".fif-sheet-title{font-weight:700;color:var(--fif-green);font-size:1.02rem}",
    ".fif-sheet-close{width:40px;height:40px;border:0;background:var(--fif-cream);border-radius:50%;font-size:20px;cursor:pointer;color:var(--fif-green);flex:none}",
    ".fif-sheet-ctrl{margin-top:10px}",
    ".fif-sheet-ctrl input[type=text],.fif-sheet-ctrl select{width:100%;font-size:18px;padding:10px 12px;border:2px solid #c9c1b1;border-radius:6px;min-height:48px;background:#fff;font-family:inherit}",
    ".fif-sheet-ctrl input[type=text]:focus,.fif-sheet-ctrl select:focus{outline:none;border-color:var(--fif-gold);box-shadow:0 0 0 3px rgba(195,150,59,.3)}",
    ".fif-radios{display:flex;gap:10px;flex-wrap:wrap}",
    ".fif-radios label{flex:1 1 120px;display:flex;gap:8px;align-items:center;border:2px solid #c9c1b1;border-radius:6px;padding:10px 12px;min-height:48px;cursor:pointer}",
    ".fif-radios input{width:20px;height:20px}",
    ".fif-sheet-guide{margin-top:8px;padding:8px 10px;background:var(--fif-cream);border-left:3px solid var(--fif-gold);font-size:.88rem;border-radius:4px}",
    ".fif-sheet-nav{display:flex;gap:8px;margin-top:12px}",
    ".fif-sheet-nav .fif-btn{flex:1;padding:10px 8px}",
    ".fif-counter{font-size:.78rem;color:#626862}",
    ".fif-review-list{margin:6px 0 0;padding-left:18px;font-size:.88rem}",
    ".fif-supp label{display:block;font-weight:600;margin-top:10px}",
    ".fif-supp input[type=text],.fif-supp select{width:100%;font-size:16px;padding:8px 10px;border:1px solid #c9c1b1;border-radius:4px;min-height:44px}",
    ".fif-divider{position:absolute;left:0;right:0;background:#ece7dc;display:flex;align-items:center;justify-content:center;font-size:11px;color:#626862}",
    /* staff mode */
    ".fif--staff .fif-field[data-owner=customer]{box-shadow:inset 0 0 0 1px rgba(47,93,138,.55)}",
    ".fif--staff .fif-field[data-owner=staff]{box-shadow:inset 0 0 0 2px rgba(13,61,37,.6);background:rgba(13,61,37,.05)}",
    ".fif--staff .fif-field[data-review=true]{background:rgba(214,150,20,.16);box-shadow:inset 0 0 0 2px rgba(214,150,20,.85)}",
    ".fif--staff .fif-field[data-dirty=true]{background:rgba(195,150,59,.22)}",
    ".fif-protected{position:absolute;border:2px dashed #7a6a55;background:repeating-linear-gradient(135deg,rgba(122,106,85,.16) 0 6px,rgba(122,106,85,.04) 6px 12px);pointer-events:none}",
    ".fif-protected span{position:absolute;left:4px;top:4px;background:#5c4f3d;color:#fff;font-size:11px;padding:1px 6px;border-radius:3px;max-width:96%}",
    ".fif-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.8rem;margin:0 0 10px;align-items:center}",
    ".fif-legend i{display:inline-block;width:14px;height:14px;border-radius:2px;vertical-align:-2px;margin-right:4px}",
    ".fif-legend .lc{box-shadow:inset 0 0 0 2px rgba(47,93,138,.8)}",
    ".fif-legend .ls{box-shadow:inset 0 0 0 2px rgba(13,61,37,.8);background:rgba(13,61,37,.08)}",
    ".fif-legend .lr{background:rgba(214,150,20,.3);box-shadow:inset 0 0 0 2px rgba(214,150,20,.9)}",
    ".fif-legend .lp{border:2px dashed #7a6a55;background:rgba(122,106,85,.16)}",
    ".fif-staff-input{width:100%;font-size:15px;padding:6px 8px;border:1px solid #c9c1b1;border-radius:4px;min-height:38px;margin-top:4px;font-family:Helvetica,Arial,sans-serif}",
    ".fif-staff-input[data-dirty=true]{border-color:var(--fif-gold);background:#fffaf0}",
    ".fif-sticky{position:sticky;bottom:0;background:#fff;border-top:1px solid #e3ddd0;padding:10px 0 4px;margin-top:10px}",
    "@media (prefers-reduced-motion:reduce){.fif *{transition:none!important}}"
  ].join("\n");

  function injectStyles() {
    if (typeof document === "undefined" || document.getElementById("fif-styles")) return;
    var st = document.createElement("style");
    st.id = "fif-styles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === "text") n.textContent = v;
        else if (k === "style") n.setAttribute("style", v);
        else if (k.slice(0, 2) === "on" && typeof v === "function") n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }

  function pct(v, total) { return (v / total) * 100 + "%"; }

  // Approximates pdf-fields.js fitCharFontSize (Helvetica, 13pt max, 2.2pt
  // side padding, 2pt vertical padding) closely enough for on-screen
  // display; the printed document is always produced by the engine.
  function charFontPt(field) {
    var w = field.colsPt[1] - field.colsPt[0];
    var h = field.rect.hPt;
    return Math.max(4, Math.min(13, h - 4, (w - 4.4) / 0.78));
  }

  // ---------------------------------------------------------------------
  // mount()
  // ---------------------------------------------------------------------
  function mount(container, opts) {
    injectStyles();
    var L = opts.layout;
    var mode = opts.mode === "staff" ? "staff" : "customer";
    var lang = LANGS.indexOf(opts.lang) !== -1 ? opts.lang : "en";
    var S = Object.assign({}, STRINGS.en, mode === "staff" ? {} : STRINGS[lang]);
    var T = STAFF_STRINGS;
    var CW = L.canvas.widthPt, CH = L.canvas.heightPt;

    var state = {
      answers: Object.assign({}, opts.answers || {}),
      staffAnswers: Object.assign({}, opts.staffAnswers || {}),
      step: 0,
      visited: { 0: true },
      showTr: false,
      activeEntry: null,
      validateSection: {},
      saveTimer: null,
      saving: false,
      pendingSave: false,
      dirtyCustomer: {},
      dirtyStaff: {},
      bubble: null,
      destroyed: false
    };
    if (!Array.isArray(state.answers.__unsureFields)) state.answers.__unsureFields = [];
    try { state.showTr = window.localStorage.getItem("fif.showTr") === "1"; } catch (e) { /* storage unavailable */ }

    var missingTranslations = [];
    function noteMissing(what) { if (missingTranslations.indexOf(what) === -1) missingTranslations.push(what); }
    function tr(labels, what) {
      if (!labels) return { text: "", pending: false };
      if (labels[lang]) return { text: labels[lang], pending: false };
      if (lang !== "en") noteMissing(what);
      return { text: labels.en || "", pending: lang !== "en" };
    }

    // ---- indexes ----
    var questionsById = {};
    L.questions.forEach(function (q) { questionsById[q.id] = q; });
    var fieldsByKey = {};
    L.fields.forEach(function (f) { fieldsByKey[f.key] = f; });
    var fieldsByQuestion = {};
    L.fields.forEach(function (f) { if (f.questionId && f.owner === "customer") (fieldsByQuestion[f.questionId] = fieldsByQuestion[f.questionId] || []).push(f); });

    // Entries: the unit of editing/guidance. A customer question groups its
    // field(s) (gender -> two checkboxes); a staff field with no question is
    // its own entry.
    function entriesForSection(sec) {
      var out = [], seen = {};
      sec.fieldKeys.forEach(function (k) {
        var f = fieldsByKey[k];
        if (!f) return;
        if (f.owner === "customer" && f.questionId && questionsById[f.questionId]) {
          if (seen[f.questionId]) return;
          seen[f.questionId] = true;
          out.push({ id: "q:" + f.questionId, question: questionsById[f.questionId], fields: fieldsByQuestion[f.questionId] || [f] });
        } else {
          out.push({ id: "f:" + f.key, question: null, fields: [f] });
        }
      });
      return out;
    }
    var sections = L.sections.map(function (s, i) {
      var t = s.labels ? tr(s.labels, "section:" + s.id) : { text: S.sectionOf.replace("{n}", i + 1).replace("{total}", L.sections.length), pending: false };
      return { id: s.id, title: t.text, titlePending: t.pending, fieldKeys: s.fieldKeys, entries: entriesForSection(s) };
    });
    var entryById = {};
    sections.forEach(function (s, si) { s.entries.forEach(function (e) { e.sectionIndex = si; entryById[e.id] = e; }); });
    var supplementary = (L.supplementaryQuestionIds || []).map(function (id) { return questionsById[id]; }).filter(Boolean);

    var steps = [];
    if (mode === "customer") {
      sections.forEach(function (s, i) { steps.push({ kind: "section", index: i, title: s.title }); });
      if (supplementary.length) steps.push({ kind: "supplementary", title: S.supplementary });
      steps.push({ kind: "review", title: S.review });
    }

    function data() { return mode === "staff" ? Object.assign({}, state.answers, state.staffAnswers) : state.answers; }
    function unsureSet() { var o = {}; (state.answers.__unsureFields || []).forEach(function (k) { o[k] = true; }); return o; }
    function isUnsureQ(q) { return !!(q && unsureSet()[questionKey(q)]); }

    function entryLabel(e) {
      if (e.question) return tr(e.question.labels, "question:" + e.question.id);
      return { text: e.fields[0].label, pending: false };
    }
    function entryOfficial(e) { return e.question ? e.question.labels.en : e.fields[0].label; }
    function entryHint(e) {
      var f = e.fields[0];
      var parts = [];
      if (f.hint) {
        var h = tr(f.hint, "hint:" + f.key);
        parts.push(h.text);
      }
      if (e.question && e.question.datePart) parts.push(S[e.question.datePart + "Format"]);
      else if (f.kind === "charBox" && !(e.question && e.question.type === "select")) parts.push(fmt(S.boxesHint, { n: f.nBoxes }));
      return parts.join(" ");
    }

    function canEditEntry(e) {
      if (mode === "customer") {
        if (!opts.editable) return false;
        if (!e.question) return false;
        if (e.question.type === "repeatable-group") return false;
        var f = e.fields[0];
        return f.source.type === "direct" || f.source.type === "checkboxOption";
      }
      var f2 = e.fields[0];
      if (f2.owner === "staff") {
        return !!opts.canEditStaff && (f2.source.type === "direct" || (f2.source.type === "wrappedLine" && data()[f2.source.dataKey] == null));
      }
      if (!opts.canEditCustomer || !e.question) return false;
      if (["text", "date", "select"].indexOf(e.question.type) === -1) return false;
      return f2.source.type === "direct" || f2.source.type === "checkboxOption";
    }

    // The answers key an entry writes to.
    function writeKey(e) {
      if (e.question) return e.question.dataKey;
      return e.fields[0].key;
    }
    function readValue(e) {
      if (e.question) { var v = state.answers[e.question.dataKey]; return v === undefined || v === null ? "" : v; }
      var sv = state.staffAnswers[e.fields[0].key];
      return sv === undefined || sv === null ? "" : sv;
    }

    function setValue(e, value) {
      var key = writeKey(e);
      if (e.question) {
        state.answers[key] = value;
        if (mode === "staff") state.dirtyCustomer[key] = true;
      } else {
        state.staffAnswers[key] = value;
        state.dirtyStaff[key] = true;
      }
      e.fields.forEach(renderField);
      // A date is validated as a whole: re-mark every part of the same date.
      var group = e.question && e.question.datePart ? dateGroupOf(e.question) : null;
      if (group) {
        allEntries().forEach(function (x) {
          if (x !== e && x.question && x.question.datePart && dateGroupOf(x.question).prefix === group.prefix) { x.fields.forEach(renderField); renderEntryStatus(x); }
        });
      }
      renderEntryStatus(e);
      renderProgress();
      if (mode === "customer") scheduleSave();
      else renderStaffBar();
    }

    function setUnsure(e, on) {
      var key = questionKey(e.question);
      var list = (state.answers.__unsureFields || []).filter(function (k) { return k !== key; });
      if (on) list.push(key);
      state.answers.__unsureFields = list;
      e.fields.forEach(renderField);
      renderEntryStatus(e);
      renderProgress();
      scheduleSave();
    }

    // ---- validation ----
    function dateGroupOf(q) {
      if (!q || !q.datePart) return null;
      var prefix = q.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "");
      var parts = {};
      L.questions.forEach(function (x) { if (x.datePart && x.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") === prefix) parts[x.datePart] = x; });
      return { prefix: prefix, parts: parts };
    }
    function entryError(e) {
      if (!e.question || !e.question.datePart) return null;
      var g = dateGroupOf(e.question);
      var a = state.answers;
      var code = validateDate(g.parts.day && a[g.parts.day.dataKey], g.parts.month && a[g.parts.month.dataKey], g.parts.year && a[g.parts.year.dataKey], /birth/i.test(g.prefix));
      if (!code) return null;
      if (code === "dayFormat" && e.question.datePart !== "day") return null;
      if (code === "yearFormat" && e.question.datePart !== "year") return null;
      return code;
    }
    function entryApplicable(e) { return !e.question || isGateSatisfied(e.question.showIf, state.answers); }
    function entryMissing(e) {
      if (!e.question || !entryApplicable(e) || !e.question.required || isUnsureQ(e.question)) return false;
      return !hasValue(e.question, state.answers);
    }
    function entryOverflow(e) {
      var total = 0;
      e.fields.forEach(function (f) { var v = valueForField(f, data()); if (v && v.text !== undefined) total += overflowCount(f, v.text); });
      return total;
    }
    function staffMissing(e) {
      var f = e.fields[0];
      if (e.question || f.owner !== "staff") return false;
      var req = (L.staffFieldRequirements || {})[f.key];
      if (req && req.required === false) return false;
      if (req && req.requiredIf && state.answers[req.requiredIf.customerAnswerKey] !== req.requiredIf.equals) return false;
      var v = state.staffAnswers[f.key];
      return v === undefined || v === null || String(v).trim() === "";
    }

    // ---- DOM skeleton ----
    var rootEl = el("div", { class: "fif fif--" + mode, lang: mode === "staff" ? "en" : lang, "data-fif-root": "" });
    container.innerHTML = "";
    container.appendChild(rootEl);

    var saveEl = el("div", { class: "fif-save", role: "status", "aria-live": "polite", "data-fif-save": "" });
    // The host page may already show the service title and form number.
    var head = el("div", { class: "fif-head" }, [
      opts.hideTitle ? el("div") : el("div", null, [
        el("h2", { class: "fif-title", text: opts.title || L.formTitle }),
        el("div", { class: "fif-sub", lang: "en", text: "Bureau of Immigration Form No. " + L.formId })
      ]),
      saveEl
    ]);
    rootEl.appendChild(head);

    if (mode === "customer") {
      rootEl.appendChild(el("p", { class: "fif-intro", text: S.intro }));
    } else {
      rootEl.appendChild(el("div", { class: "fif-legend" }, [
        el("span", null, [el("i", { class: "lc" }), T.legendCustomer]),
        el("span", null, [el("i", { class: "ls" }), T.legendStaff]),
        el("span", null, [el("i", { class: "lr" }), T.legendReview]),
        el("span", null, [el("i", { class: "lp" }), T.legendProtected]),
        el("span", { class: "fif-sub", text: T.legendNote })
      ]));
    }

    var progressEl = el("div", { class: "fif-progress" });
    if (mode === "customer") rootEl.appendChild(progressEl);

    var body = el("div", { class: "fif-body" });
    rootEl.appendChild(body);
    var paperCol = el("div");
    var guideEl = el("div", { class: "fif-guide", "data-fif-guide": "" });
    body.appendChild(paperCol);
    body.appendChild(guideEl);

    var wrap = el("div", { class: "fif-paperwrap" });
    var paper = el("div", { class: "fif-paper", "data-fif-paper": "" });
    var img = el("img", { class: "fif-bg", src: opts.backgroundUrl, alt: (mode === "staff" ? "Official form, full page: " : "Official form: ") + L.formTitle, draggable: "false" });
    var layer = el("div", { class: "fif-layer" });
    paper.appendChild(img);
    paper.appendChild(layer);
    wrap.appendChild(paper);
    paperCol.appendChild(wrap);
    if (mode === "customer" && opts.onUseClassic) {
      paperCol.appendChild(el("button", { type: "button", class: "fif-classic", "data-fif-classic": "", text: S.useClassic, onclick: function () { flushSave().then(function () { opts.onUseClassic(); }); } }));
    }

    // Region dividers (multi-region customer canvas / multi-page staff canvas)
    L.canvas.regions.forEach(function (r, i) {
      if (i === 0 || !L.canvas.dividerPt) return;
      layer.appendChild(el("div", { class: "fif-divider", style: "top:" + pct(r.topPt - L.canvas.dividerPt, CH) + ";height:" + pct(L.canvas.dividerPt, CH), "aria-hidden": "true" }));
    });

    var dimTop = el("div", { class: "fif-dim", "aria-hidden": "true" });
    var dimBottom = el("div", { class: "fif-dim", "aria-hidden": "true" });
    if (mode === "customer") { layer.appendChild(dimTop); layer.appendChild(dimBottom); }

    if (mode === "staff" && L.restricted) {
      (L.restricted.areas || []).forEach(function (a) {
        layer.appendChild(el("div", { class: "fif-protected", "data-fif-protected": a.kind, style: "left:" + pct(a.rect.xPt, CW) + ";top:" + pct(a.rect.yPt, CH) + ";width:" + pct(a.rect.wPt, CW) + ";height:" + pct(a.rect.hPt, CH) }, [el("span", { text: a.label })]));
      });
    }

    // ---- compact (touch / narrow) detection ----
    var mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 760px), (pointer: coarse)") : null;
    var compact = mode === "customer" && !!(mq && mq.matches);

    // ---- per-field overlays ----
    var fieldEls = {};
    function entryForField(f) {
      if (f.owner === "customer" && f.questionId && entryById["q:" + f.questionId]) return entryById["q:" + f.questionId];
      return entryById["f:" + f.key] || null;
    }

    function buildFieldEl(f) {
      var e = entryForField(f);
      var box = el("div", {
        class: "fif-field",
        "data-field-key": f.key,
        "data-owner": f.owner,
        "data-kind": f.kind,
        style: "left:" + pct(f.rect.xPt, CW) + ";top:" + pct(f.rect.yPt, CH) + ";width:" + pct(f.rect.wPt, CW) + ";height:" + pct(f.rect.hPt, CH)
      });
      var editable = e ? canEditEntry(e) : false;
      box.setAttribute("data-editable", editable ? "true" : "false");
      var ink = el("div", { class: "fif-ink", "aria-hidden": "true" });
      box.appendChild(ink);
      if (editable && e) {
        var label = entryLabel(e).text;
        if (compact) {
          box.appendChild(el("button", { type: "button", class: "fif-hit", "data-fif-hit": f.key, "aria-label": fmt(S.editField, { label: label }), onclick: function () { openSheet(e); } }));
        } else if (f.kind === "checkbox") {
          box.appendChild(el("button", {
            type: "button", class: "fif-cb", role: "radio", "data-fif-input": f.key, "aria-label": label + ": " + optionLabel(e.question, f.source.value),
            onclick: function () { setActive(e); setValue(e, f.source.value); },
            onfocus: function () { setActive(e); }
          }));
        } else if (e.question && e.question.datePart === "month") {
          var sel = el("select", { class: "fif-input", "data-fif-input": f.key, "aria-label": label + " — " + S.monthFormat, onfocus: function () { setActive(e); }, onchange: function () { setValue(e, sel.value); } });
          sel.appendChild(el("option", { value: "", text: "—" }));
          MONTH_CODES.forEach(function (c) { sel.appendChild(el("option", { value: c, text: monthLabel(c) })); });
          box.appendChild(sel);
        } else if (e.question && e.question.type === "select") {
          var sel2 = el("select", { class: "fif-input", "data-fif-input": f.key, "aria-label": label, onfocus: function () { setActive(e); }, onchange: function () { setValue(e, sel2.value); } });
          sel2.appendChild(el("option", { value: "", text: "—" }));
          (e.question.options || []).forEach(function (o) { sel2.appendChild(el("option", { value: o, text: optionLabel(e.question, o) })); });
          box.appendChild(sel2);
        } else {
          var isFree = f.kind === "freeText";
          var inp = el("input", {
            type: "text", class: "fif-input" + (isFree ? " fif-input--free" : ""), "data-fif-input": f.key,
            "aria-label": label, autocomplete: "off", spellcheck: "false", autocapitalize: isFree ? "sentences" : "characters", translate: "no",
            inputmode: e.question && (e.question.datePart === "day" || e.question.datePart === "year") ? "numeric" : null,
            maxlength: e.question && e.question.datePart === "day" ? "2" : e.question && e.question.datePart === "year" ? "4" : null,
            style: isFree ? "font-size:calc(var(--s) * 11px)" : null
          });
          inp.addEventListener("focus", function () { setActive(e); updateCaret(f, inp); });
          inp.addEventListener("blur", function () { clearCaret(f); padDay(e, inp); });
          inp.addEventListener("input", function () {
            var v = inp.value;
            if (e.question && (e.question.datePart === "day" || e.question.datePart === "year")) { var digits = v.replace(/\D/g, ""); if (digits !== v) inp.value = v = digits; }
            setValue(e, v);
            updateCaret(f, inp);
          });
          ["keyup", "click", "select"].forEach(function (ev) { inp.addEventListener(ev, function () { updateCaret(f, inp); }); });
          inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); focusNext(e, 1); } });
          box.appendChild(inp);
        }
      }
      fieldEls[f.key] = { box: box, ink: ink, entry: e };
      layer.appendChild(box);
      renderField(f);
    }

    function padDay(e, inp) {
      if (!e.question || e.question.datePart !== "day") return;
      if (/^[1-9]$/.test(inp.value)) { inp.value = "0" + inp.value; setValue(e, inp.value); }
    }

    function optionLabel(q, value) {
      if (q && /gender/i.test(q.id) && (value === "M" || value === "F")) return value + " — " + S["gender" + value];
      return value;
    }
    function monthLabel(code) {
      try {
        return code + " — " + new Intl.DateTimeFormat(lang, { month: "long" }).format(new Date(2000, MONTH_CODES.indexOf(code), 1));
      } catch (e) { return code; }
    }

    function renderField(f) {
      var rec = fieldEls[f.key];
      if (!rec) return;
      var e = rec.entry;
      var v = valueForField(f, data());
      var ink = rec.ink;
      ink.innerHTML = "";
      var over = 0;
      if (f.kind === "charBox") {
        var text = v && v.text !== undefined ? String(v.text).toUpperCase() : "";
        over = overflowCount(f, text);
        var size = charFontPt(f);
        var auto = f.source.type === "conditionalFallback" && !data()[f.source.gateDataKey];
        for (var i = 0; i < f.nBoxes; i++) {
          var ch = text.charAt(i);
          var left = f.colsPt[i] - f.colsPt[0], w = f.colsPt[i + 1] - f.colsPt[i];
          ink.appendChild(el("span", { class: "fif-char", "data-i": String(i), "data-auto": auto ? "true" : null, style: "left:" + pct(left, f.rect.wPt) + ";width:" + pct(w, f.rect.wPt) + ";font-size:calc(var(--s) * " + size.toFixed(2) + "px)", text: ch === " " ? "" : ch }));
        }
        if (over) ink.appendChild(el("span", { class: "fif-over", "data-fif-overflow": f.key, text: "+" + over }));
      } else if (f.kind === "checkbox") {
        if (v && v.marked) ink.appendChild(el("span", { class: "fif-check", style: "font-size:calc(var(--s) * " + Math.min(12, f.rect.hPt - 4).toFixed(2) + "px)", text: "X" }));
        var cb = rec.box.querySelector(".fif-cb");
        if (cb) cb.setAttribute("aria-checked", v && v.marked ? "true" : "false");
      } else {
        var t = "";
        if (v && v.wrapped !== undefined) t = v.line === 1 ? v.wrapped : "";
        else if (v && v.text !== undefined) t = String(v.text);
        var baseline = (f.baselinePt - f.rect.yPt);
        var inputEl = rec.box.querySelector("input.fif-input--free");
        if (!inputEl) ink.appendChild(el("div", { class: "fif-free", style: "top:0;height:" + pct(baseline + 2, f.rect.hPt) + ";padding-left:calc(var(--s) * 3px);font-size:calc(var(--s) * 11px);display:flex;align-items:flex-end", text: t }));
      }
      // control value sync (never while the user is typing in it)
      var ctrl = rec.box.querySelector("[data-fif-input]");
      if (ctrl && ctrl.tagName !== "BUTTON" && document.activeElement !== ctrl && e) {
        var cur = String(readValue(e));
        if (ctrl.tagName === "SELECT" && e.question && e.question.datePart === "month") cur = normalizeMonth(cur);
        if (ctrl.value !== cur) ctrl.value = cur;
      }
      if (ctrl && ctrl.classList && ctrl.classList.contains("fif-input--free") && document.activeElement !== ctrl) {
        var vv = valueForField(f, data());
        ctrl.value = vv && vv.text !== undefined ? String(vv.text) : vv && vv.wrapped !== undefined && vv.line === 1 ? vv.wrapped : "";
      }
      var box = rec.box;
      box.setAttribute("data-active", state.activeEntry && e && state.activeEntry === e.id ? "true" : "false");
      var showMissing = e && (state.validateSection[e.sectionIndex] || state.validateAll) && entryMissing(e);
      box.setAttribute("data-missing", showMissing ? "true" : "false");
      box.setAttribute("data-error", e && entryError(e) ? "true" : "false");
      box.setAttribute("data-disabled", e && !entryApplicable(e) ? "true" : "false");
      var oldMark = box.querySelector(".fif-unsure-mark");
      if (oldMark) oldMark.remove();
      if (e && e.question && isUnsureQ(e.question) && f === e.fields[0]) box.appendChild(el("span", { class: "fif-unsure-mark", text: mode === "staff" ? T.assistance : S.notSureBadge }));
      if (mode === "staff") {
        var dirty = e && (e.question ? state.dirtyCustomer[e.question.dataKey] : state.dirtyStaff[f.key]);
        box.setAttribute("data-dirty", dirty ? "true" : "false");
        var review = e && (isUnsureQ(e.question) || entryOverflow(e) > 0 || entryMissing(e) || staffMissing(e) || !!entryError(e));
        box.setAttribute("data-review", review ? "true" : "false");
      }
    }

    function updateCaret(f, inp) {
      if (f.kind !== "charBox") return;
      clearCaret(f);
      var pos = Math.min(inp.selectionStart || 0, f.nBoxes - 1);
      var span = fieldEls[f.key].ink.querySelector('.fif-char[data-i="' + pos + '"]');
      if (span) span.setAttribute("data-caret", "true");
    }
    function clearCaret(f) {
      var rec = fieldEls[f.key];
      if (!rec) return;
      Array.prototype.forEach.call(rec.ink.querySelectorAll("[data-caret]"), function (s) { s.removeAttribute("data-caret"); });
    }

    // ---- translation indicators (one per row of fields) ----
    var rows = [];
    function buildRows() {
      var list = L.fields.filter(function (f) { return entryForField(f); }).slice().sort(function (a, b) { return a.rect.yPt - b.rect.yPt; });
      list.forEach(function (f) {
        var row = rows.filter(function (r) { return Math.abs(r.y - f.rect.yPt) < 4; })[0];
        if (!row) { row = { y: f.rect.yPt, h: f.rect.hPt, entries: [] }; rows.push(row); }
        var e = entryForField(f);
        if (row.entries.indexOf(e) === -1) row.entries.push(e);
      });
      rows.forEach(function (row, i) {
        row.index = i;
        var names = row.entries.map(function (e) { return entryLabel(e).text; }).join(", ");
        var btn = el("button", {
          type: "button", class: "fif-tr", "data-fif-tr": String(i), "aria-expanded": "false", "aria-label": fmt(S.showGuidance, { label: names }),
          style: "right:4px;top:" + pct(row.y + row.h / 2, CH), text: "文"
        });
        btn.addEventListener("click", function (ev) { ev.stopPropagation(); toggleBubble(row, true); });
        btn.addEventListener("mouseenter", function () { if (!state.bubble || !state.bubble.pinned) showBubble(row, false); });
        btn.addEventListener("mouseleave", function () { if (state.bubble && !state.bubble.pinned && state.bubble.row === row) hideBubble(); });
        btn.addEventListener("focus", function () { if (!state.bubble || state.bubble.row !== row) showBubble(row, false); });
        btn.addEventListener("blur", function () { setTimeout(function () { if (state.bubble && !state.bubble.pinned && state.bubble.row === row && document.activeElement !== btn) hideBubble(); }, 0); });
        row.btn = btn;
        layer.appendChild(btn);
      });
    }

    function guidanceNodes(e) {
      var lab = entryLabel(e);
      var hint = entryHint(e);
      var nodes = [el("div", { class: "fif-g-label", text: lab.text })];
      if (lab.pending) nodes.push(el("div", { class: "fif-g-pending", text: S.translationPending }));
      nodes.push(el("div", { class: "fif-g-official", lang: "en" }, [S.officialWording + ": ", el("span", { text: entryOfficial(e) })]));
      if (hint) nodes.push(el("div", { class: "fif-g-hint", text: hint }));
      if (e.question && !e.question.required) nodes.push(el("div", { class: "fif-g-official", text: S.optional }));
      return nodes;
    }

    function showBubble(row, pinned) {
      hideBubble();
      var b = el("div", { class: "fif-bubble", role: "note", id: "fif-bubble", "data-fif-bubble": String(row.index) });
      row.entries.forEach(function (e, i) {
        var block = el("div", { style: i ? "margin-top:8px;border-top:1px solid #e3d6b8;padding-top:8px" : null }, guidanceNodes(e));
        b.appendChild(block);
      });
      b.appendChild(el("button", { type: "button", class: "fif-bubble-close", "aria-label": S.close, text: "×", onclick: function () { hideBubble(); row.btn.focus(); } }));
      var topPct = ((row.y + row.h + 4) / CH) * 100;
      b.style.top = topPct + "%";
      b.style.right = "8px";
      layer.appendChild(b);
      row.btn.setAttribute("aria-expanded", "true");
      row.btn.setAttribute("aria-describedby", "fif-bubble");
      state.bubble = { row: row, el: b, pinned: pinned };
    }
    function hideBubble() {
      if (!state.bubble) return;
      state.bubble.el.remove();
      state.bubble.row.btn.setAttribute("aria-expanded", "false");
      state.bubble.row.btn.removeAttribute("aria-describedby");
      state.bubble = null;
    }
    function toggleBubble(row, pinned) {
      if (state.bubble && state.bubble.row === row && state.bubble.pinned) { hideBubble(); return; }
      showBubble(row, pinned);
    }
    function onDocClick(ev) {
      if (state.bubble && state.bubble.pinned && !state.bubble.el.contains(ev.target) && ev.target !== state.bubble.row.btn) hideBubble();
      if (tagEl && !tagEl.contains(ev.target) && !(ev.target.closest && ev.target.closest(".fif-hit"))) { /* keep tag until sheet closes */ }
    }
    function onKey(ev) {
      if (ev.key !== "Escape") return;
      if (state.bubble) { var b = state.bubble.row.btn; hideBubble(); b.focus(); return; }
      if (sheetOpen) closeSheet();
    }
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKey);

    // ---- active entry & section spotlight ----
    function setActive(e) {
      var prev = state.activeEntry;
      state.activeEntry = e ? e.id : null;
      if (prev && entryById[prev]) { entryById[prev].fields.forEach(renderField); renderEntryStatus(entryById[prev]); }
      if (e) {
        e.fields.forEach(renderField);
        renderEntryStatus(e);
        if (mode === "customer" && steps[state.step] && steps[state.step].kind === "section" && steps[state.step].index !== e.sectionIndex) {
          goToStep(e.sectionIndex, true);
        }
      }
    }

    function sectionBand(si) {
      var top = Infinity, bottom = -Infinity;
      sections[si].fieldKeys.forEach(function (k) { var f = fieldsByKey[k]; if (!f) return; top = Math.min(top, f.rect.yPt); bottom = Math.max(bottom, f.rect.yPt + f.rect.hPt); });
      return { top: Math.max(0, top - 18), bottom: Math.min(CH, bottom + 6) };
    }
    function renderSpotlight() {
      var st = steps[state.step];
      if (!st || st.kind !== "section") { dimTop.style.height = "0"; dimBottom.style.height = "0"; return; }
      var b = sectionBand(st.index);
      dimTop.style.top = "0"; dimTop.style.height = pct(b.top, CH);
      dimBottom.style.top = pct(b.bottom, CH); dimBottom.style.height = pct(CH - b.bottom, CH);
    }

    // ---- scale ----
    function rescale() {
      var w = paper.clientWidth;
      if (w > 0) paper.style.setProperty("--s", String(w / CW));
    }
    var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(rescale) : null;
    if (ro) ro.observe(paper); else window.addEventListener("resize", rescale);

    // ---- progress / steps ----
    function sectionComplete(si) {
      return sections[si].entries.every(function (e) { return !entryMissing(e) && !entryError(e); });
    }
    function renderProgress() {
      if (mode !== "customer") return;
      progressEl.innerHTML = "";
      var st = steps[state.step];
      var nSections = sections.length;
      var label = st.kind === "section" ? fmt(S.sectionOf, { n: st.index + 1, total: nSections }) + " · " + st.title : st.title;
      var allEntries = [];
      sections.forEach(function (s) { allEntries = allEntries.concat(s.entries.filter(function (e) { return e.question && e.question.required; })); });
      var done = allEntries.filter(function (e) { return !entryMissing(e); }).length;
      var ratio = allEntries.length ? done / allEntries.length : 1;
      progressEl.appendChild(el("div", { class: "fif-progress-label", "data-fif-progress": "", text: label }));
      progressEl.appendChild(el("div", { class: "fif-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(ratio * 100)), "aria-label": label }, [el("span", { style: "width:" + Math.round(ratio * 100) + "%" })]));
      var list = el("ol", { class: "fif-steps", "aria-label": S.review });
      steps.forEach(function (s, i) {
        var complete = s.kind === "section" ? sectionComplete(s.index) : false;
        list.appendChild(el("li", null, [el("button", {
          type: "button", class: "fif-step", "data-fif-step": String(i), "aria-current": i === state.step ? "step" : null,
          "data-complete": complete && state.visited[i] ? "true" : "false", disabled: !state.visited[i] && i !== state.step ? true : null,
          text: s.title, onclick: function () { goToStep(i); }
        })]));
      });
      progressEl.appendChild(list);
    }

    function goToStep(i, fromFocus) {
      if (i < 0 || i >= steps.length) return;
      state.step = i;
      state.visited[i] = true;
      renderProgress();
      renderSpotlight();
      renderGuide();
      if (!fromFocus) {
        var st = steps[i];
        if (st.kind === "section") {
          var b = sectionBand(st.index);
          var rect = wrap.getBoundingClientRect();
          var s = paper.clientWidth / CW;
          var y = rect.top + window.pageYOffset + b.top * s - 80;
          if (y < window.pageYOffset || y > window.pageYOffset + window.innerHeight * 0.5) window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        } else {
          rootEl.scrollIntoView({ block: "start", behavior: "smooth" });
        }
      }
      scheduleSave(true);
    }

    // ---- guide panel ----
    var entryEls = {};
    function renderGuide() {
      guideEl.innerHTML = "";
      entryEls = {};
      if (mode === "staff") return renderStaffGuide();
      var st = steps[state.step];
      if (st.kind === "section") renderSectionGuide(st.index);
      else if (st.kind === "supplementary") renderSupplementary();
      else renderReview();
    }

    function trToggle() {
      var cb = el("input", { type: "checkbox", "data-fif-showtr": "" });
      cb.checked = state.showTr;
      cb.addEventListener("change", function () {
        state.showTr = cb.checked;
        try { window.localStorage.setItem("fif.showTr", cb.checked ? "1" : "0"); } catch (e) { /* ignore */ }
        renderGuide();
      });
      return el("label", { class: "fif-toggle" }, [cb, el("span", { text: S.showTranslations })]);
    }

    function entryItem(e) {
      var lab = entryLabel(e);
      var li = el("li", { class: "fif-entry", "data-fif-entry": e.id });
      var title = el("button", { type: "button", class: "fif-entry-btn", lang: "en", onclick: function () { focusEntry(e); } }, [entryOfficial(e)]);
      if (e.question && !e.question.required) title.appendChild(el("span", { class: "fif-opt", lang: lang, text: "(" + S.optional + ")" }));
      li.appendChild(title);
      var valEl = el("div", { class: "fif-entry-val", translate: "no" });
      li.appendChild(valEl);
      if (state.showTr) {
        var trBox = el("div", { class: "fif-entry-tr", "data-fif-entry-tr": e.id });
        trBox.appendChild(el("div", { class: "fif-g-label", text: lab.text }));
        if (lab.pending) trBox.appendChild(el("div", { class: "fif-g-pending", text: S.translationPending }));
        var hint = entryHint(e);
        if (hint) trBox.appendChild(el("div", { class: "fif-g-hint", text: hint }));
        li.appendChild(trBox);
      }
      var msg = el("div", { class: "fif-msgs" });
      li.appendChild(msg);
      if (e.question && canEditEntry(e)) {
        var u = el("input", { type: "checkbox", "data-fif-unsure": questionKey(e.question) });
        u.checked = isUnsureQ(e.question);
        u.addEventListener("change", function () { setUnsure(e, u.checked); });
        li.appendChild(el("label", { class: "fif-unsure" }, [u, el("span", { text: S.notSure })]));
      }
      entryEls[e.id] = { li: li, val: valEl, msg: msg };
      renderEntryStatus(e);
      return li;
    }

    function entryDisplayValue(e) {
      if (e.question && e.question.type === "select") { var v = state.answers[e.question.dataKey]; return v ? optionLabel(e.question, v) : ""; }
      if (e.question) { var a = state.answers[e.question.dataKey]; return a === undefined || a === null ? "" : String(a); }
      var s = state.staffAnswers[e.fields[0].key];
      return s === undefined || s === null ? "" : String(s);
    }

    function renderEntryStatus(e) {
      var rec = entryEls[e.id];
      if (!rec) return;
      rec.li.setAttribute("data-active", state.activeEntry === e.id ? "true" : "false");
      rec.val.textContent = entryDisplayValue(e);
      rec.msg.innerHTML = "";
      var showMissing = (state.validateSection[e.sectionIndex] || state.validateAll) && entryMissing(e);
      if (showMissing) rec.msg.appendChild(el("div", { class: "fif-msg fif-msg--err", "data-fif-missing": e.id, text: S.fieldMissing }));
      var err = entryError(e);
      if (err) rec.msg.appendChild(el("div", { class: "fif-msg fif-msg--err", "data-fif-error": err, text: S[err] }));
      var over = entryOverflow(e);
      if (over) rec.msg.appendChild(el("div", { class: "fif-msg fif-msg--warn", "data-fif-overflow-msg": e.id, text: fmt(S.overflow, { n: over, max: e.fields[0].nBoxes }) }));
      if (mode === "staff") {
        if (staffMissing(e)) rec.msg.appendChild(el("div", { class: "fif-msg fif-msg--err", text: T.staffRequired }));
        if (e.question && isUnsureQ(e.question)) rec.msg.appendChild(el("div", { class: "fif-msg fif-msg--warn", text: T.assistance }));
      }
    }

    function renderSectionGuide(si) {
      var sec = sections[si];
      guideEl.appendChild(el("h3", { text: sec.title }));
      if (sec.titlePending) guideEl.appendChild(el("div", { class: "fif-g-pending", text: S.translationPending }));
      guideEl.appendChild(trToggle());
      var ul = el("ul", { class: "fif-entries" });
      sec.entries.forEach(function (e) { ul.appendChild(entryItem(e)); });
      guideEl.appendChild(ul);
      var alert = el("div", { "data-fif-section-alert": "" });
      guideEl.appendChild(alert);
      if (state.validateSection[si] && !sectionComplete(si)) alert.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", text: S.sectionIncomplete }));
      var nav = el("div", { class: "fif-nav" });
      nav.appendChild(el("button", { type: "button", class: "fif-btn fif-btn--ghost", "data-fif-back": "", text: S.back, disabled: state.step === 0 && !opts.onBack ? true : null, onclick: function () { if (state.step === 0) { if (opts.onBack) flushSave().then(opts.onBack); } else goToStep(state.step - 1); } }));
      nav.appendChild(el("button", { type: "button", class: "fif-btn", "data-fif-next": "", text: S.next, onclick: function () { nextFromSection(si); } }));
      guideEl.appendChild(nav);
    }

    function nextFromSection(si) {
      state.validateSection[si] = true;
      sections[si].entries.forEach(function (e) { e.fields.forEach(renderField); });
      if (!sectionComplete(si)) {
        renderGuide();
        var first = sections[si].entries.filter(function (e) { return entryMissing(e) || entryError(e); })[0];
        if (first && !compact) focusEntry(first);
        var alert = guideEl.querySelector("[data-fif-section-alert] .fif-alert");
        if (alert && compact) alert.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      goToStep(state.step + 1);
    }

    function renderSupplementary() {
      guideEl.appendChild(el("h3", { text: S.supplementary }));
      var box = el("div", { class: "fif-supp" });
      supplementary.forEach(function (q) {
        if (!isGateSatisfied(q.showIf, state.answers)) return;
        var lab = tr(q.labels, "question:" + q.id);
        var id = "fif-supp-" + q.id;
        box.appendChild(el("label", { for: id, text: lab.text + (q.required ? "" : " (" + S.optional + ")") }));
        var cur = state.answers[q.dataKey];
        var ctrl;
        if (q.type === "yesno") {
          ctrl = el("select", { id: id });
          ctrl.appendChild(el("option", { value: "", text: S.selectOption }));
          ctrl.appendChild(el("option", { value: "true", text: S.yes }));
          ctrl.appendChild(el("option", { value: "false", text: S.no }));
          ctrl.value = cur === true ? "true" : cur === false ? "false" : "";
          ctrl.addEventListener("change", function () { state.answers[q.dataKey] = ctrl.value === "" ? undefined : ctrl.value === "true"; scheduleSave(); renderGuide(); refreshAllFields(); });
        } else if (q.type === "select") {
          ctrl = el("select", { id: id });
          ctrl.appendChild(el("option", { value: "", text: S.selectOption }));
          (q.options || []).forEach(function (o) { ctrl.appendChild(el("option", { value: o, text: o })); });
          ctrl.value = cur || "";
          ctrl.addEventListener("change", function () { state.answers[q.dataKey] = ctrl.value; scheduleSave(); });
        } else if (q.type === "text" || q.type === "date") {
          ctrl = el("input", { id: id, type: "text", value: cur || "" });
          ctrl.addEventListener("input", function () { state.answers[q.dataKey] = ctrl.value; scheduleSave(); });
        } else {
          ctrl = el("div", { class: "fif-msg", text: "—" });
        }
        box.appendChild(ctrl);
      });
      guideEl.appendChild(box);
      var nav = el("div", { class: "fif-nav" });
      nav.appendChild(el("button", { type: "button", class: "fif-btn fif-btn--ghost", text: S.back, onclick: function () { goToStep(state.step - 1); } }));
      nav.appendChild(el("button", { type: "button", class: "fif-btn", text: S.next, onclick: function () { goToStep(state.step + 1); } }));
      guideEl.appendChild(nav);
    }

    function allEntries() { var out = []; sections.forEach(function (s) { out = out.concat(s.entries); }); return out; }
    function missingSupplementary() {
      return supplementary.filter(function (q) { return q.required && isGateSatisfied(q.showIf, state.answers) && !isUnsureQ(q) && !hasValue(q, state.answers); });
    }

    function renderReview() {
      guideEl.appendChild(el("h3", { text: S.review }));
      var entries = allEntries();
      var missing = entries.filter(entryMissing);
      var errors = entries.filter(function (e) { return entryError(e); });
      var overs = entries.filter(function (e) { return entryOverflow(e) > 0; });
      var unsure = entries.filter(function (e) { return e.question && isUnsureQ(e.question); });
      var suppMissing = missingSupplementary();
      function list(items) {
        var ul = el("ul", { class: "fif-review-list" });
        items.forEach(function (e) { ul.appendChild(el("li", null, [el("button", { type: "button", class: "fif-entry-btn", text: entryLabel(e).text, onclick: function () { goToStep(e.sectionIndex); focusEntry(e); } })])); });
        return ul;
      }
      if (missing.length || suppMissing.length) {
        guideEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", "data-fif-review-missing": String(missing.length + suppMissing.length) }, [fmt(S.missingCount, { n: missing.length + suppMissing.length })]));
        guideEl.appendChild(list(missing));
      }
      if (errors.length) { guideEl.appendChild(el("div", { class: "fif-alert fif-alert--err" }, [S.invalidDate])); guideEl.appendChild(list(errors)); }
      if (overs.length) { guideEl.appendChild(el("div", { class: "fif-msg fif-msg--warn", "data-fif-review-overflow": String(overs.length), text: fmt(S.overflowCount, { n: overs.length }) })); guideEl.appendChild(list(overs)); }
      if (unsure.length) { guideEl.appendChild(el("div", { class: "fif-msg", text: fmt(S.unsureCount, { n: unsure.length }) })); guideEl.appendChild(list(unsure)); }
      var ok = !missing.length && !errors.length && !suppMissing.length;
      if (ok) guideEl.appendChild(el("div", { class: "fif-alert fif-alert--ok", text: S.readyToSubmit }));
      var resultEl = el("div", { "data-fif-submit-result": "" });
      guideEl.appendChild(resultEl);
      var nav = el("div", { class: "fif-nav" });
      nav.appendChild(el("button", { type: "button", class: "fif-btn fif-btn--ghost", text: S.back, onclick: function () { goToStep(state.step - 1); } }));
      var submitBtn = el("button", { type: "button", class: "fif-btn", "data-fif-submit": "", text: S.submit });
      submitBtn.addEventListener("click", function () {
        if (!ok) {
          state.validateAll = true;
          refreshAllFields();
          resultEl.innerHTML = "";
          resultEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", text: S.missingBeforeSubmit }));
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = S.submitting;
        flushSave().then(function () { return opts.onSubmit(cleanAnswers()); }).then(function () {
          /* the host re-renders on success */
        }, function (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = S.submit;
          resultEl.innerHTML = "";
          resultEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", text: (err && err.message) || String(err) }));
        });
      });
      nav.appendChild(submitBtn);
      guideEl.appendChild(nav);
    }

    function refreshAllFields() { L.fields.forEach(renderField); allEntries().forEach(renderEntryStatus); renderProgress(); }

    // ---- staff guide (all sections, explicit save) ----
    var staffBar;
    function renderStaffGuide() {
      guideEl.appendChild(el("h3", { text: T.staffTitle }));
      if (!opts.canEditCustomer && !opts.canEditStaff) guideEl.appendChild(el("div", { class: "fif-msg", text: T.readOnly }));
      sections.forEach(function (sec) {
        guideEl.appendChild(el("h4", { style: "margin:14px 0 4px;color:#0D3D25", text: sec.title }));
        var ul = el("ul", { class: "fif-entries" });
        sec.entries.forEach(function (e) {
          var li = entryItem(e);
          if (canEditEntry(e)) {
            var f = e.fields[0];
            var ctrl;
            if (f.kind === "checkbox" || (e.question && e.question.type === "select")) {
              ctrl = el("select", { class: "fif-staff-input", "data-fif-staff-input": writeKey(e), "aria-label": entryOfficial(e) });
              ctrl.appendChild(el("option", { value: "", text: "—" }));
              (e.question.options || []).forEach(function (o) { ctrl.appendChild(el("option", { value: o, text: optionLabel(e.question, o) })); });
            } else if (e.question && e.question.datePart === "month") {
              ctrl = el("select", { class: "fif-staff-input", "data-fif-staff-input": writeKey(e), "aria-label": entryOfficial(e) });
              ctrl.appendChild(el("option", { value: "", text: "—" }));
              MONTH_CODES.forEach(function (c) { ctrl.appendChild(el("option", { value: c, text: c })); });
            } else {
              ctrl = el("input", { type: "text", class: "fif-staff-input", "data-fif-staff-input": writeKey(e), "aria-label": entryOfficial(e), autocomplete: "off", spellcheck: "false" });
            }
            var cur = String(readValue(e));
            ctrl.value = e.question && e.question.datePart === "month" ? normalizeMonth(cur) || cur : cur;
            ctrl.addEventListener("focus", function () { setActive(e); });
            ctrl.addEventListener(ctrl.tagName === "SELECT" ? "change" : "input", function () {
              if (e.question && !ctrl.value) {
                ctrl.value = String(readValue(e));
                alertStaff(T.blankNotAllowed);
                return;
              }
              setValue(e, ctrl.value);
              ctrl.setAttribute("data-dirty", "true");
            });
            li.insertBefore(ctrl, li.querySelector(".fif-msgs"));
            var val = li.querySelector(".fif-entry-val");
            if (val && e.question) val.textContent = "";
          } else if (e.question && ["text", "date", "select"].indexOf(e.question.type) === -1) {
            li.appendChild(el("div", { class: "fif-msg", text: T.notEditableHere }));
          }
          ul.appendChild(li);
        });
        guideEl.appendChild(ul);
      });
      if (L.restricted && L.restricted.biOnlySections && L.restricted.biOnlySections.length) {
        guideEl.appendChild(el("h4", { style: "margin:14px 0 4px;color:#5c4f3d", text: T.governmentSections }));
        var gl = el("ul", { class: "fif-review-list", "data-fif-government": "" });
        L.restricted.biOnlySections.forEach(function (s) { gl.appendChild(el("li", { text: s.label })); });
        guideEl.appendChild(gl);
      }
      staffBar = el("div", { class: "fif-sticky" });
      guideEl.appendChild(staffBar);
      renderStaffBar();
    }
    var staffAlertEl = null;
    function alertStaff(msg) {
      if (staffAlertEl) staffAlertEl.remove();
      staffAlertEl = el("div", { class: "fif-alert fif-alert--err", role: "alert", text: msg });
      if (staffBar) staffBar.insertBefore(staffAlertEl, staffBar.firstChild);
    }
    function renderStaffBar() {
      if (!staffBar) return;
      var n = Object.keys(state.dirtyCustomer).length + Object.keys(state.dirtyStaff).length;
      var keep = staffAlertEl;
      staffBar.innerHTML = "";
      if (keep) staffBar.appendChild(keep);
      staffBar.appendChild(el("div", { class: "fif-msg", "data-fif-dirty": String(n), text: n ? fmt(T.unsaved, { n: n }) : T.noChanges }));
      var btn = el("button", { type: "button", class: "fif-btn", "data-fif-staff-save": "", text: T.saveChanges, disabled: n ? null : true });
      btn.addEventListener("click", function () {
        btn.disabled = true;
        btn.textContent = T.saving;
        var customer = {}, staff = {};
        Object.keys(state.dirtyCustomer).forEach(function (k) { customer[k] = state.answers[k]; });
        Object.keys(state.dirtyStaff).forEach(function (k) { staff[k] = state.staffAnswers[k]; });
        Promise.resolve(opts.onStaffSave({ customer: customer, staff: staff })).then(function () {
          state.dirtyCustomer = {}; state.dirtyStaff = {};
          refreshAllFields();
          renderStaffBar();
        }, function (err) {
          alertStaff(fmt(T.saveError, { msg: (err && err.message) || String(err) }));
          renderStaffBar();
        });
      });
      staffBar.appendChild(btn);
      if (opts.staffActionsEl) staffBar.appendChild(opts.staffActionsEl(n));
    }

    // ---- focus helpers ----
    function focusEntry(e) {
      if (mode === "customer" && steps[state.step].kind !== "section") goToStep(e.sectionIndex, true);
      if (mode === "customer" && steps[state.step].index !== e.sectionIndex) goToStep(e.sectionIndex, true);
      setActive(e);
      if (compact && mode === "customer") { openSheet(e); return; }
      var ctrl = mode === "staff" ? guideEl.querySelector('[data-fif-staff-input="' + writeKey(e) + '"]') : fieldEls[e.fields[0].key] && fieldEls[e.fields[0].key].box.querySelector("[data-fif-input]");
      if (ctrl) { ctrl.focus({ preventScroll: true }); fieldEls[e.fields[0].key].box.scrollIntoView({ block: "center", behavior: "smooth" }); }
    }
    function navEntries() {
      if (mode === "customer") return allEntries().filter(function (e) { return canEditEntry(e) && entryApplicable(e); });
      return allEntries().filter(canEditEntry);
    }
    function focusNext(e, dir) {
      var list = navEntries();
      var i = list.indexOf(e);
      var n = list[i + dir];
      if (n) focusEntry(n);
    }

    // ---- bottom sheet (compact customer editor) ----
    var sheet = el("div", { class: "fif-sheet", role: "dialog", "aria-modal": "false", hidden: true, "data-fif-sheet": "" });
    rootEl.appendChild(sheet);
    var sheetOpen = null;
    var tagEl = null;
    function openSheet(e) {
      sheetOpen = e;
      setActive(e);
      sheet.innerHTML = "";
      sheet.hidden = false;
      var lab = entryLabel(e);
      sheet.setAttribute("aria-label", lab.text);
      var list = navEntries();
      var idx = list.indexOf(e);
      sheet.appendChild(el("div", { class: "fif-sheet-head" }, [
        el("div", null, [
          el("div", { class: "fif-counter", text: sections[e.sectionIndex].title + " · " + (idx + 1) + "/" + list.length }),
          el("div", { class: "fif-sheet-title", lang: "en", text: entryOfficial(e) })
        ]),
        el("button", { type: "button", class: "fif-sheet-close", "aria-label": S.close, "data-fif-sheet-close": "", text: "×", onclick: closeSheet })
      ]));
      var guide = el("div", { class: "fif-sheet-guide", "data-fif-sheet-guide": "" }, guidanceNodes(e));
      sheet.appendChild(guide);
      var ctrlWrap = el("div", { class: "fif-sheet-ctrl" });
      var q = e.question, f = e.fields[0];
      var ctrl;
      if (f.kind === "checkbox" || q.type === "select") {
        ctrl = el("div", { class: "fif-radios", role: "radiogroup", "aria-label": lab.text });
        (q.options || []).forEach(function (o) {
          var r = el("input", { type: "radio", name: "fif-sheet-radio", value: o, "data-fif-sheet-option": o });
          r.checked = state.answers[q.dataKey] === o;
          r.addEventListener("change", function () { if (r.checked) setValue(e, o); });
          ctrl.appendChild(el("label", null, [r, el("span", { text: optionLabel(q, o) })]));
        });
      } else if (q.datePart === "month") {
        ctrl = el("select", { "data-fif-sheet-input": "", "aria-label": lab.text });
        ctrl.appendChild(el("option", { value: "", text: S.chooseMonth }));
        MONTH_CODES.forEach(function (c) { ctrl.appendChild(el("option", { value: c, text: monthLabel(c) })); });
        ctrl.value = normalizeMonth(state.answers[q.dataKey]);
        ctrl.addEventListener("change", function () { setValue(e, ctrl.value); });
      } else {
        var numeric = q.datePart === "day" || q.datePart === "year";
        ctrl = el("input", {
          type: "text", "data-fif-sheet-input": "", "aria-label": lab.text, autocomplete: "off", spellcheck: "false", translate: "no",
          autocapitalize: "characters", enterkeyhint: "next", inputmode: numeric ? "numeric" : null,
          maxlength: q.datePart === "day" ? "2" : q.datePart === "year" ? "4" : null
        });
        ctrl.value = readValue(e);
        ctrl.addEventListener("input", function () {
          var v = ctrl.value;
          if (numeric) { var d = v.replace(/\D/g, ""); if (d !== v) ctrl.value = v = d; }
          setValue(e, v);
          renderSheetMsgs(e);
        });
        ctrl.addEventListener("blur", function () { padDay(e, ctrl); });
        ctrl.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); padDay(e, ctrl); var nx = list[idx + 1]; if (nx) openSheet(nx); else closeSheet(); } });
      }
      ctrlWrap.appendChild(ctrl);
      sheet.appendChild(ctrlWrap);
      var msgs = el("div", { "data-fif-sheet-msgs": "" });
      sheet.appendChild(msgs);
      var u = el("input", { type: "checkbox", "data-fif-sheet-unsure": "" });
      u.checked = isUnsureQ(q);
      u.addEventListener("change", function () { setUnsure(e, u.checked); renderSheetMsgs(e); });
      sheet.appendChild(el("label", { class: "fif-unsure" }, [u, el("span", { text: S.notSure })]));
      var nav = el("div", { class: "fif-sheet-nav" });
      nav.appendChild(el("button", { type: "button", class: "fif-btn fif-btn--ghost", "data-fif-sheet-prev": "", text: S.prevField, disabled: idx <= 0 ? true : null, onclick: function () { openSheet(list[idx - 1]); } }));
      nav.appendChild(el("button", { type: "button", class: "fif-btn", "data-fif-sheet-next": "", text: idx < list.length - 1 ? S.nextField : S.done, onclick: function () { var nx = list[idx + 1]; if (nx) openSheet(nx); else closeSheet(); } }));
      sheet.appendChild(nav);
      renderSheetMsgs(e);
      showTag(e);
      // keep the field visible above the sheet
      requestAnimationFrame(function () {
        var fr = fieldEls[f.key].box.getBoundingClientRect();
        var sheetTop = window.innerHeight - sheet.offsetHeight;
        if (fr.bottom > sheetTop - 12 || fr.top < 60) window.scrollBy({ top: fr.top - Math.max(70, (sheetTop - fr.height) / 2), behavior: "smooth" });
        if (ctrl.focus && ctrl.tagName !== "DIV") ctrl.focus({ preventScroll: true });
      });
    }
    function renderSheetMsgs(e) {
      var box = sheet.querySelector("[data-fif-sheet-msgs]");
      if (!box) return;
      box.innerHTML = "";
      var err = entryError(e);
      if (err) box.appendChild(el("div", { class: "fif-msg fif-msg--err", "data-fif-error": err, text: S[err] }));
      var over = entryOverflow(e);
      if (over) box.appendChild(el("div", { class: "fif-msg fif-msg--warn", "data-fif-overflow-msg": e.id, text: fmt(S.overflow, { n: over, max: e.fields[0].nBoxes }) }));
    }
    function closeSheet() {
      if (!sheetOpen) return;
      var e = sheetOpen;
      sheetOpen = null;
      sheet.hidden = true;
      sheet.innerHTML = "";
      hideTag();
      var hit = fieldEls[e.fields[0].key] && fieldEls[e.fields[0].key].box.querySelector(".fif-hit");
      if (hit) hit.focus({ preventScroll: true });
      flushSave();
    }
    // A translated tag pinned just above the tapped field (mobile
    // "guidance near the field"), dismissable on its own.
    function showTag(e) {
      hideTag();
      var lab = entryLabel(e);
      if (lang === "en") return;
      var f = e.fields[0];
      tagEl = el("div", { class: "fif-tag", "data-fif-tag": "", lang: lang, style: "left:" + pct(Math.max(0, f.rect.xPt), CW) + ";bottom:" + pct(CH - f.rect.yPt + 1, CH) }, [lab.text, el("button", { type: "button", "aria-label": S.close, text: "×", onclick: function (ev) { ev.stopPropagation(); hideTag(); } })]);
      layer.appendChild(tagEl);
    }
    function hideTag() { if (tagEl) { tagEl.remove(); tagEl = null; } }

    // ---- autosave (customer) ----
    function cleanAnswers() {
      var out = {};
      Object.keys(state.answers).forEach(function (k) { if (state.answers[k] !== undefined) out[k] = state.answers[k]; });
      return out;
    }
    function setSaveState(s, text) { saveEl.setAttribute("data-state", s); saveEl.textContent = text; }
    var lastSaved = JSON.stringify(cleanAnswers());
    var savePromise = Promise.resolve();
    function scheduleSave(immediate) {
      if (mode !== "customer" || !opts.onSaveDraft || !opts.editable) return;
      clearTimeout(state.saveTimer);
      // Never claim "saved" while a change is still waiting for the debounce.
      if (JSON.stringify(cleanAnswers()) !== lastSaved) setSaveState("saving", S.saving);
      state.saveTimer = setTimeout(doSave, immediate ? 0 : 900);
    }
    function doSave() {
      var snapshot = JSON.stringify(cleanAnswers());
      if (snapshot === lastSaved) return savePromise;
      setSaveState("saving", S.saving);
      savePromise = savePromise.then(function () {
        return Promise.resolve(opts.onSaveDraft(JSON.parse(snapshot))).then(function () {
          lastSaved = snapshot;
          if (JSON.stringify(cleanAnswers()) === snapshot) setSaveState("saved", S.saved);
        }, function () {
          setSaveState("error", S.saveFailed);
          clearTimeout(state.saveTimer);
          state.saveTimer = setTimeout(doSave, 5000);
        });
      });
      return savePromise;
    }
    function flushSave() {
      if (mode !== "customer" || !opts.onSaveDraft || !opts.editable) return Promise.resolve();
      clearTimeout(state.saveTimer);
      return doSave();
    }

    // ---- initial render ----
    L.fields.forEach(buildFieldEl);
    // Row indicators on pointer layouts; on touch/narrow layouts guidance
    // opens with the field itself (sheet + tag beside the field) and the
    // section-wide toggle, since rows are too close for separate targets.
    if (!compact) buildRows();
    rescale();
    if (img.complete) rescale(); else img.addEventListener("load", rescale);
    // Resume: a draft with answers reopens at its first incomplete section
    // (or at review when everything required is filled in), with every
    // earlier step reachable from the step list.
    if (mode === "customer" && opts.editable) {
      var hasAnswers = Object.keys(state.answers).some(function (k) { return k !== "__unsureFields" && state.answers[k] !== "" && state.answers[k] != null; });
      if (hasAnswers) {
        var resumeAt = steps.length - 1;
        for (var si = 0; si < sections.length; si++) { if (!sectionComplete(si)) { resumeAt = si; break; } }
        if (resumeAt === steps.length - 1 && supplementary.length && missingSupplementary().length) resumeAt = steps.length - 2;
        for (var vi = 0; vi <= resumeAt; vi++) state.visited[vi] = true;
        state.step = resumeAt;
      }
    }
    if (mode === "customer") { renderProgress(); renderSpotlight(); }
    renderGuide();
    if (mode === "customer" && opts.editable) setSaveState("saved", "");

    if (mq && mode === "customer") {
      var onMq = function () {
        var c = mq.matches;
        if (c === compact) return;
        compact = c;
        closeSheet();
        Object.keys(fieldEls).forEach(function (k) { fieldEls[k].box.remove(); });
        rows.forEach(function (r) { r.btn.remove(); });
        rows = [];
        fieldEls = {};
        L.fields.forEach(buildFieldEl);
        if (!compact) buildRows();
      };
      if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
    }

    return {
      getAnswers: cleanAnswers,
      getStaffAnswers: function () { return Object.assign({}, state.staffAnswers); },
      flushSave: flushSave,
      missingTranslations: missingTranslations,
      isCompact: function () { return compact; },
      destroy: function () {
        state.destroyed = true;
        clearTimeout(state.saveTimer);
        document.removeEventListener("click", onDocClick);
        document.removeEventListener("keydown", onKey);
        if (ro) ro.disconnect();
        container.innerHTML = "";
      }
    };
  }

  return {
    mount: mount,
    valueForField: valueForField,
    validateDate: validateDate,
    normalizeMonth: normalizeMonth,
    overflowCount: overflowCount,
    STRINGS: STRINGS,
    LANGS: LANGS
  };
});
