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
      selectOption: "Choose one",
      hintPointer: "Click any row of boxes on the form to fill it in. Highlights and translations are guidance only and are never printed.",
      hintTouch: "Tap a row of boxes to fill it in. Highlights and translations are never printed.",
      onTheForm: "On the form",
      naToggle: "Not applicable — I don't have one",
      naNote: "Shown as “N/A”. FIS staff review it before “N/A” is printed on the official form.",
      showTrOnForm: "Show translations on the form",
      reviewIntro: "This is your completed form. Select any field to change it, then submit.",
      keyboardHint: "Tab or Enter: next field · Shift+Tab: previous · Esc: close",
      naCount: "{n} field(s) marked not applicable",
      guidanceFor: "Guidance",
      naRequired: "The official form says not to leave this blank: enter it, choose “Not applicable”, or tick “I'm not sure”."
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
      selectOption: "请选择",
      hintPointer: "点击表格上的任一行方格即可填写。高亮和翻译仅供参考，不会被打印。",
      hintTouch: "点击一行方格即可填写。高亮和翻译不会被打印。",
      onTheForm: "表格原文",
      naToggle: "不适用——我没有此项",
      naNote: "显示为“N/A”。FIS 工作人员审核后才会在官方表格上打印“N/A”。",
      showTrOnForm: "在表格上显示翻译",
      reviewIntro: "这是您填写完成的表格。点击任一栏位即可修改，然后提交。",
      keyboardHint: "Tab 或 Enter：下一栏 · Shift+Tab：上一栏 · Esc：关闭",
      naCount: "{n} 个栏位标记为不适用",
      guidanceFor: "说明",
      naRequired: "官方表格要求此项不得留空：请填写、选择“不适用”，或勾选“我不确定”。"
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
      selectOption: "請選擇",
      hintPointer: "點擊表格上的任一行方格即可填寫。醒目標示和翻譯僅供參考，不會被列印。",
      hintTouch: "點擊一行方格即可填寫。醒目標示和翻譯不會被列印。",
      onTheForm: "表格原文",
      naToggle: "不適用——我沒有此項",
      naNote: "顯示為「N/A」。FIS 工作人員審核後才會在官方表格上列印「N/A」。",
      showTrOnForm: "在表格上顯示翻譯",
      reviewIntro: "這是您填寫完成的表格。點擊任一欄位即可修改，然後提交。",
      keyboardHint: "Tab 或 Enter：下一欄 · Shift+Tab：上一欄 · Esc：關閉",
      naCount: "{n} 個欄位標記為不適用",
      guidanceFor: "說明",
      naRequired: "官方表格要求此項不得留空：請填寫、選擇「不適用」，或勾選「我不確定」。"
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
      selectOption: "선택하세요",
      hintPointer: "양식에서 칸이 있는 줄을 클릭하여 작성하십시오. 강조 표시와 번역은 안내용이며 인쇄되지 않습니다.",
      hintTouch: "칸이 있는 줄을 눌러 작성하십시오. 강조 표시와 번역은 인쇄되지 않습니다.",
      onTheForm: "양식 원문",
      naToggle: "해당 없음 — 없습니다",
      naNote: "“N/A”로 표시됩니다. FIS 직원이 검토한 후에만 공식 양식에 “N/A”가 인쇄됩니다.",
      showTrOnForm: "양식에 번역 표시",
      reviewIntro: "작성이 완료된 양식입니다. 수정할 항목을 선택한 후 제출하십시오.",
      keyboardHint: "Tab 또는 Enter: 다음 항목 · Shift+Tab: 이전 항목 · Esc: 닫기",
      naCount: "해당 없음으로 표시된 항목 {n}개",
      guidanceFor: "안내",
      naRequired: "공식 양식은 이 항목을 비워 두지 말라고 합니다. 입력하거나 “해당 없음”을 선택하거나 “확실하지 않음”에 체크하세요."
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
      selectOption: "選択してください",
      hintPointer: "様式のマス目の行をクリックして記入してください。強調表示と翻訳は案内用で、印刷されません。",
      hintTouch: "マス目の行をタップして記入してください。強調表示と翻訳は印刷されません。",
      onTheForm: "様式の原文",
      naToggle: "該当なし — ありません",
      naNote: "「N/A」と表示されます。FIS スタッフの確認後にのみ、公式様式に「N/A」が印刷されます。",
      showTrOnForm: "様式に翻訳を表示",
      reviewIntro: "記入済みの様式です。変更する項目を選択してから送信してください。",
      keyboardHint: "Tab または Enter：次の項目 · Shift+Tab：前の項目 · Esc：閉じる",
      naCount: "該当なしの項目：{n} 件",
      guidanceFor: "案内",
      naRequired: "公式様式では空欄にしないよう求められています。入力するか、「該当なし」を選ぶか、「よくわからない」にチェックしてください。"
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
      selectOption: "Hãy chọn",
      hintPointer: "Nhấp vào một hàng ô trên mẫu đơn để điền. Phần tô sáng và bản dịch chỉ để hướng dẫn và không bao giờ được in.",
      hintTouch: "Chạm vào một hàng ô để điền. Phần tô sáng và bản dịch không bao giờ được in.",
      onTheForm: "Trên mẫu đơn",
      naToggle: "Không áp dụng — tôi không có",
      naNote: "Hiển thị là “N/A”. Nhân viên FIS sẽ kiểm tra trước khi in “N/A” trên mẫu đơn chính thức.",
      showTrOnForm: "Hiển thị bản dịch trên mẫu đơn",
      reviewIntro: "Đây là mẫu đơn bạn đã điền. Chọn bất kỳ mục nào để sửa, sau đó gửi.",
      keyboardHint: "Tab hoặc Enter: mục tiếp theo · Shift+Tab: mục trước · Esc: đóng",
      naCount: "{n} mục được đánh dấu không áp dụng",
      guidanceFor: "Hướng dẫn",
      naRequired: "Mẫu đơn chính thức yêu cầu không để trống mục này: hãy điền, chọn “Không áp dụng”, hoặc đánh dấu “Tôi không chắc”."
    }
  };

  var STAFF_STRINGS = {
    legendCustomer: "Customer field",
    legendStaff: "Staff field",
    legendReview: "Needs attention",
    legendProtected: "Protected — BI use / wet ink",
    legendNote: "Editor markers only — never printed.",
    saveChanges: "Save changes",
    unsaved: "{n} unsaved change(s)",
    noChanges: "No unsaved changes",
    saving: "Saving…",
    saveError: "Save failed: {msg}",
    readOnly: "Read-only in this status",
    staffRequired: "Staff field — required before approval",
    customerField: "Customer answer",
    staffField: "Staff field",
    customerOriginal: "Customer's answer: {v}",
    assistance: "Customer asked FIS for help",
    assistanceBadge: "Help requested",
    resolve: "Mark resolved",
    resolvePending: "Request resolved — recorded when you save",
    resolvedOnSave: "Entering a value resolves this request when you save",
    blankNotAllowed: "A customer answer cannot be cleared here — enter the corrected value instead.",
    notEditableHere: "Not editable here — use the standard staff view.",
    repeatReadOnly: "Entered by the customer. Staff cannot change these rows; request a revision so the customer can correct them.",
    governmentSections: "Government-reserved (never filled by FIS)",
    issues: "Needs attention",
    noIssues: "No outstanding issues",
    issueMissing: "required, not answered",
    issueStaffMissing: "staff field required",
    issueOverflow: "too long for the boxes (+{n})",
    issueError: "invalid date",
    issueNaUnanswered: "blank — enter it or confirm N/A (the form says not to leave it blank)",
    issueNa: "prints N/A",
    naConfirmed: "Confirmed not applicable — prints “{v}” on the final documents.",
    naUnanswered: "Unanswered. {instruction}",
    naMark: "Mark not applicable",
    naUnmark: "Withdraw N/A (must then be answered)",
    customerSubmitted: "Customer's original answer: {v}",
    suppTitle: "Answers not printed on the form",
    suppNotApplicable: "Not applicable (controlling answer is “No”) — a stored answer is kept as history and never printed.",
    yes: "Yes",
    no: "No",
    basisLabel: "Basis for these corrections",
    basisNone: "— choose —",
    basisCorrespondence: "Customer correspondence (verified)",
    basisDocument: "Document verified",
    basisRecord: "FIS record",
    historyAssistance: "Earlier help request resolved by {by} ({at})",
    historyCorrected: "Corrected by {by} ({at})",
    historyNa: "N/A confirmed by {by} ({at})",
    historyNaWithdrawn: "N/A withdrawn by {by} ({at})",
    keyboardHint: "Tab / Enter: next field · Shift+Tab: previous · Esc: close",
    prev: "Previous",
    next: "Next"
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

  function questionKey(q) { return q.unsureKey || (q.type === "repeatable-group" ? q.groupDataKey : q.dataKey); }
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
    ".fif{--fif-green:#0D3D25;--fif-gold:#C3963B;--fif-gold-text:#816327;--fif-cream:#F7F4EF;--fif-ink:#111;--fif-red:#B3261E;--fif-blue:#2F5D8A;--fif-amber:#8a5a00;color:#242824;font-size:16px;line-height:1.45;width:100%;box-sizing:border-box;position:relative}",
    ".fif *,.fif *::before,.fif *::after{box-sizing:border-box}",
    /* toolbar: progress, steps, translation toggle, save status */
    ".fif-bar{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 16px;margin:0 0 8px}",
    ".fif-bar-main{flex:1 1 240px;min-width:0}",
    ".fif-progress-label{font-size:.92rem;font-weight:600;color:var(--fif-green);margin-bottom:5px}",
    ".fif-track{height:5px;background:#e6e1d6;border-radius:3px;overflow:hidden}",
    ".fif-track>span{display:block;height:100%;background:var(--fif-gold);transition:width .25s}",
    ".fif-tools{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap}",
    ".fif-save{font-size:.82rem;color:var(--fif-green);min-height:1.2em;white-space:nowrap}",
    ".fif-save[data-state=error]{color:var(--fif-red)}",
    ".fif-toggle{display:inline-flex;gap:6px;align-items:center;font-size:.85rem;cursor:pointer;color:var(--fif-green);min-height:32px}",
    ".fif-toggle input{width:18px;height:18px;margin:0;flex:none}",
    ".fif .fif-steps{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px;padding:0;list-style:none}",
    ".fif-step{font:inherit;font-size:.8rem;border:1px solid #d8d1c2;background:#fff;color:var(--fif-green);border-radius:999px;padding:3px 10px;cursor:pointer;min-height:30px}",
    ".fif-step[aria-current=step]{background:var(--fif-green);color:#fff;border-color:var(--fif-green)}",
    ".fif-step[data-complete=true]::before{content:'✓ ';color:var(--fif-gold)}",
    ".fif-step:disabled{cursor:default;opacity:.55}",
    ".fif-hint{font-size:.84rem;color:#626862;margin:0 0 8px}",
    /* the document */
    ".fif-viewport{position:relative;background:#fff;border:1px solid #ddd6c8;border-radius:4px;box-shadow:0 1px 4px rgba(0,0,0,.12)}",
    ".fif-viewport[data-crop=true]{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;scrollbar-width:thin}",
    ".fif-paper{position:relative;width:100%;--s:1}",
    ".fif-bg{display:block;width:100%;height:auto;user-select:none;-webkit-user-select:none;pointer-events:none}",
    ".fif-layer{position:absolute;inset:0}",
    ".fif-dim{position:absolute;left:0;right:0;background:rgba(247,244,239,.5);pointer-events:none}",
    ".fif-field{position:absolute;border-radius:2px}",
    ".fif-field[data-editable=true]{cursor:text}",
    ".fif-field[data-editable=true]:hover{outline:1px dashed var(--fif-gold)}",
    ".fif-field[data-active=true]{outline:2px solid var(--fif-gold);background:rgba(195,150,59,.12)}",
    ".fif-field[data-missing=true]{outline:2px dashed var(--fif-red);background:rgba(179,38,30,.07)}",
    ".fif-field[data-error=true]{outline:2px solid var(--fif-red);background:rgba(179,38,30,.07)}",
    ".fif-field[data-disabled=true]{background:repeating-linear-gradient(45deg,rgba(98,104,98,.12) 0 4px,transparent 4px 8px)}",
    ".fif-char{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;color:var(--fif-ink);pointer-events:none;line-height:1}",
    ".fif-char[data-caret=true]{background:rgba(195,150,59,.35)}",
    ".fif-char[data-auto=true]{color:#7a7a7a}",
    ".fif-free{position:absolute;left:0;right:0;white-space:nowrap;overflow:hidden;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;color:var(--fif-ink);pointer-events:none}",
    ".fif-check{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:Helvetica,Arial,sans-serif;font-weight:700;color:var(--fif-ink);pointer-events:none}",
    ".fif-over{position:absolute;top:50%;transform:translateY(-50%);left:calc(100% + 2px);background:var(--fif-red);color:#fff;font-size:11px;font-weight:700;border-radius:8px;padding:1px 5px;white-space:nowrap;pointer-events:none;z-index:2}",
    ".fif-badge{position:absolute;top:-9px;right:0;background:var(--fif-blue);color:#fff;font-size:10px;line-height:1.5;border-radius:6px;padding:0 5px;white-space:nowrap;pointer-events:none;z-index:2}",
    ".fif-badge[data-kind=na]{background:#6b6b6b}",
    ".fif-input{position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0;margin:0;padding:0;font-size:16px;cursor:text;background:transparent}",
    ".fif-input.fif-input--free{opacity:1;color:transparent;caret-color:var(--fif-green);background:transparent;outline:none;font-family:Helvetica,Arial,sans-serif;padding-left:calc(var(--s)*3px)}",
    "select.fif-input{cursor:pointer}",
    ".fif-hit{position:absolute;inset:-4px 0;width:100%;background:transparent;border:0;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:rgba(195,150,59,.25)}",
    ".fif-cb:focus-visible{outline:3px solid var(--fif-green);outline-offset:1px}",
    ".fif-hit:focus-visible{outline:2px solid var(--fif-green);outline-offset:-2px}",
    ".fif-cb{position:absolute;inset:-3px;width:calc(100% + 6px);height:calc(100% + 6px);background:transparent;border:0;cursor:pointer;padding:0}",
    /* guidance indicators + bubble (pointer layouts) */
    ".fif-tr{--d:clamp(18px,calc(var(--s) * 13px),22px);position:absolute;width:var(--d);height:var(--d);margin-top:calc(var(--d) / -2);border-radius:50%;border:1px solid var(--fif-gold);background:var(--fif-cream);color:var(--fif-gold-text);font-size:calc(var(--d) * .55);font-weight:700;line-height:calc(var(--d) - 2px);text-align:center;cursor:pointer;padding:0;z-index:3;box-shadow:0 1px 2px rgba(0,0,0,.15)}",
    ".fif-tr:hover,.fif-tr[aria-expanded=true]{background:var(--fif-gold);color:#fff}",
    ".fif-tr:focus-visible{outline:3px solid var(--fif-green);outline-offset:2px}",
    ".fif-bubble{position:absolute;z-index:7;max-width:min(340px,92%);background:var(--fif-cream);border:1px solid var(--fif-gold);border-left:4px solid var(--fif-gold);border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.18);padding:10px 34px 10px 12px;font-size:.9rem;color:#242824}",
    ".fif-x{position:absolute;top:3px;right:3px;width:28px;height:28px;border:0;background:transparent;font-size:18px;line-height:1;cursor:pointer;color:var(--fif-green)}",
    ".fif-g-label{font-weight:700;color:var(--fif-green);font-size:1rem}",
    ".fif-g-official{font-size:.78rem;color:#626862;margin-top:1px}",
    ".fif-g-hint{margin-top:4px;font-size:.86rem}",
    ".fif-g-pending{font-size:.76rem;color:var(--fif-gold-text);font-style:italic}",
    ".fif-opt{font-size:.75rem;color:#626862;font-weight:400;margin-left:6px}",
    /* translated row labels on the form (persistent toggle) */
    ".fif-rowtag{position:absolute;z-index:3;transform:translateY(-100%);background:var(--fif-cream);border:1px solid rgba(195,150,59,.75);border-left:3px solid var(--fif-gold);color:#3b2f12;border-radius:3px;padding:0 5px;font-size:max(9px,calc(var(--s) * 7px));line-height:1.35;white-space:nowrap;pointer-events:none;max-width:60%;overflow:hidden;text-overflow:ellipsis}",
    ".fif-tag{position:absolute;z-index:4;background:var(--fif-green);color:#fff;font-size:.8rem;border-radius:4px;padding:2px 26px 2px 8px;white-space:nowrap;max-width:94%;overflow:hidden;text-overflow:ellipsis}",
    ".fif-tag button{position:absolute;right:0;top:0;bottom:0;width:24px;border:0;background:transparent;color:#fff;cursor:pointer;font-size:14px}",
    /* contextual editor: popover on pointer layouts */
    ".fif-pop{position:absolute;z-index:6;width:min(380px,calc(100% - 8px));background:#fff;border:1px solid #d8cdb5;border-top:3px solid var(--fif-gold);border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:10px 34px 10px 12px;font-size:.88rem}",
    ".fif-pop .fif-x{top:4px}",
    ".fif-row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-top:6px}",
    ".fif-mini{font:inherit;font-size:.8rem;font-weight:600;border:1px solid var(--fif-green);background:#fff;color:var(--fif-green);border-radius:4px;padding:3px 10px;min-height:30px;cursor:pointer}",
    ".fif-mini--solid{background:var(--fif-green);color:#fff}",
    ".fif-mini[aria-pressed=true]{background:#5f625f;border-color:#5f625f;color:#fff}",
    ".fif-mini:disabled{opacity:.5;cursor:default}",
    ".fif-kbd{font-size:.72rem;color:#7a7f7a;margin-left:auto}",
    ".fif-msg{font-size:.83rem;margin-top:4px}",
    ".fif-msg--err{color:var(--fif-red)}",
    ".fif-msg--warn{color:var(--fif-amber)}",
    ".fif-msg--info{color:#4d524d}",
    ".fif-unsure{display:inline-flex;gap:6px;align-items:flex-start;font-size:.83rem;cursor:pointer}",
    ".fif-unsure input{width:18px;height:18px;margin:1px 0 0;flex:none}",
    /* footer / review */
    ".fif-foot{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-top:10px}",
    ".fif-foot-msg{flex:1 1 220px;min-width:0}",
    ".fif-foot-msg:empty{flex:1 1 0}",
    ".fif[data-compact=true] .fif-foot-msg:not(:empty){flex-basis:100%;order:-1}",
    ".fif[data-compact=true] .fif-foot .fif-btn{flex:1 1 0}",
    ".fif[data-compact=true] .fif-steps{display:none}",
    ".fif[data-compact=true][data-step=review] .fif-steps{display:flex}",
    ".fif-btn{font:inherit;font-weight:600;border-radius:4px;padding:9px 18px;min-height:44px;cursor:pointer;border:2px solid var(--fif-green);background:var(--fif-green);color:#fff}",
    ".fif-btn--ghost{background:#fff;color:var(--fif-green)}",
    ".fif-btn:disabled{opacity:.6;cursor:default}",
    ".fif-btn:focus-visible,.fif-mini:focus-visible,.fif-step:focus-visible{outline:3px solid var(--fif-gold);outline-offset:2px}",
    ".fif-classic{display:inline-block;margin-top:10px;background:none;border:0;padding:0;color:var(--fif-green);text-decoration:underline;cursor:pointer;font:inherit;font-size:.85rem}",
    ".fif-alert{border-radius:4px;padding:8px 12px;margin:0;font-size:.9rem}",
    ".fif-alert--err{background:#fbeceb;color:var(--fif-red);border:1px solid #efc6c3}",
    ".fif-alert--ok{background:#eef2ee;color:var(--fif-green);border:1px solid #cfdccf}",
    ".fif-summary{margin-top:10px;display:grid;gap:6px}",
    ".fif .fif-linklist{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 0;padding:0;list-style:none}",
    ".fif-link{font:inherit;font-size:.82rem;background:#fff;border:1px solid #d8d1c2;border-radius:999px;padding:2px 10px;color:var(--fif-green);cursor:pointer;min-height:28px}",
    ".fif-supp{display:grid;gap:4px;max-width:520px}",
    ".fif-supp label{font-weight:600;margin-top:8px}",
    ".fif-supp input[type=text],.fif-supp select{width:100%;font-size:16px;padding:8px 10px;border:1px solid #c9c1b1;border-radius:4px;min-height:44px}",
    ".fif-divider{position:absolute;left:0;right:0;background:#ece7dc;display:flex;align-items:center;justify-content:center;font-size:11px;color:#626862}",
    /* bottom sheet (touch / narrow customer layouts) */
    ".fif-sheet{position:fixed;left:0;right:0;bottom:0;z-index:1000;background:#fff;border-top:3px solid var(--fif-gold);border-radius:14px 14px 0 0;box-shadow:0 -6px 24px rgba(0,0,0,.22);padding:10px 14px calc(8px + env(safe-area-inset-bottom));max-height:70vh;display:flex;flex-direction:column;overflow:hidden}",
    ".fif-sheet-body{overflow-y:auto;flex:1 1 auto;min-height:0;-webkit-overflow-scrolling:touch}",
    ".fif-sheet-foot{flex:none;border-top:1px solid #eee8dc;margin-top:6px;padding-top:6px}",
    ".fif-sheet-body .fif-g-hint{font-size:.84rem;color:#3b403b;margin-top:6px}",
    ".fif-docrow{display:flex;gap:12px;align-items:flex-start}",
    ".fif-docrow>.fif-viewport{flex:1 1 auto;min-width:0}",
    ".fif-rail{display:none;position:relative;flex:0 0 190px;align-self:stretch}",
    ".fif[data-rail=true] .fif-rail{display:block}",
    ".fif-rail-item{position:absolute;left:0;right:0;font-size:.78rem;line-height:1.25;color:#3b2f12;background:var(--fif-cream);border-left:3px solid var(--fif-gold);border-radius:3px;padding:1px 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".fif-trstrip{display:flex;flex-wrap:wrap;gap:4px 6px;margin:0 0 6px}",
    ".fif-trstrip:empty{display:none}",
    ".fif-strip-item{font-size:.82rem;color:#3b2f12;background:var(--fif-cream);border:1px solid rgba(195,150,59,.6);border-left:3px solid var(--fif-gold);border-radius:3px;padding:1px 6px}",
    ".fif-strip-item[data-active=true]{background:var(--fif-green);color:#fff;border-color:var(--fif-green)}",
    ".fif-sheet[hidden]{display:none}",
    ".fif-sheet-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}",
    ".fif-sheet-close{width:36px;height:36px;border:0;background:var(--fif-cream);border-radius:50%;font-size:20px;cursor:pointer;color:var(--fif-green);flex:none}",
    ".fif-counter{font-size:.76rem;color:#626862}",
    ".fif-sheet-ctrl{margin-top:8px}",
    ".fif-sheet-ctrl input[type=text],.fif-sheet-ctrl select{width:100%;font-size:18px;padding:8px 12px;border:2px solid #c9c1b1;border-radius:6px;min-height:46px;background:#fff;font-family:inherit}",
    ".fif-sheet-ctrl input[type=text]:focus,.fif-sheet-ctrl select:focus{outline:none;border-color:var(--fif-gold);box-shadow:0 0 0 3px rgba(195,150,59,.3)}",
    ".fif-radios{display:flex;gap:8px;flex-wrap:wrap}",
    ".fif-radios label{flex:1 1 130px;display:flex;gap:10px;align-items:center;border:2px solid #c9c1b1;border-radius:6px;padding:8px 12px;min-height:48px;cursor:pointer;line-height:1.25}",
    ".fif-radios--stack label{flex-basis:100%}",
    ".fif-radios label:has(input:checked){border-color:var(--fif-green);background:rgba(13,61,37,.05)}",
    ".fif-radios input{flex:none}",
    ".fif-radios input{width:20px;height:20px}",
    ".fif-sheet-nav{display:flex;gap:8px;margin-top:10px}",
    ".fif-sheet-nav .fif-btn{flex:1;padding:8px}",
    /* staff mode */
    ".fif--staff .fif-field[data-owner=customer]{box-shadow:inset 0 0 0 1px rgba(47,93,138,.55)}",
    ".fif--staff .fif-field[data-owner=staff]{box-shadow:inset 0 0 0 2px rgba(13,61,37,.6);background:rgba(13,61,37,.05)}",
    ".fif--staff .fif-field[data-review=true]{background:rgba(214,150,20,.16);box-shadow:inset 0 0 0 2px rgba(214,150,20,.85)}",
    ".fif--staff .fif-field[data-dirty=true]{background:rgba(195,150,59,.24)}",
    ".fif--staff .fif-field[data-active=true]{outline:2px solid var(--fif-green)}",
    ".fif-protected{position:absolute;border:2px dashed #7a6a55;background:repeating-linear-gradient(135deg,rgba(122,106,85,.16) 0 6px,rgba(122,106,85,.04) 6px 12px);pointer-events:none}",
    ".fif-protected span{position:absolute;left:4px;top:4px;background:#5c4f3d;color:#fff;font-size:11px;padding:1px 6px;border-radius:3px;max-width:96%}",
    ".fif-legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:.78rem;margin:0 0 8px;align-items:center;color:#4d524d}",
    ".fif-legend i{display:inline-block;width:13px;height:13px;border-radius:2px;vertical-align:-2px;margin-right:4px}",
    ".fif-legend .lc{box-shadow:inset 0 0 0 2px rgba(47,93,138,.8)}",
    ".fif-legend .ls{box-shadow:inset 0 0 0 2px rgba(13,61,37,.8);background:rgba(13,61,37,.08)}",
    ".fif-legend .lr{background:rgba(214,150,20,.3);box-shadow:inset 0 0 0 2px rgba(214,150,20,.9)}",
    ".fif-legend .lp{border:2px dashed #7a6a55;background:rgba(122,106,85,.16)}",
    ".fif-issues{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 10px;font-size:.84rem;position:sticky;top:0;z-index:9;background:#fff;border:1px solid #e3ddd0;border-radius:4px;padding:6px 8px;box-shadow:0 2px 6px rgba(0,0,0,.05)}",
    ".fif-issues strong{color:var(--fif-green);margin-right:4px}",
    ".fif-issue{font:inherit;font-size:.8rem;border-radius:999px;padding:2px 10px;min-height:28px;cursor:pointer;border:1px solid #e0b860;background:#fff7e3;color:#5a4100}",
    ".fif-issue[data-severity=info]{border-color:#cfcfcf;background:#f4f4f4;color:#4d524d}",
    ".fif-issue[data-severity=assist]{border-color:#9db4cc;background:#eaf1f8;color:#1f3f60}",
    ".fif-issue:focus-visible{outline:3px solid var(--fif-gold);outline-offset:1px}",
    ".fif-sticky{position:sticky;bottom:0;z-index:8;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;background:#fff;border-top:1px solid #e3ddd0;box-shadow:0 -4px 12px rgba(0,0,0,.06);padding:10px 4px;margin-top:10px}",
    ".fif-sticky form{margin:0}",
    ".fif-staff-supp{margin-top:12px;border:1px solid #e3ddd0;border-radius:6px;padding:10px 12px;background:#fff;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px 16px;font-size:.88rem}",
    ".fif-staff-supp:empty{display:none}",
    ".fif-staff-supp>strong{grid-column:1/-1;color:var(--fif-green)}",
    ".fif-supp-row{display:flex;flex-direction:column;gap:3px}",
    ".fif-supp-row[data-error=true] .fif-supp-ctrl{border-color:var(--fif-red)}",
    ".fif-supp-ctrl{font:inherit;font-size:.9rem;padding:5px 8px;border:1px solid #c9c1b1;border-radius:4px;min-height:34px;background:#fff}",
    /* host pages (e.g. the Staff Portal) style bare button:hover; keep ours legible */
    ".fif .fif-mini:hover,.fif .fif-link:hover,.fif .fif-step:hover:not(:disabled):not([aria-current=step]),.fif .fif-btn--ghost:hover{background:#f2efe6;color:var(--fif-green)}",
    ".fif .fif-mini--solid:hover,.fif .fif-btn:not(.fif-btn--ghost):hover{background:#145a37;color:#fff}",
    ".fif .fif-issue:hover{filter:brightness(.96)}",
    ".fif .fif-x:hover,.fif .fif-sheet-close:hover{background:var(--fif-cream);color:var(--fif-green)}",
    ".fif .fif-hit:hover,.fif .fif-cb:hover{background:transparent}",
    "@media (prefers-reduced-motion:reduce){.fif *{transition:none!important;scroll-behavior:auto!important}}"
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

  function isBlank(v) { return v === undefined || v === null || String(v).trim() === ""; }

  // ---------------------------------------------------------------------
  // mount()
  //
  // The official form is the editing surface. Selecting a field (click,
  // tap, Tab) makes it the active field; its value is typed straight into
  // the form's own boxes (pointer layouts) or through a bottom sheet
  // (touch / narrow layouts), and a compact contextual editor shows the
  // guidance, validation and choices for THAT field only. There is no
  // permanent list of questions beside or below the form.
  // ---------------------------------------------------------------------
  function mount(container, opts) {
    injectStyles();
    var L = opts.layout;
    var mode = opts.mode === "staff" ? "staff" : "customer";
    var lang = mode === "staff" ? "en" : (LANGS.indexOf(opts.lang) !== -1 ? opts.lang : "en");
    var S = Object.assign({}, STRINGS.en, STRINGS[lang]);
    var T = STAFF_STRINGS;
    var CW = L.canvas.widthPt, CH = L.canvas.heightPt;
    var NA = L.notApplicable || null;
    var history = opts.history || {};
    var originalAnswers = Object.assign({}, opts.answers || {});
    // the customer's own submission, preserved by the server before the
    // first staff correction (or the current answers if none yet)
    var submittedAnswers = (opts.answers && opts.answers.__originalSubmission) || Object.assign({}, opts.answers || {});

    var state = {
      answers: Object.assign({}, opts.answers || {}),
      staffAnswers: Object.assign({}, opts.staffAnswers || {}),
      step: 0,
      visited: { 0: true },
      showTr: false,
      activeEntry: null,
      popHidden: false,
      validateSection: {},
      validateAll: false,
      saveTimer: null,
      dirtyCustomer: {},
      dirtyStaff: {},
      dirtyGroups: {},
      basis: "",
      naDirty: false,
      resolvePending: {},
      staffNotice: null,
      bubble: null,
      cropSection: null
    };
    if (!Array.isArray(state.answers.__unsureFields)) state.answers.__unsureFields = [];
    if (NA && !Array.isArray(state.answers.__notApplicableFields)) state.answers.__notApplicableFields = [];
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
    // field(s) (gender -> two checkboxes); a staff field is its own entry.
    function entriesForSection(sec) {
      var out = [], seen = {};
      sec.fieldKeys.forEach(function (k) {
        var f = fieldsByKey[k];
        if (!f) return;
        if (f.source.type === "repeatItem" && f.questionId && questionsById[f.questionId] && questionsById[f.questionId].type === "repeatable-group") {
          out.push(repeatEntry(f, questionsById[f.questionId]));
        } else if (f.owner === "customer" && f.questionId && questionsById[f.questionId]) {
          if (seen[f.questionId]) return;
          seen[f.questionId] = true;
          out.push({ id: "q:" + f.questionId, question: questionsById[f.questionId], fields: fieldsByQuestion[f.questionId] || [f] });
        } else {
          out.push({ id: "f:" + f.key, question: null, fields: [f] });
        }
      });
      return out;
    }
    // A cell of a repeatable group (e.g. travel entry 2, arrival day) is its
    // own entry, written into answers[group][index][subKey] -- the same
    // shape the classic questionnaire stores.
    function repeatEntry(f, group) {
      var src = f.source;
      var sub = (group.subQuestions || []).filter(function (x) { return x.dataKey === src.subKey; })[0] || { labels: { en: src.subKey }, type: "text" };
      var labels = {};
      Object.keys(sub.labels).forEach(function (l) { labels[l] = sub.labels[l] + " (" + (src.index + 1) + ")"; });
      var q = { id: group.id + "." + (src.index + 1) + "." + src.subKey, type: sub.type || "text", dataKey: null, labels: labels, required: !!sub.required, datePart: sub.datePart || null, options: sub.options, unsureKey: group.groupDataKey };
      return { id: "r:" + f.key, question: q, fields: [f], repeat: { dataKey: src.dataKey, index: src.index, subKey: src.subKey }, group: group, sub: sub };
    }
    var sections = L.sections.map(function (s, i) {
      var t = s.labels ? tr(s.labels, "section:" + s.id) : { text: fmt(S.sectionOf, { n: i + 1, total: L.sections.length }), pending: false };
      return { id: s.id, title: t.text, titlePending: t.pending, fieldKeys: s.fieldKeys, entries: entriesForSection(s) };
    });
    var entryById = {};
    sections.forEach(function (s, si) { s.entries.forEach(function (e) { e.sectionIndex = si; entryById[e.id] = e; }); });
    function allEntries() { var out = []; sections.forEach(function (s) { out = out.concat(s.entries); }); return out; }
    var supplementary = (L.supplementaryQuestionIds || []).map(function (id) { return questionsById[id]; }).filter(Boolean);

    // When a supplementary yes/no governs fields printed on the form (e.g.
    // "Do you have an ACR I-Card?"), it is asked FIRST, so the answer is
    // known before the customer reaches those fields.
    var gatesOnForm = supplementary.some(function (q) {
      return L.questions.some(function (x) { return x.showIf && x.showIf.questionId === q.id && fieldsByQuestion[x.id]; });
    });
    var steps = [];
    if (mode === "customer") {
      if (supplementary.length && gatesOnForm) steps.push({ kind: "supplementary", title: S.supplementary });
      sections.forEach(function (s, i) { steps.push({ kind: "section", index: i, title: s.title }); });
      if (supplementary.length && !gatesOnForm) steps.push({ kind: "supplementary", title: S.supplementary });
      steps.push({ kind: "review", title: S.review });
    }
    function stepOfSection(si) { for (var i = 0; i < steps.length; i++) if (steps[i].kind === "section" && steps[i].index === si) return i; return 0; }
    function stepOfKind(kind) { for (var i = 0; i < steps.length; i++) if (steps[i].kind === kind) return i; return -1; }
    function currentStep() { return steps[state.step] || { kind: "staff" }; }

    // ---- answer model helpers ----
    function data() { return mode === "staff" ? Object.assign({}, state.answers, state.staffAnswers) : state.answers; }
    function listHas(name, key) { return (state.answers[name] || []).indexOf(key) !== -1; }
    function listSet(name, key, on) {
      var list = (state.answers[name] || []).filter(function (k) { return k !== key; });
      if (on) list.push(key);
      state.answers[name] = list;
    }
    function isUnsureQ(q) { return !!(q && listHas("__unsureFields", questionKey(q)) && !state.resolvePending[questionKey(q)]); }
    function naEligible(e) { return !!(NA && e && e.question && NA.dataKeys.indexOf(e.question.dataKey) !== -1); }
    function isNA(e) { return naEligible(e) && listHas("__notApplicableFields", e.question.dataKey) && isBlank(state.answers[e.question.dataKey]); }

    function entryLabel(e) {
      if (e.question) return tr(e.question.labels, "question:" + e.question.id);
      return { text: e.fields[0].label, pending: false };
    }
    function entryOfficial(e) { return e.question ? e.question.labels.en : e.fields[0].label; }
    function entryHint(e) {
      var f = e.fields[0];
      var parts = [];
      if (f.hint) parts.push(tr(f.hint, "hint:" + f.key).text);
      if (e.question && e.question.datePart) parts.push(S[e.question.datePart + "Format"]);
      else if (f.kind === "charBox" && !(e.question && e.question.type === "select")) parts.push(fmt(S.boxesHint, { n: f.nBoxes }));
      return parts.join(" ");
    }
    // Translated label without the date-part suffix (one tag per date).
    function rowLabel(e) {
      var t = entryLabel(e).text;
      return e.question && e.question.datePart ? t.replace(/\s*-\s*[^-]+$/, "") : t;
    }

    function canEditEntry(e) {
      var f = e.fields[0];
      if (mode === "customer") {
        if (!opts.editable || !e.question || e.question.type === "repeatable-group") return false;
        if (e.repeat) return true;
        return f.source.type === "direct" || f.source.type === "checkboxOption";
      }
      if (f.owner === "staff") {
        return !!opts.canEditStaff && (f.source.type === "direct" || (f.source.type === "conditionalFallback" && !!data()[f.source.gateDataKey]) || (f.source.type === "wrappedLine" && data()[f.source.dataKey] == null));
      }
      if (!opts.canEditCustomer || !e.question) return false;
      if (e.repeat) return true;
      if (["text", "date", "select"].indexOf(e.question.type) === -1) return false;
      return f.source.type === "direct" || f.source.type === "checkboxOption";
    }
    function writeKey(e) { return e.question ? e.question.dataKey : e.fields[0].key; }
    function repeatItems(e) { var v = state.answers[e.repeat.dataKey]; return Array.isArray(v) ? v : []; }
    function readValue(e) {
      if (e.repeat) { var it = repeatItems(e)[e.repeat.index]; var rv = it ? it[e.repeat.subKey] : undefined; return rv === undefined || rv === null ? "" : rv; }
      if (e.question) { var v = state.answers[e.question.dataKey]; return v === undefined || v === null ? "" : v; }
      var sv = state.staffAnswers[e.fields[0].key];
      return sv === undefined || sv === null ? "" : sv;
    }

    function afterChange(e) {
      e.fields.forEach(renderField);
      // A date is validated as a whole: re-mark every part of the same date.
      if (e.repeat) {
        // a travel-entry row is validated as a whole (its dates, its
        // completeness): re-mark every cell of the same row
        allEntries().forEach(function (x) { if (x !== e && x.repeat && x.repeat.dataKey === e.repeat.dataKey) x.fields.forEach(renderField); });
      }
      var group = e.question && e.question.datePart && !e.repeat ? dateGroupOf(e.question) : null;
      if (group) {
        allEntries().forEach(function (x) {
          if (x !== e && x.question && x.question.datePart && dateGroupOf(x.question).prefix === group.prefix) x.fields.forEach(renderField);
        });
      }
      renderProgress();
      renderEditor();
      renderFootMessage();
      if (mode === "customer") scheduleSave(); else { renderIssues(); renderStaffBar(); }
    }

    function setValue(e, value) {
      var key = writeKey(e);
      if (mode === "staff" && e.question && !e.repeat && isBlank(value) && !isBlank(originalAnswers[key])) {
        state.staffNotice = { entry: e.id, text: T.blankNotAllowed };
        renderEditor();
        return false;
      }
      if (e.repeat) {
        var items = repeatItems(e).map(function (x) { return Object.assign({}, x); });
        while (items.length <= e.repeat.index) items.push({});
        items[e.repeat.index][e.repeat.subKey] = value;
        state.answers[e.repeat.dataKey] = items;
        if (mode === "staff") state.dirtyGroups[e.repeat.dataKey] = true;
      } else if (e.question) {
        state.answers[key] = value;
        if (!isBlank(value) && naEligible(e) && listHas("__notApplicableFields", key)) { listSet("__notApplicableFields", key, false); state.naDirty = true; }
        if (mode === "staff") { if (String(originalAnswers[key] == null ? "" : originalAnswers[key]) === String(value)) delete state.dirtyCustomer[key]; else state.dirtyCustomer[key] = true; }
      } else {
        state.staffAnswers[key] = value;
        state.dirtyStaff[key] = true;
      }
      state.staffNotice = null;
      afterChange(e);
      panToActive();
      return true;
    }

    function setUnsure(e, on) {
      listSet("__unsureFields", questionKey(e.question), on);
      if (on && naEligible(e)) listSet("__notApplicableFields", e.question.dataKey, false);
      afterChange(e);
    }

    function setNA(e, on) {
      var key = e.question.dataKey;
      listSet("__notApplicableFields", key, on);
      if (on) {
        listSet("__unsureFields", key, false);
        if (mode === "customer") state.answers[key] = "";
      }
      if (mode === "staff") state.naDirty = true;
      afterChange(e);
    }

    function resolveAssistance(e) {
      state.resolvePending[questionKey(e.question)] = true;
      afterChange(e);
    }

    // ---- validation ----
    function dateGroupOf(q) {
      if (!q || !q.datePart) return null;
      var prefix = q.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "");
      var parts = {};
      L.questions.forEach(function (x) { if (x.datePart && x.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") === prefix) parts[x.datePart] = x; });
      return { prefix: prefix, parts: parts };
    }
    function repeatDateParts(e) {
      var prefix = e.sub.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "");
      var item = repeatItems(e)[e.repeat.index] || {};
      var parts = {};
      (e.group.subQuestions || []).forEach(function (x) { if (x.datePart && x.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") === prefix) parts[x.datePart] = item[x.dataKey]; });
      return parts;
    }
    function entryError(e) {
      if (!e.question || !e.question.datePart) return null;
      var code;
      if (e.repeat) {
        var rp = repeatDateParts(e);
        code = validateDate(rp.day, rp.month, rp.year, false);
      } else {
        var g = dateGroupOf(e.question);
        var a = state.answers;
        code = validateDate(g.parts.day && a[g.parts.day.dataKey], g.parts.month && a[g.parts.month.dataKey], g.parts.year && a[g.parts.year.dataKey], /birth/i.test(g.prefix));
      }
      if (!code) return null;
      if (code === "dayFormat" && e.question.datePart !== "day") return null;
      if (code === "yearFormat" && e.question.datePart !== "year") return null;
      return code;
    }
    function entryApplicable(e) { return !e.question || isGateSatisfied(e.question.showIf, state.answers); }
    function rowHasValue(item) { return !!item && Object.keys(item).some(function (k) { return !isBlank(item[k]); }); }
    function entryMissing(e) {
      if (e.repeat) {
        // A started row must be complete; a required group needs one row.
        if (!e.question.required || isUnsureQ(e.question)) return false;
        var items = repeatItems(e);
        var item = items[e.repeat.index];
        if (!isBlank(item && item[e.repeat.subKey])) return false;
        if (rowHasValue(item)) return true;
        return !!e.group.required && e.repeat.index === 0 && !items.some(rowHasValue);
      }
      if (!e.question || !entryApplicable(e) || isUnsureQ(e.question) || isNA(e)) return false;
      // the form says "write N/A / do not leave blank": an eligible field
      // needs a value, an explicit "Not applicable", or a help request
      if (naEligible(e)) return isBlank(state.answers[e.question.dataKey]);
      if (!e.question.required) return false;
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
      return isBlank(state.staffAnswers[f.key]);
    }
    function showMissingFor(e) { return (mode === "staff" || state.validateSection[e.sectionIndex] || state.validateAll) && entryMissing(e); }

    // ---- DOM skeleton ----
    var rootEl = el("div", { class: "fif fif--" + mode, lang: lang, "data-fif-root": "" });
    container.innerHTML = "";
    container.appendChild(rootEl);

    var saveEl = el("div", { class: "fif-save", role: "status", "aria-live": "polite", "data-fif-save": "" });
    var bar = el("div", { class: "fif-bar" });
    var barMain = el("div", { class: "fif-bar-main" });
    var tools = el("div", { class: "fif-tools" });
    bar.appendChild(barMain);
    bar.appendChild(tools);
    rootEl.appendChild(bar);
    var stepsEl = el("ol", { class: "fif-steps", "aria-label": S.review });
    var hintEl = el("p", { class: "fif-hint" });
    var issuesEl = el("div", { class: "fif-issues", "data-fif-issues": "0", "aria-live": "polite" });

    if (mode === "customer") {
      rootEl.appendChild(stepsEl);
      rootEl.appendChild(hintEl);
      if (lang !== "en") {
        var trCb = el("input", { type: "checkbox", "data-fif-showtr": "" });
        trCb.checked = state.showTr;
        trCb.addEventListener("change", function () {
          state.showTr = trCb.checked;
          try { window.localStorage.setItem("fif.showTr", trCb.checked ? "1" : "0"); } catch (e) { /* ignore */ }
          renderRowTags();
        });
        tools.appendChild(el("label", { class: "fif-toggle" }, [trCb, el("span", { text: S.showTrOnForm })]));
      }
      tools.appendChild(saveEl);
    } else {
      barMain.appendChild(el("div", { class: "fif-legend" }, [
        el("span", null, [el("i", { class: "lc" }), T.legendCustomer]),
        el("span", null, [el("i", { class: "ls" }), T.legendStaff]),
        el("span", null, [el("i", { class: "lr" }), T.legendReview]),
        el("span", null, [el("i", { class: "lp" }), T.legendProtected]),
        el("span", { text: T.legendNote })
      ]));
      if (L.restricted && L.restricted.biOnlySections && L.restricted.biOnlySections.length) {
        barMain.appendChild(el("div", { class: "fif-legend", "data-fif-government": "" }, [el("strong", { text: T.governmentSections + ":" }), L.restricted.biOnlySections.map(function (s) { return s.label; }).join(" · ")]));
      }
      if (!opts.canEditCustomer && !opts.canEditStaff) barMain.appendChild(el("div", { class: "fif-msg fif-msg--info", text: T.readOnly }));
      tools.appendChild(el("span", { class: "fif-kbd", text: T.keyboardHint }));
      rootEl.appendChild(issuesEl);
    }

    var viewport = el("div", { class: "fif-viewport", "data-fif-viewport": "" });
    var paper = el("div", { class: "fif-paper", "data-fif-paper": "" });
    var img = el("img", { class: "fif-bg", src: opts.backgroundUrl, alt: (mode === "staff" ? "Official form, full page: " : "Official form: ") + L.formTitle, draggable: "false" });
    var layer = el("div", { class: "fif-layer" });
    paper.appendChild(img);
    paper.appendChild(layer);
    viewport.appendChild(paper);
    var trStrip = el("div", { class: "fif-trstrip", "data-fif-trstrip": "", "aria-live": "polite" });
    var docRow = el("div", { class: "fif-docrow" });
    var rail = el("div", { class: "fif-rail", "data-fif-rail": "", "aria-hidden": "true" });
    docRow.appendChild(viewport);
    docRow.appendChild(rail);
    rootEl.appendChild(trStrip);
    rootEl.appendChild(docRow);

    var footEl = el("div", { class: "fif-foot" });
    var summaryEl = el("div", { class: "fif-summary" });
    if (mode === "customer") {
      rootEl.appendChild(summaryEl);
      rootEl.appendChild(footEl);
      if (opts.onUseClassic) rootEl.appendChild(el("button", { type: "button", class: "fif-classic", "data-fif-classic": "", text: S.useClassic, onclick: function () { flushSave().then(function () { opts.onUseClassic(); }); } }));
    }
    var staffBar = null;
    var staffSuppEl = el("div", { class: "fif-staff-supp", "data-fif-staff-supp": "" });
    if (mode === "staff") rootEl.appendChild(staffSuppEl);
    if (mode === "staff") {
      staffBar = el("div", { class: "fif-sticky", "data-fif-staffbar": "" });
      rootEl.appendChild(staffBar);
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

    // ---- compact (touch / narrow) detection: customers only ----
    var mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 760px), (pointer: coarse)") : null;
    var compact = mode === "customer" && !!(mq && mq.matches);

    // ---- per-field overlays ----
    var fieldEls = {};
    function entryForField(f) {
      if (entryById["r:" + f.key]) return entryById["r:" + f.key];
      if (f.owner === "customer" && f.questionId && entryById["q:" + f.questionId]) return entryById["q:" + f.questionId];
      return entryById["f:" + f.key] || null;
    }

    function buildFieldEl(f) {
      var e = entryForField(f);
      var box = el("div", {
        class: "fif-field", "data-field-key": f.key, "data-owner": f.owner, "data-kind": f.kind,
        style: "left:" + pct(f.rect.xPt, CW) + ";top:" + pct(f.rect.yPt, CH) + ";width:" + pct(f.rect.wPt, CW) + ";height:" + pct(f.rect.hPt, CH)
      });
      var editable = e ? canEditEntry(e) : false;
      box.setAttribute("data-editable", editable ? "true" : "false");
      var ink = el("div", { class: "fif-ink", "aria-hidden": "true" });
      box.appendChild(ink);
      var label = e ? (mode === "staff" ? entryOfficial(e) : entryLabel(e).text) : f.label;
      if (e && !editable && mode === "staff") {
        // Still selectable, so staff can read the history / issue for it.
        box.addEventListener("click", function () { setActive(e); });
      }
      if (editable && e) {
        if (compact) {
          box.appendChild(el("button", { type: "button", class: "fif-hit", "data-fif-hit": f.key, "aria-label": fmt(S.editField, { label: label }), onclick: function () { openSheet(e); } }));
        } else if (f.kind === "checkbox") {
          box.appendChild(el("button", {
            type: "button", class: "fif-cb", role: "radio", "data-fif-input": f.key, "aria-label": label + ": " + optionLabel(e.question, f.source.value),
            onclick: function () { setActive(e); setValue(e, f.source.value); },
            onfocus: function () { setActive(e); },
            onkeydown: function (ev) { navKey(ev, e); }
          }));
        } else if (e.question && (e.question.datePart === "month" || e.question.type === "select")) {
          var isMonth = e.question.datePart === "month";
          var sel = el("select", { class: "fif-input", "data-fif-input": f.key, "aria-label": label + (isMonth ? " — " + S.monthFormat : ""), onfocus: function () { setActive(e); }, onchange: function () { if (!setValue(e, sel.value)) sel.value = String(readValue(e)); } });
          sel.addEventListener("keydown", function (ev) { navKey(ev, e); });
          sel.appendChild(el("option", { value: "", text: "—" }));
          if (isMonth) MONTH_CODES.forEach(function (c) { sel.appendChild(el("option", { value: c, text: monthLabel(c) })); });
          else (e.question.options || []).forEach(function (o) { sel.appendChild(el("option", { value: o, text: optionLabel(e.question, o) })); });
          box.appendChild(sel);
        } else {
          var isFree = f.kind === "freeText";
          var numeric = e.question && (e.question.datePart === "day" || e.question.datePart === "year");
          var inp = el("input", {
            type: "text", class: "fif-input" + (isFree ? " fif-input--free" : ""), "data-fif-input": f.key,
            "aria-label": label, autocomplete: "off", spellcheck: "false", autocapitalize: isFree ? "sentences" : "characters", translate: "no",
            inputmode: numeric ? "numeric" : null,
            maxlength: e.question && e.question.datePart === "day" ? "2" : e.question && e.question.datePart === "year" ? "4" : null,
            style: isFree ? "font-size:calc(var(--s) * 11px)" : null
          });
          inp.addEventListener("focus", function () { setActive(e); updateCaret(f, inp); });
          inp.addEventListener("blur", function () { clearCaret(f); padDay(e, inp); if (mode === "staff") renderField(f); });
          inp.addEventListener("input", function () {
            var v = inp.value;
            if (numeric) { var digits = v.replace(/\D/g, ""); if (digits !== v) inp.value = v = digits; }
            setValue(e, v);
            updateCaret(f, inp);
          });
          ["keyup", "click", "select"].forEach(function (ev) { inp.addEventListener(ev, function () { updateCaret(f, inp); }); });
          inp.addEventListener("keydown", function (ev) { navKey(ev, e); });
          box.appendChild(inp);
        }
      }
      fieldEls[f.key] = { box: box, ink: ink, entry: e };
      layer.appendChild(box);
      renderField(f);
    }

    function navKey(ev, e) {
      if (ev.key === "Enter" && ev.target.tagName !== "BUTTON") { ev.preventDefault(); focusNext(e, ev.shiftKey ? -1 : 1); }
      else if (ev.key === "Escape") { if (state.bubble) return; ev.preventDefault(); ev.stopPropagation(); state.popHidden = true; renderEditor(); }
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
      try { return code + " — " + new Intl.DateTimeFormat(lang, { month: "long" }).format(new Date(2000, MONTH_CODES.indexOf(code), 1)); } catch (e) { return code; }
    }

    function renderField(f) {
      var rec = fieldEls[f.key];
      if (!rec) return;
      var e = rec.entry;
      var applicable = !e || entryApplicable(e);
      // a field whose controlling answer is "no" shows nothing (a stored
      // answer is kept as history but never displayed or printed)
      var v = applicable ? valueForField(f, data()) : null;
      var na = e && isNA(e);
      var ink = rec.ink;
      ink.innerHTML = "";
      if (f.kind === "charBox") {
        var text = v && v.text !== undefined ? String(v.text).toUpperCase() : "";
        var auto = f.source.type === "conditionalFallback" && !data()[f.source.gateDataKey];
        if (na && isBlank(text)) { text = NA.value; auto = true; }
        var over = overflowCount(f, text);
        var size = charFontPt(f);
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
        if (!rec.box.querySelector("input.fif-input--free")) ink.appendChild(el("div", { class: "fif-free", style: "top:0;height:" + pct(baseline + 2, f.rect.hPt) + ";padding-left:calc(var(--s) * 3px);font-size:calc(var(--s) * 11px);display:flex;align-items:flex-end", text: t }));
      }
      // control value sync (never while the user is typing in it)
      var ctrl = rec.box.querySelector("[data-fif-input]");
      if (ctrl) ctrl.disabled = !applicable;
      var hitBtn = rec.box.querySelector(".fif-hit");
      if (hitBtn) hitBtn.disabled = !applicable;
      if (ctrl && ctrl.tagName !== "BUTTON" && document.activeElement !== ctrl && e) {
        var cur = String(readValue(e));
        if (ctrl.tagName === "SELECT" && e.question && e.question.datePart === "month") cur = normalizeMonth(cur);
        if (ctrl.classList.contains("fif-input--free")) { var vv = valueForField(f, data()); cur = vv && vv.text !== undefined ? String(vv.text) : vv && vv.wrapped !== undefined && vv.line === 1 ? vv.wrapped : ""; }
        if (ctrl.value !== cur) ctrl.value = cur;
      }
      var box = rec.box;
      box.setAttribute("data-active", state.activeEntry && e && state.activeEntry === e.id ? "true" : "false");
      box.setAttribute("data-missing", e && showMissingFor(e) ? "true" : "false");
      box.setAttribute("data-error", e && entryError(e) ? "true" : "false");
      box.setAttribute("data-disabled", e && !entryApplicable(e) ? "true" : "false");
      box.setAttribute("data-na", na ? "true" : "false");
      var oldMark = box.querySelector(".fif-badge");
      if (oldMark) oldMark.remove();
      if (e && e.question && f === e.fields[0]) {
        if (isUnsureQ(e.question)) box.appendChild(el("span", { class: "fif-badge", "data-kind": "assist", text: mode === "staff" ? T.assistanceBadge : S.notSureBadge }));
        else if (na && mode === "staff") box.appendChild(el("span", { class: "fif-badge", "data-kind": "na", text: T.issueNa }));
      }
      if (mode === "staff") {
        var dirty = e && (e.repeat ? state.dirtyGroups[e.repeat.dataKey] : e.question ? state.dirtyCustomer[e.question.dataKey] : state.dirtyStaff[f.key]);
        box.setAttribute("data-dirty", dirty ? "true" : "false");
        box.setAttribute("data-review", e && issuesFor(e).some(function (x) { return x.severity !== "info"; }) ? "true" : "false");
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

    // ---- rows (for guidance indicators and translated row labels) ----
    var rows = [];
    (function buildRowModel() {
      var list = L.fields.filter(function (f) { return entryForField(f); }).slice().sort(function (a, b) { return a.rect.yPt - b.rect.yPt; });
      list.forEach(function (f) {
        var row = rows.filter(function (r) { return Math.abs(r.y - f.rect.yPt) < 4; })[0];
        if (!row) { row = { y: f.rect.yPt, h: f.rect.hPt, left: Infinity, right: 0, entries: [] }; rows.push(row); }
        row.right = Math.max(row.right, f.rect.xPt + f.rect.wPt);
        row.left = Math.min(row.left, f.rect.xPt);
        var e = entryForField(f);
        if (row.entries.indexOf(e) === -1) row.entries.push(e);
      });
      rows.forEach(function (r, i) { r.index = i; });
    })();
    var maxRowRight = rows.reduce(function (m, r) { return Math.max(m, r.right); }, 0);

    // Guidance indicators, one per row (pointer customer layouts only):
    // hover / focus / click opens the guidance bubble, Escape closes it.
    var trButtons = [];
    function buildIndicators() {
      trButtons.forEach(function (b) { b.remove(); });
      trButtons = [];
      if (mode !== "customer" || compact) return;
      rows.forEach(function (row) {
        var names = row.entries.map(function (e) { return entryLabel(e).text; }).join(", ");
        var btn = el("button", {
          type: "button", class: "fif-tr", "data-fif-tr": String(row.index), "aria-expanded": "false", "aria-label": fmt(S.showGuidance, { label: names }),
          style: "left:" + pct(Math.min(CW - 14, maxRowRight + 9), CW) + ";top:" + pct(row.y + row.h / 2, CH), text: lang === "en" ? "?" : "文"
        });
        btn.addEventListener("click", function (ev) { ev.stopPropagation(); toggleBubble(row, btn, true); });
        btn.addEventListener("mouseenter", function () { if (!state.bubble || !state.bubble.pinned) showBubble(row, btn, false); });
        btn.addEventListener("mouseleave", function () { if (state.bubble && !state.bubble.pinned && state.bubble.row === row) hideBubble(); });
        btn.addEventListener("focus", function () { if (!state.bubble || state.bubble.row !== row) showBubble(row, btn, false); });
        btn.addEventListener("blur", function () { setTimeout(function () { if (state.bubble && !state.bubble.pinned && state.bubble.row === row && document.activeElement !== btn) hideBubble(); }, 0); });
        trButtons.push(btn);
        layer.appendChild(btn);
      });
    }

    function guidanceNodes(e) {
      var lab = entryLabel(e);
      var hint = entryHint(e);
      var title = el("div", { class: "fif-g-label" }, [lab.text]);
      if (e.question && !e.question.required) title.appendChild(el("span", { class: "fif-opt", text: "(" + S.optional + ")" }));
      var nodes = [title];
      if (lab.pending) nodes.push(el("div", { class: "fif-g-pending", text: S.translationPending }));
      // The official English label is shown once, secondarily, and only
      // when it differs from the primary (translated) label.
      if (lang !== "en" && lab.text !== entryOfficial(e)) nodes.push(el("div", { class: "fif-g-official" }, [S.onTheForm + ": ", el("span", { lang: "en", translate: "no", text: entryOfficial(e) })]));
      if (hint) nodes.push(el("div", { class: "fif-g-hint", text: hint }));
      return nodes;
    }

    function showBubble(row, btn, pinned) {
      hideBubble();
      var b = el("div", { class: "fif-bubble", role: "note", id: "fif-bubble", "data-fif-bubble": String(row.index) });
      row.entries.forEach(function (e, i) {
        b.appendChild(el("div", { style: i ? "margin-top:8px;border-top:1px solid #e3d6b8;padding-top:8px" : null }, guidanceNodes(e)));
      });
      b.appendChild(el("button", { type: "button", class: "fif-x", "aria-label": S.close, text: "×", onclick: function () { hideBubble(); btn.focus(); } }));
      b.style.top = pct(row.y + row.h + 4, CH);
      b.style.right = "8px";
      layer.appendChild(b);
      btn.setAttribute("aria-expanded", "true");
      btn.setAttribute("aria-describedby", "fif-bubble");
      state.bubble = { row: row, btn: btn, el: b, pinned: pinned };
    }
    function hideBubble() {
      if (!state.bubble) return;
      state.bubble.el.remove();
      state.bubble.btn.setAttribute("aria-expanded", "false");
      state.bubble.btn.removeAttribute("aria-describedby");
      state.bubble = null;
    }
    function toggleBubble(row, btn, pinned) {
      if (state.bubble && state.bubble.row === row && state.bubble.pinned) { hideBubble(); return; }
      showBubble(row, btn, pinned);
    }

    // Translated labels never sit ON the official form (where they could
    // cover its own labels, boxes or controls): on pointer layouts they go
    // in a rail beside the document, each aligned with its row; on touch /
    // narrow layouts in a compact strip just above the section. Labels
    // only -- names and ID numbers are never translated -- and never
    // printed. The strip also shows the active field's label while the
    // editor sheet is open.
    var rowTagEls = [];
    function renderRowTags() {
      rail.innerHTML = "";
      trStrip.innerHTML = "";
      rowTagEls = [];
      rootEl.removeAttribute("data-rail");
      if (mode !== "customer" || lang === "en") return;
      var st = currentStep();
      var on = state.showTr && !(compact && st.kind !== "section");
      var items = [];
      rows.forEach(function (row) {
        var entries = row.entries.filter(function (e) { return st.kind !== "section" || e.sectionIndex === st.index; });
        if (!entries.length) return;
        var seen = {}, names = [];
        entries.forEach(function (e) { var t = rowLabel(e); if (!seen[t]) { seen[t] = true; names.push(t); } });
        items.push({ row: row, text: names.join(" · "), active: !!(sheetOpen && entries.indexOf(sheetOpen) !== -1) });
      });
      if (!compact) {
        if (!on) return;
        rootEl.setAttribute("data-rail", "true");
        var s = paper.clientWidth / CW, lastBottom = -Infinity;
        items.forEach(function (it) {
          var t = el("div", { class: "fif-rail-item", "data-fif-rowtag": String(it.row.index), lang: lang, text: it.text });
          rail.appendChild(t);
          var h = t.offsetHeight || 16;
          var top = Math.max((it.row.y + it.row.h / 2) * s - h / 2, lastBottom + 2);
          t.style.top = top + "px";
          lastBottom = top + h;
          rowTagEls.push(t);
        });
        return;
      }
      var shown = on ? items : items.filter(function (it) { return it.active; });
      if (!shown.length) return;
      shown.forEach(function (it) {
        var c = el("span", { class: "fif-strip-item", "data-fif-rowtag": String(it.row.index), lang: lang, text: it.text });
        if (it.active) { c.setAttribute("data-active", "true"); c.setAttribute("data-fif-tag", ""); }
        trStrip.appendChild(c);
        rowTagEls.push(c);
      });
    }

    // ---- active field ----
    function setActive(e) {
      var prev = state.activeEntry;
      state.activeEntry = e ? e.id : null;
      state.popHidden = false;
      if (prev !== state.activeEntry) state.staffNotice = null;
      if (prev && entryById[prev]) entryById[prev].fields.forEach(renderField);
      if (e) {
        e.fields.forEach(renderField);
        var st = currentStep();
        if (mode === "customer" && st.kind === "section" && st.index !== e.sectionIndex) goToStep(stepOfSection(e.sectionIndex), true);
      }
      renderEditor();
    }

    function sectionBox(si) {
      var top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
      sections[si].fieldKeys.forEach(function (k) {
        var f = fieldsByKey[k];
        if (!f) return;
        top = Math.min(top, f.rect.yPt); bottom = Math.max(bottom, f.rect.yPt + f.rect.hPt);
        left = Math.min(left, f.rect.xPt); right = Math.max(right, f.rect.xPt + f.rect.wPt);
      });
      // room above the first row for the form's own section heading and
      // field label, which sit just above the boxes
      return { top: Math.max(0, top - 22), bottom: Math.min(CH, bottom + 6), left: Math.max(0, left - 6), right: Math.min(CW, right + 6) };
    }
    // The mobile crop of a section: its rows, always from the page's left
    // margin (forms print their labels -- or, on letter-style forms, the
    // sentence around each blank -- left of the boxes), and never narrower
    // than the ~300pt reading width (a narrow column of checkboxes must not
    // be blown up to fill the screen).
    var CROP_MIN_W = 300, CROP_MARGIN = 30;
    function cropBox(si) {
      var b = sectionBox(si);
      var left = Math.min(b.left, CROP_MARGIN), right = b.right;
      if (right - left < CROP_MIN_W) right = Math.min(CW, left + CROP_MIN_W);
      return { top: b.top, bottom: b.bottom, left: left, right: right };
    }
    function renderSpotlight() {
      var st = currentStep();
      if (mode !== "customer" || st.kind !== "section" || isCrop()) { dimTop.style.height = "0"; dimBottom.style.height = "0"; return; }
      var b = sectionBox(st.index);
      dimTop.style.top = "0"; dimTop.style.height = pct(b.top, CH);
      dimBottom.style.top = pct(b.bottom, CH); dimBottom.style.height = pct(CH - b.bottom, CH);
    }

    // ---- document scale / section crop ----
    // Pointer layouts and the review step show the whole (customer-
    // accessible) document at the workspace width. Touch / narrow layouts
    // show ONLY the active section, cut from the same document by the
    // coordinate metadata, at a readable zoom: about 300pt of the form
    // across the screen (rows longer than that pan sideways inside the
    // form view, following the active field -- the page itself never
    // scrolls sideways).
    function isCrop() { return mode === "customer" && compact && currentStep().kind === "section"; }
    function layoutPaper() {
      var avail = viewport.clientWidth;
      if (!avail) return;
      if (!isCrop()) {
        viewport.removeAttribute("data-crop");
        viewport.style.height = "";
        paper.style.width = "";
        paper.style.marginTop = "";
        state.cropSection = null;
        var w = paper.clientWidth;
        if (w > 0) paper.style.setProperty("--s", String(w / CW));
        return;
      }
      var si = currentStep().index;
      var b = cropBox(si);
      var z = Math.max(avail / (b.right - b.left), Math.min(1.6, avail / 300));
      viewport.setAttribute("data-crop", "true");
      viewport.setAttribute("data-section", sections[si].id);
      paper.style.width = (CW * z) + "px";
      paper.style.marginTop = (-b.top * z) + "px";
      viewport.style.height = Math.ceil((b.bottom - b.top) * z) + "px";
      paper.style.setProperty("--s", String(z));
      state.zoom = z;
      if (state.cropSection !== si) { state.cropSection = si; viewport.scrollLeft = b.left * z; }
    }
    // Keep the active field (and, while typing, its next box) in view
    // inside a cropped section.
    function panToActive() {
      if (!isCrop() || !state.activeEntry) return;
      var e = entryById[state.activeEntry];
      if (!e) return;
      var f = e.fields[0], z = state.zoom || 1;
      var b = cropBox(currentStep().index);
      var vw = viewport.clientWidth / z;
      var target;
      if (f.kind === "charBox") {
        // the box after the last character typed
        var len = String(readValue(e)).length;
        var i = Math.min(len, f.nBoxes - 1);
        var caretRight = f.colsPt[i + 1];
        target = caretRight <= b.left + vw - 12 / z ? b.left : caretRight - vw + 36 / z;
      } else {
        var right = f.rect.xPt + f.rect.wPt;
        target = right <= b.left + vw - 8 / z ? b.left : Math.max(b.left, f.rect.xPt - 24 / z);
      }
      target = Math.max(0, target) * z;
      if (Math.abs(viewport.scrollLeft - target) < 3) return;
      try { viewport.scrollTo({ left: target, behavior: "smooth" }); } catch (err) { viewport.scrollLeft = target; }
    }
    // overflow-y is hidden, but focusing / scrolling an element into view
    // can still scroll the crop vertically; it must always show exactly the
    // section band (its heading and labels included).
    viewport.addEventListener("scroll", function () { if (viewport.scrollTop !== 0) viewport.scrollTop = 0; });
    var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(function () { layoutPaper(); renderEditor(); renderRowTags(); }) : null;
    if (ro) ro.observe(viewport); else window.addEventListener("resize", layoutPaper);

    // ---- progress / steps ----
    function sectionComplete(si) { return sections[si].entries.every(function (e) { return !entryMissing(e) && !entryError(e); }); }
    function renderProgress() {
      if (mode !== "customer") return;
      barMain.innerHTML = "";
      var st = currentStep();
      var label = st.kind === "section" ? fmt(S.sectionOf, { n: st.index + 1, total: sections.length }) + " · " + st.title : st.title;
      var required = allEntries().filter(function (e) { return e.question && e.question.required; });
      var done = required.filter(function (e) { return !entryMissing(e); }).length;
      var ratio = required.length ? done / required.length : 1;
      barMain.appendChild(el("div", { class: "fif-progress-label", "data-fif-progress": "", text: label }));
      barMain.appendChild(el("div", { class: "fif-track", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(ratio * 100)), "aria-label": label }, [el("span", { style: "width:" + Math.round(ratio * 100) + "%" })]));
      stepsEl.innerHTML = "";
      steps.forEach(function (s, i) {
        var complete = s.kind === "section" ? sectionComplete(s.index) : false;
        stepsEl.appendChild(el("li", null, [el("button", {
          type: "button", class: "fif-step", "data-fif-step": String(i), "aria-current": i === state.step ? "step" : null,
          "data-complete": complete && state.visited[i] ? "true" : "false", disabled: !state.visited[i] && i !== state.step ? true : null,
          text: s.title, onclick: function () { goToStep(i); }
        })]));
      });
    }

    function goToStep(i, fromFocus) {
      if (i < 0 || i >= steps.length) return;
      var changed = state.step !== i;
      state.step = i;
      state.visited[i] = true;
      if (changed && sheetOpen) closeSheet(true);
      hintEl.textContent = currentStep().kind === "review" ? S.reviewIntro : (compact ? S.hintTouch : S.hintPointer);
      rootEl.setAttribute("data-step", currentStep().kind);
      rootEl.setAttribute("data-compact", compact ? "true" : "false");
      layoutPaper();
      renderProgress();
      renderSpotlight();
      renderRowTags();
      renderFoot();
      renderEditor();
      if (!fromFocus && changed) rootEl.scrollIntoView({ block: "start", behavior: "smooth" });
      scheduleSave(true);
    }

    // ---- footer: section navigation, review summary, submit ----
    var footMsgEl = el("div", { class: "fif-foot-msg", "data-fif-section-alert": "" });
    function renderFoot() {
      if (mode !== "customer") return;
      footEl.innerHTML = "";
      summaryEl.innerHTML = "";
      var st = currentStep();
      var backBtn = el("button", { type: "button", class: "fif-btn fif-btn--ghost", "data-fif-back": "", text: S.back, disabled: state.step === 0 && !opts.onBack ? true : null, onclick: function () { if (state.step === 0) { if (opts.onBack) flushSave().then(opts.onBack); } else goToStep(state.step - 1); } });
      footEl.appendChild(backBtn);
      footEl.appendChild(footMsgEl);
      if (st.kind === "section") {
        footEl.appendChild(el("button", { type: "button", class: "fif-btn", "data-fif-next": "", text: S.next, onclick: function () { nextFromSection(st.index); } }));
      } else if (st.kind === "supplementary") {
        renderSupplementary();
        footEl.appendChild(el("button", { type: "button", class: "fif-btn", "data-fif-next": "", text: S.next, onclick: function () {
          if (missingSupplementary().length) {
            footMsgEl.innerHTML = "";
            footMsgEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", text: S.sectionIncomplete }));
            return;
          }
          goToStep(state.step + 1);
        } }));
      } else {
        renderReview();
      }
      renderFootMessage();
    }
    function renderFootMessage() {
      if (mode !== "customer") return;
      footMsgEl.innerHTML = "";
      var st = currentStep();
      if (st.kind === "section" && state.validateSection[st.index] && !sectionComplete(st.index)) footMsgEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", text: S.sectionIncomplete }));
    }

    function nextFromSection(si) {
      state.validateSection[si] = true;
      sections[si].entries.forEach(function (e) { e.fields.forEach(renderField); });
      if (!sectionComplete(si)) {
        renderFootMessage();
        var first = sections[si].entries.filter(function (e) { return entryMissing(e) || entryError(e); })[0];
        if (first) focusEntry(first);
        return;
      }
      goToStep(state.step + 1);
    }

    function renderSupplementary() {
      var box = el("div", { class: "fif-supp" }, [el("strong", { text: S.supplementary })]);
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
          ctrl.addEventListener("change", function () { state.answers[q.dataKey] = ctrl.value === "" ? undefined : ctrl.value === "true"; scheduleSave(); refreshAllFields(); renderFoot(); var again = document.getElementById(id); if (again) again.focus(); });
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
      summaryEl.appendChild(box);
    }

    function missingSupplementary() {
      return supplementary.filter(function (q) { return q.required && isGateSatisfied(q.showIf, state.answers) && !isUnsureQ(q) && !hasValue(q, state.answers); });
    }

    function linkList(items, attr) {
      var ul = el("ul", { class: "fif-linklist" });
      items.forEach(function (e) { var li = el("li"); var b = el("button", { type: "button", class: "fif-link", text: entryLabel(e).text, onclick: function () { focusEntry(e); } }); if (attr) b.setAttribute(attr, e.id); li.appendChild(b); ul.appendChild(li); });
      return ul;
    }
    function renderReview() {
      var entries = allEntries();
      var missing = entries.filter(entryMissing);
      var errors = entries.filter(function (e) { return entryError(e); });
      var overs = entries.filter(function (e) { return entryOverflow(e) > 0; });
      var unsure = entries.filter(function (e) { return e.question && isUnsureQ(e.question); });
      var nas = entries.filter(isNA);
      var suppMissing = missingSupplementary();
      if (missing.length || suppMissing.length) {
        summaryEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", "data-fif-review-missing": String(missing.length + suppMissing.length) }, [fmt(S.missingCount, { n: missing.length + suppMissing.length })]));
        summaryEl.appendChild(linkList(missing));
      }
      if (errors.length) { summaryEl.appendChild(el("div", { class: "fif-alert fif-alert--err" }, [S.invalidDate])); summaryEl.appendChild(linkList(errors)); }
      if (overs.length) { summaryEl.appendChild(el("div", { class: "fif-msg fif-msg--warn", "data-fif-review-overflow": String(overs.length), text: fmt(S.overflowCount, { n: overs.length }) })); summaryEl.appendChild(linkList(overs)); }
      if (unsure.length) { summaryEl.appendChild(el("div", { class: "fif-msg", text: fmt(S.unsureCount, { n: unsure.length }) })); summaryEl.appendChild(linkList(unsure)); }
      if (nas.length) { summaryEl.appendChild(el("div", { class: "fif-msg fif-msg--info", "data-fif-review-na": String(nas.length), text: fmt(S.naCount, { n: nas.length }) })); summaryEl.appendChild(linkList(nas)); }
      var ok = !missing.length && !errors.length && !suppMissing.length;
      if (ok) summaryEl.appendChild(el("div", { class: "fif-alert fif-alert--ok", text: S.readyToSubmit }));
      var submitBtn = el("button", { type: "button", class: "fif-btn", "data-fif-submit": "", text: S.submit });
      submitBtn.addEventListener("click", function () {
        if (!ok) {
          state.validateAll = true;
          refreshAllFields();
          footMsgEl.innerHTML = "";
          footMsgEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", "data-fif-submit-result": "", text: S.missingBeforeSubmit }));
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = S.submitting;
        flushSave().then(function () { return opts.onSubmit(cleanAnswers()); }).then(function () { /* the host re-renders */ }, function (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = S.submit;
          footMsgEl.innerHTML = "";
          footMsgEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", "data-fif-submit-result": "", text: (err && err.message) || String(err) }));
        });
      });
      footEl.appendChild(submitBtn);
    }

    function refreshAllFields() { L.fields.forEach(renderField); renderProgress(); renderEditor(); if (mode === "staff") { renderIssues(); renderStaffSupplementary(); renderStaffBar(); } else if (currentStep().kind === "review") renderFoot(); }

    // ---- staff: issues summary + save bar ----
    function issuesFor(e) {
      var out = [];
      var key = e.question ? questionKey(e.question) : e.fields[0].key;
      if (e.question && listHas("__unsureFields", key)) out.push({ severity: state.resolvePending[key] ? "info" : "assist", text: state.resolvePending[key] ? T.resolvePending : T.assistance });
      if (e.question && entryMissing(e) && !naEligible(e)) out.push({ severity: "warn", text: T.issueMissing });
      if (staffMissing(e)) out.push({ severity: "warn", text: T.issueStaffMissing });
      var err = entryError(e);
      if (err) out.push({ severity: "warn", text: T.issueError });
      var over = entryOverflow(e);
      if (over) out.push({ severity: "warn", text: fmt(T.issueOverflow, { n: over }) });
      if (naEligible(e)) {
        if (isNA(e)) out.push({ severity: "info", text: T.issueNa });
        else if (isBlank(state.answers[e.question.dataKey]) && !listHas("__unsureFields", key)) out.push({ severity: "warn", text: T.issueNaUnanswered });
      }
      return out;
    }
    // Staff: answers the customer gave that are not printed on the form
    // (supplementary yes/no applicability questions and the answers they
    // govern) -- correctable here, through the same audited route.
    function suppIssues(q) {
      var out = [];
      if (!isGateSatisfied(q.showIf, state.answers)) return out;
      var key = questionKey(q);
      if (listHas("__unsureFields", key)) out.push({ severity: state.resolvePending[key] ? "info" : "assist", text: state.resolvePending[key] ? T.resolvePending : T.assistance });
      else if (q.required !== false && !hasValue(q, state.answers)) out.push({ severity: "warn", text: T.issueMissing });
      return out;
    }
    function renderStaffSupplementary() {
      if (mode !== "staff") return;
      staffSuppEl.innerHTML = "";
      if (!supplementary.length) return;
      staffSuppEl.appendChild(el("strong", { text: T.suppTitle }));
      supplementary.forEach(function (q) {
        var key = q.dataKey;
        if (!key) return;
        var row = el("div", { class: "fif-supp-row", "data-fif-supp-q": q.id, "data-error": suppIssues(q).some(function (x) { return x.severity !== "info"; }) ? "true" : "false" });
        var id = "fif-ssupp-" + q.id;
        row.appendChild(el("label", { for: id, text: q.labels.en + (q.required === false ? " (" + S.optional.toLowerCase() + ")" : "") }));
        if (!isGateSatisfied(q.showIf, state.answers)) {
          row.appendChild(el("div", { class: "fif-msg fif-msg--info", text: T.suppNotApplicable }));
          staffSuppEl.appendChild(row);
          return;
        }
        var cur = state.answers[key];
        var ctrl;
        if (q.type === "yesno") {
          ctrl = el("select", { id: id, class: "fif-supp-ctrl", "data-fif-supp-input": key });
          [["", "—"], ["true", T.yes], ["false", T.no]].forEach(function (o) { ctrl.appendChild(el("option", { value: o[0], text: o[1] })); });
          ctrl.value = cur === true ? "true" : cur === false ? "false" : "";
        } else if (q.type === "select") {
          ctrl = el("select", { id: id, class: "fif-supp-ctrl", "data-fif-supp-input": key });
          ctrl.appendChild(el("option", { value: "", text: "—" }));
          (q.options || []).forEach(function (o) { ctrl.appendChild(el("option", { value: o, text: o })); });
          ctrl.value = cur || "";
        } else {
          ctrl = el("input", { id: id, type: "text", class: "fif-supp-ctrl", "data-fif-supp-input": key, autocomplete: "off" });
          ctrl.value = cur == null ? "" : String(cur);
        }
        if (!opts.canEditCustomer) ctrl.disabled = true;
        ctrl.addEventListener("change", function () {
          var v = ctrl.value;
          if (v === "" && !isBlank(cur)) { ctrl.value = cur === true ? "true" : cur === false ? "false" : String(cur); alertStaffNotice(T.blankNotAllowed); return; }
          state.answers[key] = q.type === "yesno" ? v === "true" : v;
          state.dirtyCustomer[key] = true;
          renderStaffSupplementary();
          refreshAllFields();
        });
        row.appendChild(ctrl);
        suppIssues(q).forEach(function (x) { row.appendChild(el("div", { class: "fif-msg " + (x.severity === "info" ? "fif-msg--info" : "fif-msg--err"), text: x.text })); });
        if (listHas("__unsureFields", key) && !state.resolvePending[key] && opts.canEditCustomer) {
          row.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-resolve": key, text: T.resolve, onclick: function () { state.resolvePending[key] = true; renderStaffSupplementary(); refreshAllFields(); } }));
        }
        staffSuppEl.appendChild(row);
      });
    }
    function alertStaffNotice(msg) { staffAlertEl = el("div", { class: "fif-alert fif-alert--err", role: "alert", text: msg }); renderStaffBar(); }
    function renderIssues() {
      if (mode !== "staff") return;
      issuesEl.innerHTML = "";
      var items = [];
      allEntries().forEach(function (e) { issuesFor(e).forEach(function (x) { items.push({ e: e, x: x }); }); });
      supplementary.forEach(function (q) {
        suppIssues(q).forEach(function (x) { items.push({ e: { id: "s:" + q.id, supp: q }, x: x }); });
      });
      var attention = items.filter(function (it) { return it.x.severity !== "info"; }).length;
      issuesEl.setAttribute("data-fif-issues", String(attention));
      issuesEl.appendChild(el("strong", { text: attention ? T.issues + " (" + attention + "):" : T.noIssues }));
      items.sort(function (a, b) { var r = { assist: 0, warn: 1, info: 2 }; return r[a.x.severity] - r[b.x.severity]; });
      items.forEach(function (it) {
        var name = it.e.supp ? it.e.supp.labels.en : entryOfficial(it.e);
        issuesEl.appendChild(el("button", { type: "button", class: "fif-issue", "data-severity": it.x.severity, "data-fif-issue": it.e.id, text: name + " — " + it.x.text, onclick: function () {
          if (!it.e.supp) { focusEntry(it.e); return; }
          var input = staffSuppEl.querySelector('[data-fif-supp-input="' + it.e.supp.dataKey + '"]');
          staffSuppEl.scrollIntoView({ block: "center", behavior: "smooth" });
          if (input) input.focus({ preventScroll: true });
        } }));
      });
    }
    function dirtyCount() { return Object.keys(state.dirtyCustomer).length + Object.keys(state.dirtyStaff).length + Object.keys(state.dirtyGroups).length + (state.naDirty ? 1 : 0) + Object.keys(state.resolvePending).length; }
    var staffAlertEl = null;
    function renderStaffBar() {
      if (!staffBar) return;
      var n = dirtyCount();
      staffBar.innerHTML = "";
      if (staffAlertEl) staffBar.appendChild(staffAlertEl);
      staffBar.appendChild(el("div", { class: "fif-msg", "data-fif-dirty": String(n), text: n ? fmt(T.unsaved, { n: n }) : T.noChanges }));
      var btn = el("button", { type: "button", class: "fif-btn", "data-fif-staff-save": "", text: T.saveChanges, disabled: n ? null : true });
      btn.addEventListener("click", function () {
        btn.disabled = true;
        btn.textContent = T.saving;
        var customer = {}, staff = {};
        Object.keys(state.dirtyCustomer).forEach(function (k) { customer[k] = state.answers[k]; });
        Object.keys(state.dirtyGroups).forEach(function (k) {
          var rows = (state.answers[k] || []).slice();
          while (rows.length && !rowHasValue(rows[rows.length - 1])) rows.pop();
          customer["__group." + k] = JSON.stringify(rows);
        });
        if (state.basis) customer.__correctionBasis = state.basis;
        Object.keys(state.dirtyStaff).forEach(function (k) { staff[k] = state.staffAnswers[k]; });
        var resolve = Object.keys(state.resolvePending);
        var naList = state.naDirty ? (state.answers.__notApplicableFields || []).slice() : null;
        Promise.resolve(opts.onStaffSave({ customer: customer, staff: staff, resolveAssistance: resolve, notApplicable: naList })).then(function () {
          // Mirror what the server just did: supplied values and explicit
          // resolutions close the customer's assistance requests.
          var closed = resolve.concat(Object.keys(state.dirtyCustomer)).concat(Object.keys(state.dirtyGroups));
          state.answers.__unsureFields = (state.answers.__unsureFields || []).filter(function (k) { return closed.indexOf(k) === -1; });
          Object.keys(state.dirtyCustomer).forEach(function (k) { originalAnswers[k] = state.answers[k]; });
          state.dirtyCustomer = {}; state.dirtyStaff = {}; state.dirtyGroups = {}; state.naDirty = false; state.resolvePending = {};
          staffAlertEl = null;
          refreshAllFields();
        }, function (err) {
          staffAlertEl = el("div", { class: "fif-alert fif-alert--err", role: "alert", text: fmt(T.saveError, { msg: (err && err.message) || String(err) }) });
          renderStaffBar();
        });
      });
      staffBar.appendChild(btn);
      if (n) {
        var basis = el("select", { class: "fif-mini", "data-fif-basis": "", "aria-label": T.basisLabel, title: T.basisLabel });
        [["", T.basisNone], ["customer_correspondence", T.basisCorrespondence], ["document_verified", T.basisDocument], ["fis_record", T.basisRecord]].forEach(function (o) { basis.appendChild(el("option", { value: o[0], text: o[1] })); });
        basis.value = state.basis || "";
        basis.addEventListener("change", function () { state.basis = basis.value; });
        staffBar.appendChild(el("label", { class: "fif-msg", style: "display:inline-flex;gap:6px;align-items:center;margin:0" }, [T.basisLabel + ":", basis]));
      }
      var attention = Number(issuesEl.getAttribute("data-fif-issues") || 0);
      if (opts.staffActionsEl) staffBar.appendChild(opts.staffActionsEl(n, attention));
    }

    // ---- contextual editor (pointer layouts): one compact card for the
    // active field, anchored beside it on the document ----
    var popEl = null;
    function editorMessages(e) {
      var out = [];
      if (showMissingFor(e)) out.push(el("div", { class: "fif-msg fif-msg--err", "data-fif-missing": e.id, text: mode === "staff" ? (naEligible(e) ? T.issueNaUnanswered : T.issueMissing) : (naEligible(e) ? S.naRequired : S.fieldMissing) }));
      var err = entryError(e);
      if (err) out.push(el("div", { class: "fif-msg fif-msg--err", "data-fif-error": err, text: S[err] }));
      var over = entryOverflow(e);
      if (over) out.push(el("div", { class: "fif-msg fif-msg--warn", "data-fif-overflow-msg": e.id, text: fmt(S.overflow, { n: over, max: e.fields[0].nBoxes }) }));
      return out;
    }
    function customerChoices(e, sheetVariant) {
      var row = el("div", { class: "fif-row" });
      if (!e.question || !canEditEntry(e)) return row;
      var u = el("input", { type: "checkbox" });
      u.setAttribute(sheetVariant ? "data-fif-sheet-unsure" : "data-fif-unsure", questionKey(e.question));
      u.checked = isUnsureQ(e.question);
      u.addEventListener("change", function () { setUnsure(e, u.checked); if (sheetVariant) refreshSheet(e); });
      row.appendChild(el("label", { class: "fif-unsure" }, [u, el("span", { text: S.notSure })]));
      if (naEligible(e)) {
        var on = isNA(e);
        row.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-na": e.question.dataKey, "aria-pressed": on ? "true" : "false", text: S.naToggle, onclick: function () { setNA(e, !isNA(e)); if (sheetVariant) refreshSheet(e); } }));
      }
      return row;
    }
    function staffDetails(e) {
      var nodes = [];
      var key = e.question ? questionKey(e.question) : e.fields[0].key;
      if (e.question && !e.repeat && state.dirtyCustomer[key]) nodes.push(el("div", { class: "fif-msg fif-msg--info", "data-fif-original": key, text: fmt(T.customerOriginal, { v: isBlank(originalAnswers[key]) ? "—" : String(originalAnswers[key]) }) }));
      if (e.question && !e.repeat && !state.dirtyCustomer[key] && key in submittedAnswers && String(submittedAnswers[key] == null ? "" : submittedAnswers[key]) !== String(state.answers[key] == null ? "" : state.answers[key])) {
        nodes.push(el("div", { class: "fif-msg fif-msg--info", "data-fif-submitted": key, text: fmt(T.customerSubmitted, { v: isBlank(submittedAnswers[key]) ? "—" : String(submittedAnswers[key]) }) }));
      }
      if (e.repeat) {
        var sr = (submittedAnswers[e.repeat.dataKey] || [])[e.repeat.index] || {};
        var sv = sr[e.repeat.subKey];
        if (String(sv == null ? "" : sv) !== String(readValue(e))) nodes.push(el("div", { class: "fif-msg fif-msg--info", "data-fif-submitted": e.id, text: fmt(T.customerSubmitted, { v: isBlank(sv) ? "—" : String(sv) }) }));
      }
      if (e.question && listHas("__unsureFields", key)) {
        if (state.resolvePending[key]) nodes.push(el("div", { class: "fif-msg fif-msg--info", text: T.resolvePending }));
        else {
          var line = el("div", { class: "fif-row", "data-fif-assist": key }, [el("span", { class: "fif-msg", style: "margin:0;color:#1f3f60;font-weight:600", text: T.assistance })]);
          if (opts.canEditCustomer) line.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-resolve": key, text: T.resolve, onclick: function () { resolveAssistance(e); } }));
          nodes.push(line);
          if (state.dirtyCustomer[key]) nodes.push(el("div", { class: "fif-msg fif-msg--info", text: T.resolvedOnSave }));
        }
      }
      if (naEligible(e) && isBlank(state.answers[key])) {
        var conf = isNA(e);
        var naRow = el("div", { class: "fif-row", "data-fif-na-state": conf ? "confirmed" : "unanswered" }, [el("span", { class: "fif-msg fif-msg--info", style: "margin:0", text: conf ? fmt(T.naConfirmed, { v: NA.value }) : fmt(T.naUnanswered, { instruction: NA.officialInstruction }) })]);
        if (opts.canEditCustomer) naRow.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-na": key, text: conf ? T.naUnmark : T.naMark, onclick: function () { setNA(e, !isNA(e)); } }));
        nodes.push(naRow);
      }
      if (staffMissing(e)) nodes.push(el("div", { class: "fif-msg fif-msg--err", text: T.staffRequired }));
      if (e.question && !canEditEntry(e)) nodes.push(el("div", { class: "fif-msg fif-msg--info", text: e.repeat ? T.repeatReadOnly : T.notEditableHere }));
      (history[key] || []).forEach(function (h) {
        var tpl = h.kind === "assistanceResolved" ? T.historyAssistance : h.kind === "corrected" ? T.historyCorrected : h.kind === "naConfirmed" ? T.historyNa : T.historyNaWithdrawn;
        nodes.push(el("div", { class: "fif-msg fif-msg--info", "data-fif-history": h.kind, text: fmt(tpl, { by: h.by, at: h.at }) }));
      });
      if (state.staffNotice && state.staffNotice.entry === e.id) nodes.push(el("div", { class: "fif-msg fif-msg--err", role: "alert", text: state.staffNotice.text }));
      return nodes;
    }
    function renderEditor() {
      var focusAttr = null;
      if (popEl) {
        if (popEl.contains(document.activeElement)) focusAttr = ["data-fif-unsure", "data-fif-na", "data-fif-resolve", "data-fif-pop-prev", "data-fif-pop-next"].filter(function (a) { return document.activeElement.hasAttribute(a); })[0] || null;
        popEl.remove();
        popEl = null;
      }
      if (sheetOpen) return;
      if (compact) return;
      var e = state.activeEntry && entryById[state.activeEntry];
      if (!e || state.popHidden) return;
      var p = el("div", { class: "fif-pop", role: "group", "aria-label": mode === "staff" ? entryOfficial(e) : entryLabel(e).text, "data-fif-pop": e.id });
      if (mode === "staff") {
        var head = el("div", { class: "fif-g-label" }, [entryOfficial(e)]);
        head.appendChild(el("span", { class: "fif-opt", text: "(" + (e.question ? T.customerField : T.staffField) + (e.question && !e.question.required ? ", " + S.optional.toLowerCase() : "") + ")" }));
        p.appendChild(head);
        editorMessages(e).forEach(function (n) { p.appendChild(n); });
        staffDetails(e).forEach(function (n) { p.appendChild(n); });
      } else {
        guidanceNodes(e).forEach(function (n) { p.appendChild(n); });
        editorMessages(e).forEach(function (n) { p.appendChild(n); });
        if (isNA(e)) p.appendChild(el("div", { class: "fif-msg fif-msg--info", text: S.naNote }));
        p.appendChild(customerChoices(e, false));
      }
      var list = navEntries();
      var idx = list.indexOf(e);
      p.appendChild(el("div", { class: "fif-row" }, [
        el("button", { type: "button", class: "fif-mini", "data-fif-pop-prev": "", text: "‹ " + (mode === "staff" ? T.prev : S.prevField), disabled: idx <= 0 ? true : null, onclick: function () { focusNext(e, -1); } }),
        el("button", { type: "button", class: "fif-mini fif-mini--solid", "data-fif-pop-next": "", text: (mode === "staff" ? T.next : S.nextField) + " ›", disabled: idx < 0 || idx >= list.length - 1 ? true : null, onclick: function () { focusNext(e, 1); } }),
        el("span", { class: "fif-kbd", text: mode === "staff" ? "" : S.keyboardHint })
      ]));
      p.appendChild(el("button", { type: "button", class: "fif-x", "aria-label": S.close, "data-fif-pop-close": "", text: "×", onclick: function () { state.popHidden = true; renderEditor(); var c = fieldEls[e.fields[0].key] && fieldEls[e.fields[0].key].box.querySelector("[data-fif-input]"); if (c) c.focus({ preventScroll: true }); } }));
      layer.appendChild(p);
      popEl = p;
      positionPop(e);
      if (focusAttr) { var again = p.querySelector("[" + focusAttr + "]"); if (again) again.focus({ preventScroll: true }); }
    }
    function positionPop(e) {
      if (!popEl) return;
      var s = paper.clientWidth / CW;
      var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      e.fields.forEach(function (f) { x0 = Math.min(x0, f.rect.xPt); x1 = Math.max(x1, f.rect.xPt + f.rect.wPt); y0 = Math.min(y0, f.rect.yPt); y1 = Math.max(y1, f.rect.yPt + f.rect.hPt); });
      var w = popEl.offsetWidth, h = popEl.offsetHeight, paperW = paper.clientWidth, paperH = paper.clientHeight;
      // Docked at the right end of the form's rows, just under the field:
      // rows are typed from the left, so the card only covers the (usually
      // empty) right end of the rows below -- never their start, and never
      // the guidance indicators in the margin beside them.
      var left = Math.max(0, Math.min(paperW - w - 4, maxRowRight * s - w));
      var top = y1 * s + 6;
      if (top + h > paperH && y0 * s - 6 - h >= 0) top = y0 * s - 6 - h;
      popEl.style.left = left + "px";
      popEl.style.top = top + "px";
    }

    // ---- focus helpers ----
    function navEntries() {
      return allEntries().filter(function (e) { return canEditEntry(e) && (mode === "staff" || entryApplicable(e)); });
    }
    function focusEntry(e) {
      var st = currentStep();
      if (mode === "customer" && st.kind === "section" && st.index !== e.sectionIndex) goToStep(stepOfSection(e.sectionIndex), true);
      if (mode === "customer" && st.kind === "supplementary") goToStep(stepOfSection(e.sectionIndex), true);
      if (mode === "customer" && compact) { openSheet(e); return; }
      setActive(e);
      var rec = fieldEls[e.fields[0].key];
      var ctrl = rec && rec.box.querySelector("[data-fif-input]");
      if (ctrl) ctrl.focus({ preventScroll: true });
      if (rec) rec.box.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    function focusNext(e, dir) {
      var list = navEntries();
      var n = list[list.indexOf(e) + dir];
      if (n) focusEntry(n);
    }

    // ---- bottom sheet (touch / narrow customer layouts) ----
    var sheet = el("div", { class: "fif-sheet", role: "dialog", "aria-modal": "false", hidden: true, "data-fif-sheet": "" });
    rootEl.appendChild(sheet);
    var sheetOpen = null;
    function openSheet(e) {
      sheetOpen = e;
      state.activeEntry = e.id;
      allEntries().forEach(function (x) { x.fields.forEach(renderField); });
      sheet.innerHTML = "";
      sheet.hidden = false;
      var lab = entryLabel(e);
      sheet.setAttribute("aria-label", lab.text);
      var list = navEntries();
      var idx = list.indexOf(e);
      // head (what this field is) / body (control, messages, guidance;
      // scrolls on small screens) / foot (help + N/A + previous/next,
      // always reachable)
      var gn = guidanceNodes(e);
      var hintNodes = gn.filter(function (n) { return n.classList.contains("fif-g-hint"); });
      var headText = el("div", null, [el("div", { class: "fif-counter", text: sections[e.sectionIndex].title + " · " + (idx + 1) + "/" + list.length })].concat(gn.filter(function (n) { return hintNodes.indexOf(n) === -1; })));
      headText.setAttribute("data-fif-sheet-guide", "");
      sheet.appendChild(el("div", { class: "fif-sheet-head" }, [headText, el("button", { type: "button", class: "fif-sheet-close", "aria-label": S.close, "data-fif-sheet-close": "", text: "×", onclick: function () { closeSheet(); } })]));
      var body = el("div", { class: "fif-sheet-body" });
      sheet.appendChild(body);
      var ctrlWrap = el("div", { class: "fif-sheet-ctrl" });
      var q = e.question, f = e.fields[0];
      var ctrl;
      if (f.kind === "checkbox" || q.type === "select") {
        var longest = (q.options || []).reduce(function (m, o) { return Math.max(m, String(optionLabel(q, o)).length); }, 0);
        ctrl = el("div", { class: "fif-radios" + (longest > 14 ? " fif-radios--stack" : ""), role: "radiogroup", "aria-label": lab.text });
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
        ctrl.addEventListener("change", function () { setValue(e, ctrl.value); renderSheetMsgs(e); });
      } else {
        var numeric = q.datePart === "day" || q.datePart === "year";
        ctrl = el("input", {
          type: "text", "data-fif-sheet-input": "", "aria-label": lab.text, autocomplete: "off", spellcheck: "false", translate: "no",
          autocapitalize: "characters", enterkeyhint: idx < list.length - 1 ? "next" : "done", inputmode: numeric ? "numeric" : null,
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
      body.appendChild(ctrlWrap);
      body.appendChild(el("div", { "data-fif-sheet-msgs": "" }));
      hintNodes.forEach(function (n) { body.appendChild(n); });
      var foot = el("div", { class: "fif-sheet-foot" });
      sheet.appendChild(foot);
      foot.appendChild(el("div", { "data-fif-sheet-choices": "" }));
      var nav = el("div", { class: "fif-sheet-nav" });
      nav.appendChild(el("button", { type: "button", class: "fif-btn fif-btn--ghost", "data-fif-sheet-prev": "", text: S.prevField, disabled: idx <= 0 ? true : null, onclick: function () { openSheet(list[idx - 1]); } }));
      nav.appendChild(el("button", { type: "button", class: "fif-btn", "data-fif-sheet-next": "", text: idx < list.length - 1 ? S.nextField : S.done, onclick: function () { var nx = list[idx + 1]; if (nx) openSheet(nx); else closeSheet(); } }));
      foot.appendChild(nav);
      refreshSheet(e);
      renderRowTags();
      rootEl.style.paddingBottom = sheet.offsetHeight + "px";
      placeSheet();
      panToActive();
      requestAnimationFrame(function () {
        if (ctrl.focus && ctrl.tagName !== "DIV") ctrl.focus({ preventScroll: true });
        keepActiveVisible();
      });
    }
    function refreshSheet(e) {
      renderSheetMsgs(e);
      var box = sheet.querySelector("[data-fif-sheet-choices]");
      if (box) { box.innerHTML = ""; box.appendChild(customerChoices(e, true)); }
      var inp = sheet.querySelector("input[data-fif-sheet-input]");
      if (inp && document.activeElement !== inp) inp.value = readValue(e);
    }
    function renderSheetMsgs(e) {
      var box = sheet.querySelector("[data-fif-sheet-msgs]");
      if (!box) return;
      box.innerHTML = "";
      editorMessages(e).forEach(function (n) { box.appendChild(n); });
      if (isNA(e)) box.appendChild(el("div", { class: "fif-msg fif-msg--info", text: S.naNote }));
    }
    function closeSheet(silent) {
      if (!sheetOpen) return;
      var e = sheetOpen;
      sheetOpen = null;
      sheet.hidden = true;
      sheet.innerHTML = "";
      rootEl.style.paddingBottom = "";
      state.activeEntry = null;
      renderRowTags();
      e.fields.forEach(renderField);
      // back to the start of the rows, where the form's labels are
      if (isCrop()) {
        var start = cropBox(currentStep().index).left * (state.zoom || 1);
        try { viewport.scrollTo({ left: start, behavior: "smooth" }); } catch (err) { viewport.scrollLeft = start; }
      }
      if (!silent) {
        var hit = fieldEls[e.fields[0].key] && fieldEls[e.fields[0].key].box.querySelector(".fif-hit");
        if (hit) hit.focus({ preventScroll: true });
      }
      flushSave();
    }
    // The on-screen keyboard: keep the sheet above it and the active field
    // visible above the sheet (visualViewport, where supported).
    var vv = typeof window !== "undefined" ? window.visualViewport : null;
    function placeSheet() {
      if (!sheetOpen) return;
      if (vv) {
        var hidden = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        sheet.style.bottom = hidden + "px";
        sheet.style.maxHeight = Math.round(vv.height * 0.62) + "px";
      }
    }
    function keepActiveVisible() {
      if (!sheetOpen) return;
      var rec = fieldEls[sheetOpen.fields[0].key];
      if (!rec) return;
      var r = rec.box.getBoundingClientRect();
      var top = (vv ? vv.offsetTop : 0) + 12;
      var bottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - sheet.offsetHeight - 8;
      // The whole section fits above the sheet: sit it right on top of the
      // sheet -- no empty band between the form and the editor.
      var vr = viewport.getBoundingClientRect();
      var strip = trStrip.getBoundingClientRect();
      var blockTop = strip.height ? Math.min(strip.top, vr.top) : vr.top;
      if (isCrop() && vr.bottom - blockTop <= bottom - top) {
        var delta = vr.bottom - bottom;
        if (Math.abs(delta) > 4) window.scrollBy({ top: delta, behavior: "smooth" });
        return;
      }
      // a little of the form's own label above the field stays visible
      var want = top + Math.min(36, Math.max(0, (bottom - top - r.height) / 3));
      if (r.top < top || r.bottom > bottom) window.scrollBy({ top: r.top - want, behavior: "smooth" });
    }
    function onViewport() { placeSheet(); keepActiveVisible(); }
    if (vv) { vv.addEventListener("resize", onViewport); vv.addEventListener("scroll", placeSheet); }

    // ---- document-level listeners ----
    function onDocDown(ev) {
      if (state.bubble && state.bubble.pinned && !state.bubble.el.contains(ev.target) && ev.target !== state.bubble.btn) hideBubble();
      if (popEl && !popEl.contains(ev.target) && !(ev.target.closest && ev.target.closest(".fif-field, .fif-issue, .fif-link"))) { state.popHidden = true; renderEditor(); }
    }
    function onKey(ev) {
      if (ev.key !== "Escape") return;
      if (state.bubble) { var b = state.bubble.btn; hideBubble(); b.focus(); return; }
      if (sheetOpen) { closeSheet(); return; }
      if (popEl) { state.popHidden = true; renderEditor(); }
    }
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);

    // ---- autosave (customer) ----
    function cleanAnswers() {
      var out = {};
      Object.keys(state.answers).forEach(function (k) { if (state.answers[k] !== undefined) out[k] = state.answers[k]; });
      // repeatable groups: drop trailing rows that were never filled in
      L.questions.forEach(function (q) {
        if (q.type !== "repeatable-group" || !Array.isArray(out[q.groupDataKey])) return;
        var items = out[q.groupDataKey].slice();
        while (items.length && !rowHasValue(items[items.length - 1])) items.pop();
        out[q.groupDataKey] = items;
      });
      // an empty N/A list is the same as none: keep the stored shape unchanged
      if (Array.isArray(out.__notApplicableFields) && !out.__notApplicableFields.length) delete out.__notApplicableFields;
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
    buildIndicators();
    // Resume: a draft with answers reopens at its first incomplete section
    // (or at review when everything required is filled in), with every
    // earlier step reachable from the step list.
    if (mode === "customer" && opts.editable) {
      var hasAnswers = Object.keys(state.answers).some(function (k) { return k.slice(0, 2) !== "__" && state.answers[k] !== "" && state.answers[k] != null; });
      if (hasAnswers) {
        var resumeAt = steps.length - 1;
        for (var si = 0; si < sections.length; si++) { if (!sectionComplete(si)) { resumeAt = stepOfSection(si); break; } }
        if (supplementary.length && missingSupplementary().length) resumeAt = Math.min(resumeAt, stepOfKind("supplementary"));
        for (var vi = 0; vi <= resumeAt; vi++) state.visited[vi] = true;
        state.step = resumeAt;
      }
    }
    if (mode === "customer") {
      rootEl.setAttribute("data-step", currentStep().kind);
      rootEl.setAttribute("data-compact", compact ? "true" : "false");
      hintEl.textContent = currentStep().kind === "review" ? S.reviewIntro : (compact ? S.hintTouch : S.hintPointer);
      renderProgress(); renderSpotlight(); renderRowTags(); renderFoot();
      if (opts.editable) setSaveState("saved", "");
    } else {
      renderIssues();
      renderStaffSupplementary();
      renderStaffBar();
    }
    layoutPaper();
    if (!img.complete) img.addEventListener("load", function () { layoutPaper(); renderEditor(); });

    if (mq && mode === "customer") {
      var onMq = function () {
        var c = mq.matches;
        if (c === compact) return;
        compact = c;
        closeSheet(true);
        hideBubble();
        Object.keys(fieldEls).forEach(function (k) { fieldEls[k].box.remove(); });
        fieldEls = {};
        L.fields.forEach(buildFieldEl);
        buildIndicators();
        goToStep(state.step, true);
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
        clearTimeout(state.saveTimer);
        document.removeEventListener("mousedown", onDocDown);
        document.removeEventListener("keydown", onKey);
        if (vv) { vv.removeEventListener("resize", onViewport); vv.removeEventListener("scroll", placeSheet); }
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
