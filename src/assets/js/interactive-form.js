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
  // The ONE fitting implementation shared with the PDF engine and the live
  // preview (bi-forms-library/engine/lib/char-fit.js): loaded before this
  // file as /assets/js/char-fit.js (site) or /staff/assets/char-fit.js.
  function charFit() {
    if (typeof self !== "undefined" && self.FisCharFit) return self.FisCharFit;
    if (typeof module === "object" && module.exports && typeof require === "function") return require("../../../bi-forms-library/engine/lib/char-fit.js");
    throw new Error("char-fit.js must be loaded before interactive-form.js");
  }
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
      boxesHintAdaptive: "{n} boxes on the form, printed in capitals. If your answer is longer, it is printed two characters per box along the whole line — nothing is cut off.",
      lineHint: "Printed on one line exactly as you type it; the text is made smaller if needed so the whole answer fits.",
      translationPending: "Translation not yet available — shown in English.",
      submit: "Submit to FIS",
      submitting: "Submitting…",
      missingBeforeSubmit: "Please complete the highlighted fields before submitting, or tick “I'm not sure”.",
      readyToSubmit: "Your application is ready to submit. Please check the form above, then submit.",
      fisHandlesTitle: "After you submit, FIS will take care of:",
      fisHandlesAssist: "{n} item(s) you asked us to help with — we will complete them for you.",
      fisHandlesPetitioner: "The petitioner's signature — we will arrange it with the petitioner directly.",
      fisHandlesSworn: "The formal oath or affirmation for this sworn application — we will arrange it with you before filing.",
      fisHandlesInPerson: "Your signature on the printed form — we will arrange it with you.",
      fisHandlesChildren: "The supplementary form for your additional children.",
      fisHandlesTrips: "Your additional trips, included in the travel-records request.",
      fisHandlesNothingMore: "You do not need to do anything else now — we will contact you only if we need something.",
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
      naRequired: "The official form says not to leave this blank: enter it, choose “Not applicable”, or tick “I'm not sure”.",
      clearSelection: "Clear selection",
      pickDate: "Pick from a calendar",
      datePickerLabel: "Date",
      assistLegend: "Blue dashed outline = FIS will help with that field. Red = still needed.",
      assistUndo: "Cancel the help request — I'll answer it myself",
      fisCompletes: "Completed by FIS (your authorized representative)",
      addRow: "Add another",
      removeRow: "Remove",
      entryN: "Entry {n}",
      passportTitle: "Required now — Passport",
      passportExplain: "Please upload a clear photograph or scanned copy of your passport's biographical information page. This is the page containing your photograph, full name, passport number and other personal details.",
      passportWhy: "Your passport is required to submit your application. Other supporting documents may be uploaded now or provided later through your Client Portal.",
      passportUploaded: "Passport page uploaded: {name}",
      passportMissing: "Passport information page — not uploaded yet",
      passportUpload: "Upload passport page",
      passportReplace: "Replace passport page",
      uploading: "Uploading… {p}%",
      uploadFailed: "The upload failed. Please try again with a JPEG, PNG or PDF file.",
      certTitle: "Certification and consent",
      certIntro: "By signing, you confirm the certification and consent printed on the official form: the information you have given is true and complete, your documents are genuine, and you consent to the Bureau of Immigration and FIS using your personal data for this application.",
      certSworn: "This is a sworn application. Your electronic signature confirms your answers; the formal oath or affirmation is arranged separately by FIS before filing — it does not stop you submitting now.",
      consentBox: "I have read and agree to the certification and consent.",
      printedName: "Your full name, printed under your signature",
      signHere: "Sign in the box with your mouse, trackpad or finger",
      clearPad: "Clear",
      signNow: "Sign",
      signAgain: "Sign again",
      withdrawSig: "Remove signature",
      signInPerson: "I prefer to sign the printed form in person at FIS",
      signedAt: "Signed electronically ({date})",
      signedInPerson: "You will sign the printed form in person at FIS.",
      orgLine: "Authorized representative (filled in by FIS): FOREIGN IMMIGRATION SERVICES",
      signatureNeeded: "Please confirm the certification and sign — or choose to sign in person — before submitting.",
      emptySignature: "Please draw your signature in the box first.",
      signingFailed: "Your signature could not be saved. Please try again.",
      petitionerTitle: "Petitioner's signature",
      petitionerExplain: "Only the petitioner may sign here, personally. If the petitioner is not with you now, leave this — FIS will send the petitioner a secure link to sign, and you can submit without it.",
      petitionerName: "Petitioner's full name",
      petitionerDeclare: "I am the petitioner named on this form and I am signing personally, for myself.",
      submitProblems: "The form could not be submitted yet:",
      notApplicableRow: "Not applicable",
      rowFlagHead: "Entry {n} as a whole:",
      additionalDocsTitle: "Additional supporting documents",
      additionalDocsNote: "You may upload the other documents you have now and provide the rest later."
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
      boxesHintAdaptive: "表格上共 {n} 个方格，以大写字母打印。答案较长时，整行统一改为每格两个字符打印——不会截断任何内容。",
      lineHint: "按您输入的内容原样打印在一行内；如有需要会缩小字号，确保完整显示。",
      translationPending: "暂无翻译——以英文显示。",
      submit: "提交给 FIS",
      submitting: "正在提交…",
      missingBeforeSubmit: "提交前请填写标出的项目，或勾选“我不确定”。",
      readyToSubmit: "您的申请已可提交。请检查上方表格后提交。",
      fisHandlesTitle: "您提交后，FIS 将为您处理：",
      fisHandlesAssist: "您请我们协助的 {n} 项——我们会为您完成。",
      fisHandlesPetitioner: "担保人的签名——我们会直接与担保人安排。",
      fisHandlesSworn: "本宣誓申请的正式宣誓或郑重声明——我们会在递交前与您安排。",
      fisHandlesInPerson: "您在纸本表格上的签名——我们会与您安排。",
      fisHandlesChildren: "为您其他子女准备的补充表格。",
      fisHandlesTrips: "将您的其他旅行纳入出入境记录申请。",
      fisHandlesNothingMore: "您现在无需再做任何事——只有在需要时我们才会联系您。",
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
      naRequired: "官方表格要求此项不得留空：请填写、选择“不适用”，或勾选“我不确定”。",
      clearSelection: "清除选择",
      pickDate: "从日历中选择",
      datePickerLabel: "日期",
      assistLegend: "蓝色虚线框 = FIS 将协助填写该项；红色 = 仍需填写。",
      assistUndo: "取消协助请求——我自己填写",
      fisCompletes: "由 FIS（您的授权代表）填写",
      addRow: "再添加一项",
      removeRow: "删除",
      entryN: "第 {n} 项",
      passportTitle: "必须现在提供——护照",
      passportExplain: "请上传护照个人资料页清晰的照片或扫描件。该页印有您的照片、全名、护照号码及其他个人信息。",
      passportWhy: "提交申请必须提供护照。其他证明文件可以现在上传，也可以稍后通过客户门户提供。",
      passportUploaded: "护照资料页已上传：{name}",
      passportMissing: "护照资料页——尚未上传",
      passportUpload: "上传护照资料页",
      passportReplace: "更换护照资料页",
      uploading: "正在上传… {p}%",
      uploadFailed: "上传失败，请使用 JPEG、PNG 或 PDF 文件重试。",
      certTitle: "声明与同意",
      certIntro: "签名即表示您确认官方表格上印有的声明与同意内容：您提供的信息真实完整，您的文件真实有效，并同意移民局和 FIS 为本申请使用您的个人资料。",
      certSworn: "这是一份宣誓申请。您的电子签名用于确认您的答案；正式宣誓或郑重声明将由 FIS 在递交前另行安排，不影响您现在提交。",
      consentBox: "我已阅读并同意上述声明与同意内容。",
      printedName: "您的全名（将印在签名下方）",
      signHere: "请用鼠标、触控板或手指在框内签名",
      clearPad: "清除",
      signNow: "签名",
      signAgain: "重新签名",
      withdrawSig: "删除签名",
      signInPerson: "我希望到 FIS 当面在打印的表格上签名",
      signedAt: "已电子签名（{date}）",
      signedInPerson: "您将到 FIS 当面在打印的表格上签名。",
      orgLine: "授权代表（由 FIS 填写）：FOREIGN IMMIGRATION SERVICES",
      signatureNeeded: "提交前请确认声明并签名，或选择当面签名。",
      emptySignature: "请先在框内签名。",
      signingFailed: "签名未能保存，请重试。",
      petitionerTitle: "申请担保人签名",
      petitionerExplain: "只有担保人本人可以在此亲自签名。如担保人现在不在您身边，请跳过此处——FIS 会向担保人发送安全签名链接，您无需等待即可提交。",
      petitionerName: "担保人全名",
      petitionerDeclare: "我是本表格所列的担保人，由本人亲自签名。",
      submitProblems: "表格暂时无法提交：",
      notApplicableRow: "不适用",
      rowFlagHead: "第 {n} 条记录（整条）：",
      additionalDocsTitle: "其他证明文件",
      additionalDocsNote: "其他文件可先上传现有的，其余稍后再提供。"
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
      boxesHintAdaptive: "表格上共 {n} 個方格，以大寫字母列印。答案較長時，整行統一改為每格兩個字元列印——不會截斷任何內容。",
      lineHint: "依您輸入的內容原樣列印在一行內；如有需要會縮小字級，確保完整顯示。",
      translationPending: "暫無翻譯——以英文顯示。",
      submit: "提交給 FIS",
      submitting: "正在提交…",
      missingBeforeSubmit: "提交前請填寫標出的項目，或勾選「我不確定」。",
      readyToSubmit: "您的申請已可提交。請檢查上方表格後提交。",
      fisHandlesTitle: "您提交後，FIS 將為您處理：",
      fisHandlesAssist: "您請我們協助的 {n} 項——我們會為您完成。",
      fisHandlesPetitioner: "擔保人的簽名——我們會直接與擔保人安排。",
      fisHandlesSworn: "本宣誓申請的正式宣誓或鄭重聲明——我們會在遞交前與您安排。",
      fisHandlesInPerson: "您在紙本表格上的簽名——我們會與您安排。",
      fisHandlesChildren: "為您其他子女準備的補充表格。",
      fisHandlesTrips: "將您的其他旅行納入出入境紀錄申請。",
      fisHandlesNothingMore: "您現在無須再做任何事——只有在需要時我們才會聯絡您。",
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
      naRequired: "官方表格要求此項不得留空：請填寫、選擇「不適用」，或勾選「我不確定」。",
      clearSelection: "清除選擇",
      pickDate: "從日曆中選擇",
      datePickerLabel: "日期",
      assistLegend: "藍色虛線框 = FIS 將協助填寫該項；紅色 = 仍需填寫。",
      assistUndo: "取消協助請求——我自己填寫",
      fisCompletes: "由 FIS（您的授權代表）填寫",
      addRow: "再新增一項",
      removeRow: "刪除",
      entryN: "第 {n} 項",
      passportTitle: "必須現在提供——護照",
      passportExplain: "請上傳護照個人資料頁清晰的照片或掃描檔。該頁印有您的照片、全名、護照號碼及其他個人資料。",
      passportWhy: "提交申請必須提供護照。其他證明文件可以現在上傳，也可以稍後透過客戶入口網站提供。",
      passportUploaded: "護照資料頁已上傳：{name}",
      passportMissing: "護照資料頁——尚未上傳",
      passportUpload: "上傳護照資料頁",
      passportReplace: "更換護照資料頁",
      uploading: "正在上傳… {p}%",
      uploadFailed: "上傳失敗，請使用 JPEG、PNG 或 PDF 檔案重試。",
      certTitle: "聲明與同意",
      certIntro: "簽名即表示您確認官方表格上印有的聲明與同意內容：您提供的資料真實完整，您的文件真實有效，並同意移民局和 FIS 為本申請使用您的個人資料。",
      certSworn: "這是一份宣誓申請。您的電子簽名用於確認您的答案；正式宣誓或鄭重聲明將由 FIS 在遞交前另行安排，不影響您現在提交。",
      consentBox: "我已閱讀並同意上述聲明與同意內容。",
      printedName: "您的全名（將印在簽名下方）",
      signHere: "請用滑鼠、觸控板或手指在框內簽名",
      clearPad: "清除",
      signNow: "簽名",
      signAgain: "重新簽名",
      withdrawSig: "刪除簽名",
      signInPerson: "我希望到 FIS 當面在列印的表格上簽名",
      signedAt: "已電子簽名（{date}）",
      signedInPerson: "您將到 FIS 當面在列印的表格上簽名。",
      orgLine: "授權代表（由 FIS 填寫）：FOREIGN IMMIGRATION SERVICES",
      signatureNeeded: "提交前請確認聲明並簽名，或選擇當面簽名。",
      emptySignature: "請先在框內簽名。",
      signingFailed: "簽名未能儲存，請重試。",
      petitionerTitle: "申請擔保人簽名",
      petitionerExplain: "只有擔保人本人可以在此親自簽名。如擔保人現在不在您身邊，請略過此處——FIS 會向擔保人傳送安全簽名連結，您無須等待即可提交。",
      petitionerName: "擔保人全名",
      petitionerDeclare: "我是本表格所列的擔保人，由本人親自簽名。",
      submitProblems: "表格暫時無法提交：",
      notApplicableRow: "不適用",
      rowFlagHead: "第 {n} 筆紀錄（整筆）：",
      additionalDocsTitle: "其他證明文件",
      additionalDocsNote: "其他文件可先上傳現有的，其餘稍後再提供。"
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
      boxesHintAdaptive: "양식에 {n}칸, 대문자로 인쇄됩니다. 답이 더 길면 줄 전체를 한 칸에 두 글자씩 인쇄하며, 잘리는 내용은 없습니다.",
      lineHint: "입력하신 그대로 한 줄에 인쇄됩니다. 필요하면 글자 크기를 줄여 전체 답이 들어가게 합니다.",
      translationPending: "아직 번역이 없어 영어로 표시됩니다.",
      submit: "FIS에 제출",
      submitting: "제출 중…",
      missingBeforeSubmit: "제출하기 전에 표시된 항목을 입력하거나 “잘 모르겠습니다”를 선택하세요.",
      readyToSubmit: "신청서를 제출할 준비가 되었습니다. 위의 양식을 확인한 후 제출해 주십시오.",
      fisHandlesTitle: "제출하신 후 FIS가 처리해 드릴 사항:",
      fisHandlesAssist: "도움을 요청하신 {n}개 항목 — 저희가 대신 작성해 드립니다.",
      fisHandlesPetitioner: "청원인의 서명 — 저희가 청원인과 직접 진행합니다.",
      fisHandlesSworn: "이 선서 신청서의 정식 선서 또는 확약 — 제출 전에 함께 일정을 잡아 드립니다.",
      fisHandlesInPerson: "인쇄된 양식에 하실 서명 — 저희가 일정을 잡아 드립니다.",
      fisHandlesChildren: "추가 자녀에 관한 보충 양식.",
      fisHandlesTrips: "추가 여행 정보를 출입국 기록 요청에 포함.",
      fisHandlesNothingMore: "지금 더 하실 일은 없습니다. 필요한 경우에만 연락드리겠습니다.",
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
      naRequired: "공식 양식은 이 항목을 비워 두지 말라고 합니다. 입력하거나 “해당 없음”을 선택하거나 “잘 모르겠습니다”를 선택하세요.",
      clearSelection: "선택 해제",
      pickDate: "달력에서 선택",
      datePickerLabel: "날짜",
      assistLegend: "파란 점선 = FIS가 해당 항목을 도와드립니다. 빨간색 = 아직 입력이 필요합니다.",
      assistUndo: "도움 요청 취소 — 직접 입력하겠습니다",
      fisCompletes: "FIS(귀하의 위임 대리인)가 작성합니다",
      addRow: "항목 추가",
      removeRow: "삭제",
      entryN: "{n}번째 항목",
      passportTitle: "지금 필요 — 여권",
      passportExplain: "여권 신상정보면의 선명한 사진 또는 스캔본을 업로드해 주십시오. 신청인의 사진, 성명, 여권 번호 및 기타 인적 사항이 있는 면입니다.",
      passportWhy: "신청서를 제출하려면 여권이 필요합니다. 기타 증빙 서류는 지금 업로드하시거나 나중에 고객 포털을 통해 제출하실 수 있습니다.",
      passportUploaded: "여권 정보면 업로드됨: {name}",
      passportMissing: "여권 정보면 — 아직 업로드되지 않음",
      passportUpload: "여권 정보면 업로드",
      passportReplace: "여권 정보면 교체",
      uploading: "업로드 중… {p}%",
      uploadFailed: "업로드에 실패했습니다. JPEG, PNG 또는 PDF 파일로 다시 시도해 주십시오.",
      certTitle: "확인 및 동의",
      certIntro: "서명하시면 공식 양식에 인쇄된 확인 및 동의 내용을 확인하는 것입니다. 제공하신 정보가 사실이며 완전하고, 서류가 진본이며, 이 신청을 위해 이민국과 FIS가 귀하의 개인정보를 사용하는 데 동의합니다.",
      certSworn: "이 신청서는 선서 신청서입니다. 전자 서명은 답변 내용을 확인하는 것이며, 정식 선서 또는 확약은 제출 전에 FIS가 별도로 준비합니다. 지금 제출하시는 데에는 영향이 없습니다.",
      consentBox: "확인 및 동의 내용을 읽었으며 이에 동의합니다.",
      printedName: "서명 아래에 인쇄될 성명",
      signHere: "마우스, 트랙패드 또는 손가락으로 상자 안에 서명해 주십시오",
      clearPad: "지우기",
      signNow: "서명",
      signAgain: "다시 서명",
      withdrawSig: "서명 삭제",
      signInPerson: "FIS를 방문하여 인쇄된 양식에 직접 서명하겠습니다",
      signedAt: "전자 서명 완료 ({date})",
      signedInPerson: "FIS를 방문하여 인쇄된 양식에 직접 서명하시게 됩니다.",
      orgLine: "위임 대리인 (FIS가 기재): FOREIGN IMMIGRATION SERVICES",
      signatureNeeded: "제출하기 전에 확인 및 동의를 체크하고 서명하시거나, 직접 서명을 선택해 주십시오.",
      emptySignature: "먼저 상자 안에 서명해 주십시오.",
      signingFailed: "서명을 저장하지 못했습니다. 다시 시도해 주십시오.",
      petitionerTitle: "청원인 서명",
      petitionerExplain: "청원인 본인만 여기에 직접 서명할 수 있습니다. 청원인이 지금 함께 계시지 않으면 비워 두십시오. FIS가 청원인에게 안전한 서명 링크를 보내 드리며, 서명 없이도 제출하실 수 있습니다.",
      petitionerName: "청원인 성명",
      petitionerDeclare: "본인은 이 양식에 기재된 청원인이며, 직접 서명합니다.",
      submitProblems: "아직 양식을 제출할 수 없습니다:",
      notApplicableRow: "해당 없음",
      rowFlagHead: "{n}번 항목 전체:",
      additionalDocsTitle: "기타 증빙 서류",
      additionalDocsNote: "다른 서류는 지금 가지고 있는 것만 먼저 업로드하고 나머지는 나중에 제출하셔도 됩니다."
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
      boxesHintAdaptive: "様式のマスは {n} 個、大文字で印刷されます。回答が長い場合は、行全体を 1 マス 2 文字で印刷します（切り捨てはありません）。",
      lineHint: "入力したとおり 1 行で印刷されます。必要に応じて文字を小さくし、回答全体が収まるようにします。",
      translationPending: "翻訳はまだありません — 英語で表示しています。",
      submit: "FIS に送信",
      submitting: "送信中…",
      missingBeforeSubmit: "送信する前に、強調表示された項目を入力するか「わからない」にチェックしてください。",
      readyToSubmit: "申請を送信する準備ができました。上の様式をご確認のうえ送信してください。",
      fisHandlesTitle: "送信後、FIS が次の対応を行います：",
      fisHandlesAssist: "サポートをご依頼の {n} 項目 — こちらで記入いたします。",
      fisHandlesPetitioner: "請願者の署名 — 請願者と直接手配いたします。",
      fisHandlesSworn: "この宣誓申請の正式な宣誓・確約 — 提出前にお客様と手配いたします。",
      fisHandlesInPerson: "印刷した様式へのご署名 — こちらで手配いたします。",
      fisHandlesChildren: "追加のお子様についての補足様式。",
      fisHandlesTrips: "追加の渡航を渡航記録の請求に含めます。",
      fisHandlesNothingMore: "今は他に何もしていただく必要はありません。必要な場合のみご連絡いたします。",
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
      naRequired: "公式様式では空欄にしないよう求められています。入力するか、「該当なし」を選ぶか、「わからない」にチェックしてください。",
      clearSelection: "選択を解除",
      pickDate: "カレンダーから選択",
      datePickerLabel: "日付",
      assistLegend: "青い点線の枠 = FISがその項目をサポートします。赤 = まだ入力が必要です。",
      assistUndo: "サポート依頼を取り消す（自分で入力します）",
      fisCompletes: "FIS（お客様の授権代理人）が記入します",
      addRow: "さらに追加",
      removeRow: "削除",
      entryN: "{n}件目",
      passportTitle: "今すぐ必要 — パスポート",
      passportExplain: "パスポートの身分事項ページを鮮明に撮影した写真またはスキャンをアップロードしてください。顔写真、氏名、旅券番号などの個人情報が記載されたページです。",
      passportWhy: "申請を送信するにはパスポートが必要です。その他の提出書類は、今アップロードするか、後日クライアントポータルからご提出いただけます。",
      passportUploaded: "パスポートの身分事項ページをアップロード済み：{name}",
      passportMissing: "パスポートの身分事項ページ — 未アップロード",
      passportUpload: "パスポートのページをアップロード",
      passportReplace: "パスポートのページを差し替え",
      uploading: "アップロード中… {p}%",
      uploadFailed: "アップロードに失敗しました。JPEG、PNG または PDF ファイルでもう一度お試しください。",
      certTitle: "宣誓および同意",
      certIntro: "署名により、公式様式に記載された宣誓および同意の内容を確認したことになります。ご提供の情報は真実かつ完全であり、書類は真正であり、本申請のために入国管理局およびFISがお客様の個人情報を使用することに同意します。",
      certSworn: "これは宣誓による申請です。電子署名は回答内容の確認であり、正式な宣誓・確約は提出前に FIS が別途手配します。今の送信には影響しません。",
      consentBox: "宣誓および同意の内容を読み、同意します。",
      printedName: "署名の下に印字される氏名",
      signHere: "マウス、トラックパッドまたは指で枠内に署名してください",
      clearPad: "消去",
      signNow: "署名する",
      signAgain: "署名し直す",
      withdrawSig: "署名を削除",
      signInPerson: "FISで印刷された様式に直接署名します",
      signedAt: "電子署名済み（{date}）",
      signedInPerson: "FISで印刷された様式に直接署名していただきます。",
      orgLine: "授権代理人（FISが記入）：FOREIGN IMMIGRATION SERVICES",
      signatureNeeded: "送信する前に、宣誓および同意を確認して署名するか、直接署名を選択してください。",
      emptySignature: "まず枠内に署名してください。",
      signingFailed: "署名を保存できませんでした。もう一度お試しください。",
      petitionerTitle: "申請保証人の署名",
      petitionerExplain: "ここで署名できるのは請願者ご本人のみです。請願者が今ご一緒でない場合は空欄のままにしてください。FIS が請願者に安全な署名リンクをお送りします。署名がなくても送信できます。",
      petitionerName: "申請保証人の氏名",
      petitionerDeclare: "私はこの様式に記載された申請保証人本人であり、自ら署名します。",
      submitProblems: "まだ送信できません：",
      notApplicableRow: "該当なし",
      rowFlagHead: "記入欄 {n} 全体について：",
      additionalDocsTitle: "その他の提出書類",
      additionalDocsNote: "その他の書類は、今お持ちのものだけ先にアップロードし、残りは後日ご提出いただけます。"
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
      boxesHintAdaptive: "Mẫu đơn có {n} ô, in bằng chữ hoa. Nếu câu trả lời dài hơn, cả dòng sẽ được in hai ký tự mỗi ô — không cắt bớt nội dung nào.",
      lineHint: "In trên một dòng đúng như quý khách nhập; chữ sẽ được thu nhỏ nếu cần để vừa toàn bộ câu trả lời.",
      translationPending: "Chưa có bản dịch — hiển thị bằng tiếng Anh.",
      submit: "Gửi cho FIS",
      submitting: "Đang gửi…",
      missingBeforeSubmit: "Vui lòng điền các mục được đánh dấu trước khi gửi, hoặc chọn “Tôi không chắc”.",
      readyToSubmit: "Hồ sơ của quý khách đã sẵn sàng để gửi. Vui lòng kiểm tra mẫu đơn phía trên rồi gửi.",
      fisHandlesTitle: "Sau khi quý khách gửi, FIS sẽ lo liệu:",
      fisHandlesAssist: "{n} mục quý khách nhờ chúng tôi hỗ trợ — chúng tôi sẽ hoàn thành giúp quý khách.",
      fisHandlesPetitioner: "Chữ ký của người bảo lãnh — chúng tôi sẽ trực tiếp sắp xếp với người bảo lãnh.",
      fisHandlesSworn: "Việc tuyên thệ hoặc xác nhận chính thức cho hồ sơ này — chúng tôi sẽ sắp xếp với quý khách trước khi nộp.",
      fisHandlesInPerson: "Chữ ký của quý khách trên mẫu đơn in — chúng tôi sẽ sắp xếp với quý khách.",
      fisHandlesChildren: "Mẫu bổ sung cho các con khác của quý khách.",
      fisHandlesTrips: "Đưa các chuyến đi khác của quý khách vào yêu cầu hồ sơ xuất nhập cảnh.",
      fisHandlesNothingMore: "Quý khách không cần làm gì thêm lúc này — chúng tôi chỉ liên hệ khi cần.",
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
      naRequired: "Mẫu đơn chính thức yêu cầu không để trống mục này: hãy điền, chọn “Không áp dụng”, hoặc đánh dấu “Tôi không chắc”.",
      clearSelection: "Bỏ chọn",
      pickDate: "Chọn từ lịch",
      datePickerLabel: "Ngày",
      assistLegend: "Khung viền xanh đứt nét = FIS sẽ hỗ trợ mục đó. Màu đỏ = vẫn cần điền.",
      assistUndo: "Hủy yêu cầu hỗ trợ — tôi sẽ tự điền",
      fisCompletes: "Do FIS (người đại diện được ủy quyền của quý khách) điền",
      addRow: "Thêm mục",
      removeRow: "Xóa",
      entryN: "Mục {n}",
      passportTitle: "Cần ngay bây giờ — Hộ chiếu",
      passportExplain: "Vui lòng tải lên ảnh chụp hoặc bản quét rõ nét trang thông tin cá nhân trong hộ chiếu của quý khách. Đây là trang có ảnh, họ tên đầy đủ, số hộ chiếu và các thông tin cá nhân khác.",
      passportWhy: "Cần có hộ chiếu để nộp hồ sơ. Các giấy tờ hỗ trợ khác có thể tải lên ngay bây giờ hoặc cung cấp sau qua Cổng thông tin khách hàng.",
      passportUploaded: "Đã tải lên trang hộ chiếu: {name}",
      passportMissing: "Trang thông tin hộ chiếu — chưa tải lên",
      passportUpload: "Tải lên trang hộ chiếu",
      passportReplace: "Thay trang hộ chiếu",
      uploading: "Đang tải lên… {p}%",
      uploadFailed: "Tải lên không thành công. Vui lòng thử lại với tệp JPEG, PNG hoặc PDF.",
      certTitle: "Cam kết và đồng ý",
      certIntro: "Khi ký, quý khách xác nhận nội dung cam kết và đồng ý in trên mẫu đơn chính thức: thông tin quý khách cung cấp là đúng sự thật và đầy đủ, giấy tờ là thật, và quý khách đồng ý để Cục Di trú và FIS sử dụng dữ liệu cá nhân của quý khách cho hồ sơ này.",
      certSworn: "Đây là hồ sơ có tuyên thệ. Chữ ký điện tử xác nhận câu trả lời của quý khách; việc tuyên thệ hoặc xác nhận chính thức sẽ do FIS sắp xếp riêng trước khi nộp — không ảnh hưởng đến việc quý khách gửi hồ sơ bây giờ.",
      consentBox: "Tôi đã đọc và đồng ý với nội dung cam kết và đồng ý.",
      printedName: "Họ tên đầy đủ của quý khách, in bên dưới chữ ký",
      signHere: "Ký vào khung bằng chuột, bàn di chuột hoặc ngón tay",
      clearPad: "Xóa",
      signNow: "Ký",
      signAgain: "Ký lại",
      withdrawSig: "Xóa chữ ký",
      signInPerson: "Tôi muốn ký trực tiếp trên mẫu đơn in tại FIS",
      signedAt: "Đã ký điện tử ({date})",
      signedInPerson: "Quý khách sẽ ký trực tiếp trên mẫu đơn in tại FIS.",
      orgLine: "Người đại diện được ủy quyền (do FIS điền): FOREIGN IMMIGRATION SERVICES",
      signatureNeeded: "Vui lòng xác nhận cam kết và ký — hoặc chọn ký trực tiếp — trước khi nộp.",
      emptySignature: "Vui lòng ký vào khung trước.",
      signingFailed: "Không lưu được chữ ký. Vui lòng thử lại.",
      petitionerTitle: "Chữ ký của người bảo lãnh",
      petitionerExplain: "Chỉ người bảo lãnh mới được tự ký tại đây. Nếu người bảo lãnh không có mặt, vui lòng bỏ trống — FIS sẽ gửi cho người bảo lãnh một liên kết ký an toàn, và quý khách vẫn có thể gửi hồ sơ.",
      petitionerName: "Họ tên đầy đủ của người bảo lãnh",
      petitionerDeclare: "Tôi là người bảo lãnh có tên trên mẫu đơn này và tôi tự mình ký.",
      submitProblems: "Chưa thể nộp mẫu đơn:",
      notApplicableRow: "Không áp dụng",
      rowFlagHead: "Toàn bộ mục {n}:",
      additionalDocsTitle: "Các giấy tờ bổ sung khác",
      additionalDocsNote: "Các giấy tờ khác, quý khách có thể tải lên những gì hiện có và cung cấp phần còn lại sau."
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
    noIssues: "No field issues on the form — signatures, documents and other requirements are listed under Readiness",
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
    if (String(month || "").trim() && !m) return "monthFormat"; // same as engine/lib/dates.js
    if (!d || !m || !y) return null;
    var mi = MONTH_CODES.indexOf(m);
    var dt = new Date(Date.UTC(+y, mi, +d));
    if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== mi || dt.getUTCDate() !== +d) return "invalidDate";
    if (+y < 1900) return "yearFormat";
    if (noFuture && dt.getTime() > Date.now()) return "dateInFuture";
    return null;
  }

  // The printed form of a value (upper case unless the field preserves
  // case, e.g. an e-mail address).
  function printed(field, text) {
    var t = String(text === undefined || text === null ? "" : text);
    return field.textCase === "preserve" ? t : t.toUpperCase();
  }
  // Same rule as the final approval guard: the shared fitting rules
  // (char-fit.js) decide what cannot be printed legibly.
  function fitOf(field, text) {
    var CF = charFit();
    if (field.kind === "line") return CF.fitLine(printed(field, text), field.rect.wPt, field.rect.hPt);
    return CF.fitGrid(printed(field, text), field.colsPt, field.rect.hPt, field.fitPolicy || "strict");
  }
  function overflowCount(field, text) {
    if (field.kind !== "charBox" && field.kind !== "line") return 0;
    if (text === undefined || text === null || text === "") return 0;
    var fit = fitOf(field, text);
    if (field.kind === "line") return fit.fits ? 0 : 1;
    return fit.overflow;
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
    ".fif-char[data-sel=true],.fif-slot[data-sel=true]{background:rgba(47,93,138,.28)}",
    ".fif-char[data-paired=true]{justify-content:stretch}",
    ".fif-rowflag{flex-basis:100%;border:1px solid var(--fif-line,#cfd6cf);border-left:3px solid var(--fif-green);border-radius:6px;padding:6px 8px;margin:2px 0 4px;background:#f6faf7}",
    ".fif-rowflag-head{font-size:12px;font-weight:700;color:var(--fif-green);margin-bottom:2px}",
    ".fif-handles{border:1px solid #cfe3d6;background:#f3faf5;border-radius:8px;padding:10px 14px;margin:8px 0;color:#14361f}",
    ".fif-handles ul{margin:6px 0 4px 18px;padding:0}",
    ".fif-handles li{margin:2px 0}",
    ".fif-sheet-text{display:block;width:100%;box-sizing:border-box;resize:none;overflow-y:auto;font:inherit;font-size:16px;line-height:1.35;padding:10px 12px;border:1px solid #9aa59c;border-radius:8px;min-height:44px;word-break:break-word}",
    ".fif-fixed{position:absolute;pointer-events:none;box-shadow:inset 0 -2px 0 rgba(13,61,37,.35)}",
    ".fif-fixed-line{position:absolute;left:0;right:0;text-align:center;white-space:nowrap;line-height:1;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;color:var(--fif-ink)}",
    ".fif-slot{flex:0 0 50%;width:50%;height:100%;display:flex;align-items:center;justify-content:center}",
    ".fif-caret{position:absolute;top:12%;bottom:12%;width:2px;margin-left:-1px;background:var(--fif-green);pointer-events:none;animation:fif-blink 1.05s steps(1) infinite}",
    "@keyframes fif-blink{50%{opacity:0}}",
    ".fif-field[data-kind=charBox][data-editable=true]{cursor:text;user-select:none;-webkit-user-select:none}",
    ".fif-input.fif-input--line{opacity:1;color:var(--fif-ink);caret-color:var(--fif-green);background:transparent;outline:none;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;padding:0 0 0 calc(var(--s) * 3px);line-height:1}",
    ".fif-input.fif-input--line[data-upper=true]{text-transform:uppercase}",
    ".fif-input.fif-input--line::selection{background:rgba(47,93,138,.3)}",
    ".fif-field[data-assist=true]{outline:2px dashed var(--fif-blue);outline-offset:1px;background:rgba(47,93,138,.08)}",
    ".fif-field[data-assist=true]::before{content:'';position:absolute;left:-1px;top:-1px;border-style:solid;border-width:7px 7px 0 0;border-color:var(--fif-blue) transparent transparent transparent;pointer-events:none}",
    ".fif-field[data-na=true],.fif-field[data-rowna=true]{background:repeating-linear-gradient(45deg,rgba(107,107,107,.12) 0 4px,transparent 4px 8px)}",
    ".fif-field[data-owner=staff][data-fis=true]{background:repeating-linear-gradient(135deg,rgba(13,61,37,.07) 0 5px,transparent 5px 10px);box-shadow:inset 0 0 0 1px rgba(13,61,37,.35)}",
    ".fif-legend-line{font-size:.8rem;color:#4d524d;margin:-4px 0 8px}",
    ".fif-side{display:none;position:relative;flex:0 0 330px;align-self:stretch}",
    ".fif[data-side=true] .fif-side{display:block}",
    ".fif-side .fif-pop{position:absolute;left:0;width:100%}",
    ".fif-intro{background:var(--fif-cream);border-left:4px solid var(--fif-gold);border-radius:4px;padding:8px 12px;margin:0 0 10px;font-size:.92rem}",
    ".fif-extras{display:grid;gap:8px;margin-top:12px;max-width:720px}",
    ".fif-extras>strong{color:var(--fif-green)}",
    ".fif-q{display:grid;gap:4px}",
    ".fif-q>label{font-weight:600}",
    ".fif-q input[type=text],.fif-q select,.fif-q textarea{font:inherit;font-size:16px;padding:7px 10px;border:1px solid #c9c1b1;border-radius:4px;min-height:42px;background:#fff;width:100%;max-width:520px}",
    ".fif-rows{display:grid;gap:8px}",
    ".fif-rowcard{border:1px solid #e3ddd0;border-radius:6px;padding:8px 10px;display:grid;gap:6px;background:#fff}",
    ".fif-rowcard-head{display:flex;justify-content:space-between;align-items:center;font-weight:600;color:var(--fif-green)}",
    ".fif-rowgrid{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end}",
    ".fif-rowgrid label{display:grid;gap:2px;font-size:.82rem;flex:1 1 130px}",
    ".fif-rowgrid input,.fif-rowgrid select{font:inherit;font-size:16px;padding:6px 8px;border:1px solid #c9c1b1;border-radius:4px;min-height:40px;background:#fff;width:100%}",
    ".fif-cert{margin-top:12px;border:1px solid #d8cdb5;border-top:3px solid var(--fif-gold);border-radius:6px;padding:12px 14px;background:#fff;display:grid;gap:8px;max-width:760px}",
    ".fif-cert h3,.fif-cert h4{margin:0;color:var(--fif-green)}",
    ".fif-cert .fif-check-row{display:flex;gap:8px;align-items:flex-start}",
    ".fif-cert .fif-check-row input{width:20px;height:20px;margin:2px 0 0;flex:none}",
    ".fif-pad{width:100%;max-width:520px;height:150px;border:2px dashed #b8ad97;border-radius:6px;background:#fffdf8;touch-action:none;cursor:crosshair;display:block}",
    ".fif-sigimg{max-width:280px;max-height:90px;border-bottom:1px solid #333;display:block;background:#fff}",
    ".fif-passport{margin-top:10px;border:1px solid #e3ddd0;border-radius:6px;padding:10px 12px;background:#fff;display:grid;gap:6px;max-width:760px}",
    ".fif-passport[data-ok=false]{border-color:#efc6c3;background:#fff8f7}",
    ".fif-q[data-missing=true] select,.fif-q[data-missing=true] input,.fif-rowgrid label[data-missing=true] input,.fif-rowgrid label[data-missing=true] select{border-color:var(--fif-red);box-shadow:0 0 0 1px var(--fif-red)}",
    ".fif-tasks{margin:0 0 10px;border:1px solid #cfdccf;background:#f3f8f3;border-radius:6px;padding:8px 12px;font-size:.86rem}",
    ".fif-tasks ul{margin:4px 0 0;padding-left:18px}",
    ".fif-staff-evidence{margin-top:12px;border:1px solid #e3ddd0;border-radius:6px;padding:10px 12px;background:#fff;display:grid;gap:8px;font-size:.88rem}",
    ".fif-char[data-auto=true]{color:#7a7a7a}",
    ".fif-free{position:absolute;left:0;right:0;white-space:nowrap;overflow:hidden;font-family:Helvetica,Arial,'Liberation Sans',sans-serif;color:var(--fif-ink);pointer-events:none}",
    ".fif-check{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:Helvetica,Arial,sans-serif;font-weight:700;color:var(--fif-ink);pointer-events:none}",
    ".fif-over{position:absolute;top:50%;transform:translateY(-50%);left:calc(100% + 2px);background:var(--fif-red);color:#fff;font-size:11px;font-weight:700;border-radius:8px;padding:1px 5px;white-space:nowrap;pointer-events:none;z-index:2}",
    ".fif-badge{display:none}",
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
    ".fif-issues{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 10px;font-size:.84rem;background:#fff;border:1px solid #e3ddd0;border-radius:4px;padding:6px 8px;box-shadow:0 2px 6px rgba(0,0,0,.05)}",
    ".fif-issues strong{color:var(--fif-green);margin-right:4px}",
    ".fif-issue{font:inherit;font-size:.8rem;border-radius:999px;padding:2px 10px;min-height:28px;cursor:pointer;border:1px solid #e0b860;background:#fff7e3;color:#5a4100}",
    ".fif-issue[data-severity=info]{border-color:#cfcfcf;background:#f4f4f4;color:#4d524d}",
    ".fif-issue[data-severity=assist]{border-color:#9db4cc;background:#eaf1f8;color:#1f3f60}",
    ".fif-issue:focus-visible{outline:3px solid var(--fif-gold);outline-offset:1px}",
    // staff action bar: in the page flow below the document (never over
    // it); pinned to the bottom only while there are unsaved changes, and
    // then only the save row
    ".fif-sticky[data-unsaved=true]{position:sticky;bottom:0}",
    ".fif-sticky[data-unsaved=true] form,.fif-sticky[data-unsaved=true] [data-fif-filing-outstanding],.fif-sticky[data-unsaved=true] [data-fif-approve-why]{display:none}",
    ".fif-sticky{position:static;z-index:8;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;background:#fff;border-top:1px solid #e3ddd0;box-shadow:0 -4px 12px rgba(0,0,0,.06);padding:10px 4px;margin-top:10px}",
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
  // Certification, consent and electronic signatures -- shared by the
  // interactive form's review step and the classic questionnaire.
  //   cfg.signing   { signatories:[{role, optional, printedNameFrom}], sworn, organisationName }
  //   cfg.api       { list(): Promise<sigs>, sign(body): Promise<sigs>, withdraw(role): Promise }
  //   cfg.getAnswers(), cfg.lang, cfg.editable, cfg.onChange()
  // Every signing act is sent to the server, which checks consent, role,
  // the petitioner's own declaration and binds the signature to the
  // current answers; nothing is ever signed automatically.
  // ---------------------------------------------------------------------
  var certCache = {};
  function mountCertification(host, cfg) {
    injectStyles();
    var lang = LANGS.indexOf(cfg.lang) !== -1 ? cfg.lang : "en";
    var S = Object.assign({}, STRINGS.en, STRINGS[lang]);
    var key = cfg.cacheKey || "default";
    var st = certCache[key] || (certCache[key] = { sigs: null, loading: false, draft: {} });
    if (!st.draft) st.draft = {};
    // in-progress input survives a re-render of the review (e.g. when the
    // passport upload finishes): consent, declaration, name and strokes
    function draftFor(role) { return st.draft[role] || (st.draft[role] = { consent: false, declare: false, name: null, ink: null }); }
    var box = el("div", { class: "fif-cert", "data-fif-cert": "" });
    host.innerHTML = "";
    host.appendChild(box);
    function nameFor(sig) {
      var a = cfg.getAnswers() || {};
      return (sig.printedNameFrom || []).map(function (k) { return String(a[k] || "").trim(); }).filter(function (v) { return v && !/^n\/?a$/i.test(v); }).join(" ").toUpperCase();
    }
    function load() {
      if (st.loading) return;
      st.loading = true;
      Promise.resolve(cfg.api.list()).then(function (sigs) { st.sigs = sigs || []; st.loading = false; draw(); if (cfg.onChange) cfg.onChange(); }, function () { st.sigs = st.sigs || []; st.loading = false; draw(); });
    }
    function activeFor(role) { return (st.sigs || []).filter(function (x) { return x.role === role; })[0] || null; }
    function fmtDate(v) { try { var d = new Date(String(v).replace(" ", "T") + "Z"); return d.toLocaleString(lang); } catch (e) { return String(v); } }
    function pad(draft) {
      var canvas = el("canvas", { class: "fif-pad", "data-fif-pad": "", "aria-label": S.signHere, role: "img" });
      var ctx = null, drawing = false, ink = false, last = null, bounds = null;
      function size() {
        var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        if (!r.width) return;
        canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
        ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
        ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#111";
      }
      function keep() { if (draft && ink) { try { draft.ink = { url: canvas.toDataURL("image/png"), bounds: bounds, w: canvas.width, h: canvas.height }; } catch (e) { /* ignore */ } } }
      var pendingUrl = null;
      function restore() {
        if (!draft || !draft.ink || !ctx) return;
        if (canvas.width !== draft.ink.w || canvas.height !== draft.ink.h) { draft.ink = null; return; } // layout changed: start again
        // the strokes count at once (Sign works immediately); they are
        // painted back as soon as the image has decoded
        ink = true; bounds = draft.ink.bounds; pendingUrl = draft.ink.url;
        var img = new Image();
        img.onload = function () {
          ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(img, 0, 0); ctx.restore();
          pendingUrl = null;
        };
        img.src = draft.ink.url;
      }
      function pos(ev) { var r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
      function grow(p) { if (!bounds) bounds = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }; else { bounds.x0 = Math.min(bounds.x0, p.x); bounds.y0 = Math.min(bounds.y0, p.y); bounds.x1 = Math.max(bounds.x1, p.x); bounds.y1 = Math.max(bounds.y1, p.y); } }
      canvas.addEventListener("pointerdown", function (ev) {
        if (!ctx) size();
        drawing = true; last = pos(ev); grow(last);
        try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        ctx.beginPath(); ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2); ctx.fillStyle = "#111"; ctx.fill();
        ev.preventDefault();
      });
      canvas.addEventListener("pointermove", function (ev) {
        if (!drawing) return;
        var p = pos(ev); grow(p);
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        last = p; ink = true; ev.preventDefault();
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { canvas.addEventListener(n, function () { if (drawing) keep(); drawing = false; }); });
      return {
        el: canvas,
        init: function () { size(); restore(); },
        clear: function () { if (!ctx) size(); ctx.clearRect(0, 0, canvas.width, canvas.height); ink = false; bounds = null; pendingUrl = null; if (draft) draft.ink = null; },
        hasInk: function () { return ink; },
        // the drawn strokes only, cropped (transparent background)
        toPng: function () {
          if (pendingUrl) return pendingUrl; // restored strokes not painted yet: the saved image itself
          var dpr = window.devicePixelRatio || 1, padPx = 6;
          var b = bounds || { x0: 0, y0: 0, x1: canvas.width / dpr, y1: canvas.height / dpr };
          var x = Math.max(0, (b.x0 - padPx) * dpr), y = Math.max(0, (b.y0 - padPx) * dpr);
          var w = Math.min(canvas.width - x, (b.x1 - b.x0 + 2 * padPx) * dpr), h = Math.min(canvas.height - y, (b.y1 - b.y0 + 2 * padPx) * dpr);
          var out = document.createElement("canvas");
          out.width = Math.max(1, Math.round(w)); out.height = Math.max(1, Math.round(h));
          out.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height);
          return out.toDataURL("image/png");
        }
      };
    }
    function signatoryBlock(sig) {
      var wrap = el("div", { class: "fif-q", "data-fif-signatory": sig.role });
      var petitioner = sig.role === "petitioner";
      if (petitioner) wrap.appendChild(el("h4", { text: S.petitionerTitle }));
      if (petitioner && !cfg.petitionerPage) wrap.appendChild(el("div", { class: "fif-msg fif-msg--info", text: S.petitionerExplain }));
      var cur = activeFor(sig.role);
      if (cur) {
        wrap.appendChild(el("div", { class: "fif-msg", "data-fif-signed": cur.method, text: cur.method === "in_person" ? S.signedInPerson : fmt(S.signedAt, { date: fmtDate(cur.signedAt) }) }));
        if (cur.method === "electronic" && cur.imagePngBase64) wrap.appendChild(el("img", { class: "fif-sigimg", alt: cur.signerName, src: "data:image/png;base64," + cur.imagePngBase64 }));
        wrap.appendChild(el("div", { class: "fif-msg", text: cur.signerName }));
        if (cfg.editable) wrap.appendChild(el("div", { class: "fif-row" }, [
          el("button", { type: "button", class: "fif-mini", "data-fif-sig-withdraw": sig.role, text: S.withdrawSig, onclick: function () {
            Promise.resolve(cfg.api.withdraw(sig.role)).then(function () { st.sigs = (st.sigs || []).filter(function (x) { return x.role !== sig.role; }); draw(); if (cfg.onChange) cfg.onChange(); });
          } })
        ]));
        return wrap;
      }
      if (!cfg.editable) { wrap.appendChild(el("div", { class: "fif-msg fif-msg--warn", text: S.signatureNeeded })); return wrap; }
      var dr = draftFor(sig.role);
      var consent = el("input", { type: "checkbox", "data-fif-consent": sig.role });
      consent.checked = dr.consent;
      consent.addEventListener("change", function () { dr.consent = consent.checked; });
      var declare = petitioner ? el("input", { type: "checkbox", "data-fif-declare": sig.role }) : null;
      if (declare) { declare.checked = dr.declare; declare.addEventListener("change", function () { dr.declare = declare.checked; }); }
      var nameInp = el("input", { type: "text", "data-fif-signer-name": sig.role, autocomplete: "name", autocapitalize: "characters", spellcheck: "false" });
      // the form already names this signatory: the signature is given in
      // that name (to change it, correct the name on the form)
      var formName = nameFor(sig);
      nameInp.value = formName || (dr.name !== null ? dr.name : "");
      if (formName) { nameInp.readOnly = true; nameInp.setAttribute("data-fif-signer-name-locked", ""); }
      nameInp.addEventListener("input", function () { dr.name = nameInp.value; });
      wrap.appendChild(el("label", { class: "fif-check-row" }, [consent, el("span", { text: S.consentBox })]));
      if (declare) wrap.appendChild(el("label", { class: "fif-check-row" }, [declare, el("span", { text: S.petitionerDeclare })]));
      wrap.appendChild(el("label", { text: petitioner ? S.petitionerName : S.printedName }));
      wrap.appendChild(nameInp);
      wrap.appendChild(el("div", { class: "fif-msg fif-msg--info", text: S.signHere }));
      var p = pad(dr);
      wrap.appendChild(p.el);
      var msg = el("div", { class: "fif-msg fif-msg--err", role: "alert" });
      var send = function (method) {
        msg.textContent = "";
        if (!consent.checked || (declare && !declare.checked)) { msg.textContent = S.signatureNeeded; return; }
        if (!nameInp.value.trim()) { nameInp.focus(); msg.textContent = S.signatureNeeded; return; }
        if (method === "electronic" && !p.hasInk()) { msg.textContent = S.emptySignature; return; }
        var body = { role: sig.role, method: method, signerName: nameInp.value.trim(), consent: true };
        if (declare) body.declaration = true;
        if (method === "electronic") body.imagePng = p.toPng();
        // the answers being signed are saved first, so the signature is bound
        // to exactly what will be submitted
        Promise.resolve(cfg.beforeSign ? cfg.beforeSign() : null)
          .then(function () { return cfg.api.sign(body); })
          .then(function (sigs) { st.sigs = sigs; st.draft[sig.role] = null; draw(); if (cfg.onChange) cfg.onChange(); }, function (err) { msg.textContent = (err && err.message) || S.signingFailed; });
      };
      var btns = el("div", { class: "fif-row" }, [
        el("button", { type: "button", class: "fif-mini", "data-fif-pad-clear": sig.role, text: S.clearPad, onclick: function () { p.clear(); } }),
        el("button", { type: "button", class: "fif-mini fif-mini--solid", "data-fif-sign": sig.role, text: S.signNow, onclick: function () { send("electronic"); } })
      ]);
      if (!petitioner) btns.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-sign-in-person": "", text: S.signInPerson, onclick: function () { send("in_person"); } }));
      wrap.appendChild(btns);
      wrap.appendChild(msg);
      requestAnimationFrame(function () { p.init(); });
      return wrap;
    }
    function draw() {
      box.innerHTML = "";
      box.appendChild(el("h3", { text: S.certTitle }));
      box.appendChild(el("p", { class: "fif-msg", text: S.certIntro }));
      if (cfg.signing.sworn) box.appendChild(el("p", { class: "fif-msg", style: "font-weight:600", text: S.certSworn }));
      if (cfg.signing.organisationName) box.appendChild(el("p", { class: "fif-msg fif-msg--info", text: S.orgLine }));
      if (st.sigs === null) { box.appendChild(el("p", { class: "fif-msg", text: "…" })); return; }
      cfg.signing.signatories.forEach(function (sig) { box.appendChild(signatoryBlock(sig)); });
    }
    draw();
    if (st.sigs === null) load();
    return {
      isComplete: function () { return !!activeFor("applicant"); },
      has: function (role) { return !!activeFor(role); },
      method: function (role) { var a = activeFor(role); return a ? a.method : null; },
      refresh: function () { st.sigs = null; draw(); load(); }
    };
  }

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
        } else if (f.owner === "staff" && f.source.type === "checkboxOption") {
          // a staff-owned choice (e.g. Method of Application): one entry
          var gid = "g:" + f.source.dataKey;
          if (seen[gid]) return;
          seen[gid] = true;
          out.push({ id: gid, question: null, choice: f.source.dataKey, choiceLabel: String(f.source.dataKey).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, function (c) { return c.toUpperCase(); }), fields: L.fields.filter(function (x) { return x.owner === "staff" && x.source.type === "checkboxOption" && x.source.dataKey === f.source.dataKey; }) });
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
      // assistance is requested for THIS cell only ("trips[1].departureFlight"),
      // never for the whole group (that was the Travel Records defect)
      var q = { id: group.id + "." + (src.index + 1) + "." + src.subKey, type: sub.type || "text", dataKey: null, labels: labels, required: sub.required !== false, datePart: sub.datePart || null, options: sub.options, unsureKey: group.groupDataKey + "[" + src.index + "]." + src.subKey };
      return { id: "r:" + f.key, question: q, fields: [f], repeat: { dataKey: src.dataKey, index: src.index, subKey: src.subKey }, group: group, sub: sub };
    }
    var sections = L.sections.map(function (s, i) {
      var t = s.labels ? tr(s.labels, "section:" + s.id) : { text: fmt(S.sectionOf, { n: i + 1, total: L.sections.length }), pending: false };
      return { id: s.id, title: t.text, titlePending: t.pending, fieldKeys: s.fieldKeys, entries: entriesForSection(s), intro: s.intro || null, extras: (s.extras || []).map(function (id) { return questionsById[id]; }).filter(Boolean) };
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
    function isUnsureQ(q) { return !!(q && (listHas("__unsureFields", questionKey(q)) || legacyGroupUnsure(q)) && !state.resolvePending[questionKey(q)]); }
    // classic questionnaire (and older drafts): one request for a whole group
    function legacyGroupUnsure(q) { return !!(q && q.unsureKey && /\[\d+\]\./.test(q.unsureKey) && listHas("__unsureFields", q.unsureKey.split("[")[0])); }
    // A date is one logical answer: asking FIS for help with it covers its
    // day, month and year together (and nothing else).
    function unsureKeysFor(e) {
      if (!e.question || !e.question.datePart) return [questionKey(e.question)];
      if (e.repeat) {
        var prefix = e.sub.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "");
        return (e.group.subQuestions || []).filter(function (x) { return x.datePart && x.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") === prefix; })
          .map(function (x) { return e.repeat.dataKey + "[" + e.repeat.index + "]." + x.dataKey; });
      }
      var g = dateGroupOf(e.question);
      return ["day", "month", "year"].filter(function (k) { return g.parts[k]; }).map(function (k) { return g.parts[k].dataKey; });
    }
    // Row-level "not applicable" (e.g. 2014-13-006: not yet departed)
    function rowFlagsFor(e) { return (e && e.repeat && e.group && e.group.rowNotApplicable) || []; }
    function rowFlagOn(e, flag) { var it = repeatItems(e)[e.repeat.index]; return !!(it && it[flag.key] === true); }
    function rowNotApplicable(e) {
      return rowFlagsFor(e).some(function (fl) { return rowFlagOn(e, fl) && fl.subKeys.indexOf(e.repeat.subKey) !== -1; });
    }
    function setRowFlag(e, flag, on) {
      var items = repeatItems(e).map(function (x) { return Object.assign({}, x); });
      while (items.length <= e.repeat.index) items.push({});
      if (on) items[e.repeat.index][flag.key] = true; else delete items[e.repeat.index][flag.key];
      state.answers[e.repeat.dataKey] = items;
      if (on) flag.subKeys.forEach(function (k) { listSet("__unsureFields", e.repeat.dataKey + "[" + e.repeat.index + "]." + k, false); });
      if (mode === "staff") state.dirtyGroups[e.repeat.dataKey] = true;
      afterChange(e);
    }
    function naEligible(e) { return !!(NA && e && e.question && NA.dataKeys.indexOf(e.question.dataKey) !== -1); }
    function isNA(e) { return naEligible(e) && listHas("__notApplicableFields", e.question.dataKey) && isBlank(state.answers[e.question.dataKey]); }

    function entryLabel(e) {
      if (e.question) return tr(e.question.labels, "question:" + e.question.id);
      return { text: e.choice ? e.choiceLabel : e.fields[0].label, pending: false };
    }
    function entryOfficial(e) { return e.question ? e.question.labels.en : e.choice ? e.choiceLabel : e.fields[0].label; }
    function entryHint(e) {
      var f = e.fields[0];
      var parts = [];
      if (f.hint) parts.push(tr(f.hint, "hint:" + f.key).text);
      if (e.question && e.question.datePart) parts.push(S[e.question.datePart + "Format"]);
      // describes what really happens to THIS field (char-fit.js policies)
      else if (f.kind === "charBox" && !(e.question && e.question.type === "select")) parts.push(fmt(f.fitPolicy === "adaptive" ? S.boxesHintAdaptive : S.boxesHint, { n: f.nBoxes }));
      else if (f.kind === "line") parts.push(S.lineHint);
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
        return !!opts.canEditStaff && (f.source.type === "direct" || f.source.type === "checkboxOption" || (f.source.type === "conditionalFallback" && !!data()[f.source.gateDataKey]) || (f.source.type === "wrappedLine" && data()[f.source.dataKey] == null));
      }
      if (!opts.canEditCustomer || !e.question) return false;
      if (e.repeat) return true;
      if (["text", "date", "select"].indexOf(e.question.type) === -1) return false;
      return f.source.type === "direct" || f.source.type === "checkboxOption";
    }
    function writeKey(e) { return e.question ? e.question.dataKey : e.choice ? e.choice : e.fields[0].key; }
    function repeatItems(e) { var v = state.answers[e.repeat.dataKey]; return Array.isArray(v) ? v : []; }
    function readValue(e) {
      if (e.repeat) { var it = repeatItems(e)[e.repeat.index]; var rv = it ? it[e.repeat.subKey] : undefined; return rv === undefined || rv === null ? "" : rv; }
      if (e.question) { var v = state.answers[e.question.dataKey]; return v === undefined || v === null ? "" : v; }
      var sv = state.staffAnswers[writeKey(e)];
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
      if (mode === "customer") { renderIntro(); scheduleSave(); } else { renderIssues(); renderStaffBar(); }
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
      unsureKeysFor(e).forEach(function (k) { listSet("__unsureFields", k, on); });
      // cancelling also cancels an older whole-group request for this row
      if (!on && e.repeat) listSet("__unsureFields", e.repeat.dataKey, false);
      if (on && naEligible(e)) listSet("__notApplicableFields", e.question.dataKey, false);
      afterChange(e);
      if (e.question.datePart) allEntries().forEach(function (x) { if (x !== e && x.question && x.question.datePart) x.fields.forEach(renderField); });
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
    function entryApplicable(e) { return !e.question || (isGateSatisfied(e.question.showIf, state.answers) && !rowNotApplicable(e)); }
    // same rule as the server (questionnaire-answers.js rowHasValue): a row
    // is started when any of its text columns has a value
    function rowHasValue(item) { return !!item && Object.keys(item).some(function (k) { return typeof item[k] === "string" && !isBlank(item[k]); }); }
    function entryMissing(e) {
      if (e.repeat) {
        // A started row must be complete; a required group needs one row.
        if (!e.question.required || isUnsureQ(e.question) || rowNotApplicable(e)) return false;
        if (e.group.showIf && !isGateSatisfied(e.group.showIf, state.answers)) return false;
        var items = repeatItems(e);
        var item = items[e.repeat.index];
        if (!isBlank(item && item[e.repeat.subKey])) return false;
        if (rowHasValue(item)) return true;
        return e.group.required !== false && e.repeat.index === 0 && !items.some(rowHasValue);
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
      var key = writeKey(e);
      var req = (L.staffFieldRequirements || {})[key];
      if (req && req.required === false) return false;
      if (req && req.requiredIf && state.answers[req.requiredIf.customerAnswerKey] !== req.requiredIf.equals) return false;
      return isBlank(state.staffAnswers[key]);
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
    var introEl = el("div", { class: "fif-intro", "data-fif-intro": "", hidden: true });
    var legendEl = el("p", { class: "fif-legend-line", "data-fif-legend": "", hidden: true });
    var trStrip = el("div", { class: "fif-trstrip", "data-fif-trstrip": "", "aria-live": "polite" });
    var docRow = el("div", { class: "fif-docrow" });
    var rail = el("div", { class: "fif-rail", "data-fif-rail": "", "aria-hidden": "true" });
    docRow.appendChild(viewport);
    docRow.appendChild(rail);
    var sideEl = el("div", { class: "fif-side", "data-fif-side": "" });
    docRow.appendChild(sideEl);
    rootEl.appendChild(introEl);
    rootEl.appendChild(legendEl);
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
    // FIS's own fixed text (agent/representative consent blank): printed on
    // every copy, read-only here, laid out exactly as the PDF prints it
    (L.fixedTexts || []).forEach(function (t) {
      var fx = el("div", { class: "fif-fixed", "data-fif-fixed": t.owner, title: S.fisCompletes, style: "left:" + pct(t.rect.xPt, CW) + ";top:" + pct(t.rect.yPt, CH) + ";width:" + pct(t.rect.wPt, CW) + ";height:" + pct(t.rect.hPt, CH) });
      t.lines.forEach(function (line, i) {
        var up = (t.liftPt === undefined ? 1.5 : t.liftPt) + (t.lines.length - 1 - i) * t.lineGapPt;
        // condensed type (as printed): narrower letters, same height
        var sq = t.hScale && t.hScale < 1 ? ";transform:scaleX(" + t.hScale + ");transform-origin:50% 100%" : "";
        fx.appendChild(el("span", { class: "fif-fixed-line", style: "bottom:" + pct(up, t.rect.hPt) + ";font-size:calc(var(--s) * " + t.sizePt.toFixed(2) + "px)" + sq, text: line }));
      });
      layer.appendChild(fx);
    });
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
      if (f.owner === "staff" && f.source.type === "checkboxOption" && entryById["g:" + f.source.dataKey]) return entryById["g:" + f.source.dataKey];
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
            onclick: function () { setActive(e); setValue(e, String(readValue(e)) === String(f.source.value) ? "" : f.source.value); },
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
          var isLine = f.kind === "line";
          var isMail = /mail/i.test(f.key + " " + f.label);
          var numeric = e.question && (e.question.datePart === "day" || e.question.datePart === "year");
          var inp = el("input", {
            type: "text", class: "fif-input" + (isFree ? " fif-input--free" : "") + (isLine ? " fif-input--line" : ""), "data-fif-input": f.key,
            "aria-label": label, autocomplete: "off", spellcheck: "false", translate: "no",
            autocapitalize: isMail ? "off" : isFree ? "sentences" : "characters",
            inputmode: numeric ? "numeric" : isMail ? "email" : null,
            "data-upper": isLine && f.textCase !== "preserve" ? "true" : null,
            maxlength: e.question && e.question.datePart === "day" ? "2" : e.question && e.question.datePart === "year" ? "4" : null,
            style: isFree ? "font-size:calc(var(--s) * 11px)" : null
          });
          inp.addEventListener("focus", function () { setActive(e); showCaret(f, true); });
          inp.addEventListener("blur", function () { showCaret(f, false); padDay(e, inp); if (mode === "staff") renderField(f); });
          inp.addEventListener("input", function () {
            var v = inp.value;
            if (numeric) { var digits = v.replace(/\D/g, ""); if (digits !== v) inp.value = v = digits; }
            setValue(e, v);
            drawCaret(f);
          });
          ["keyup", "click", "select"].forEach(function (ev) { inp.addEventListener(ev, function () { drawCaret(f); }); });
          inp.addEventListener("keydown", function (ev) { navKey(ev, e); });
          box.appendChild(inp);
          if (f.kind === "charBox") wireGridEditing(f, box, inp);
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
        var text = v && v.text !== undefined ? printed(f, v.text) : "";
        var auto = f.source.type === "conditionalFallback" && !data()[f.source.gateDataKey];
        if (na && isBlank(text)) { text = NA.value; auto = true; }
        // the same placement and size the PDF engine will use (char-fit.js)
        var fit = fitOf(f, text);
        rec.fit = fit; rec.text = text;
        var cellAt = {};
        fit.cells.forEach(function (c) { cellAt[c.box] = c; });
        for (var i = 0; i < f.nBoxes; i++) {
          var c = cellAt[i];
          var left = f.colsPt[i] - f.colsPt[0], w = f.colsPt[i + 1] - f.colsPt[i];
          var paired = fit.mode === "paired" && c;
          var span = el("span", { class: "fif-char", "data-i": String(i), "data-start": c ? String(c.start) : null, "data-end": c ? String(c.end) : null, "data-auto": auto ? "true" : null, "data-paired": paired ? "true" : null, style: "left:" + pct(left, f.rect.wPt) + ";width:" + pct(w, f.rect.wPt) + ";font-size:calc(var(--s) * " + fit.sizePt.toFixed(2) + "px)", text: !paired && c && c.text.trim() ? c.text : "" });
          // two equal slots per box along the whole line (char-fit.js
          // "paired"): each character centred in its own half
          if (paired) c.glyphs.forEach(function (g) { span.appendChild(el("span", { class: "fif-slot", "data-start": String(g.start), text: g.text.trim() ? g.text : "" })); });
          ink.appendChild(span);
        }
        if (fit.overflow) ink.appendChild(el("span", { class: "fif-over", "data-fif-overflow": f.key, text: "+" + fit.overflow }));
        if (rec.caretShown) drawCaret(f);
      } else if (f.kind === "line") {
        var lt = v && v.text !== undefined ? String(v.text) : "";
        var lfit = fitOf(f, lt);
        rec.fit = lfit;
        var lin = rec.box.querySelector("input.fif-input--line");
        if (lin) lin.style.fontSize = "calc(var(--s) * " + lfit.sizePt.toFixed(2) + "px)";
        else ink.appendChild(el("div", { class: "fif-free", style: "top:0;bottom:0;display:flex;align-items:center;padding-left:calc(var(--s) * 3px);font-size:calc(var(--s) * " + lfit.sizePt.toFixed(2) + "px)", text: printed(f, lt) }));
        if (!lfit.fits && !isBlank(lt)) ink.appendChild(el("span", { class: "fif-over", "data-fif-overflow": f.key, text: "!" }));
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
      box.setAttribute("data-rowna", e && rowNotApplicable(e) ? "true" : "false");
      // delegated to FIS: an outline around the boxes (never a label over
      // the form's own text or the answer); the review lists them too
      var assist = !!(e && e.question && isUnsureQ(e.question));
      box.setAttribute("data-assist", assist ? "true" : "false");
      if (assist) box.setAttribute("title", mode === "staff" ? T.assistanceBadge : S.notSureBadge); else box.removeAttribute("title");
      if (f.owner === "staff" && mode === "customer") { box.setAttribute("data-fis", "true"); box.setAttribute("title", S.fisCompletes); }
      if (mode === "staff") {
        var dirty = e && (e.repeat ? state.dirtyGroups[e.repeat.dataKey] : e.question ? state.dirtyCustomer[e.question.dataKey] : state.dirtyStaff[f.key]);
        box.setAttribute("data-dirty", dirty ? "true" : "false");
        box.setAttribute("data-review", e && issuesFor(e).some(function (x) { return x.severity !== "info"; }) ? "true" : "false");
      }
    }

    // ---- conventional text editing on the character boxes ----
    // The answer lives in an ordinary (invisible) text input laid over the
    // boxes, so typing, Backspace / Delete anywhere, arrow keys, Home / End,
    // selection, copy, cut and paste all behave as in any text field; the
    // boxes show the caret and selection where the characters really are
    // (the same placement the PDF uses, so it also works when two
    // characters share a box). Clicking a box puts the caret there.
    function showCaret(f, on) {
      var rec = fieldEls[f.key];
      if (!rec) return;
      rec.caretShown = !!on;
      drawCaret(f);
    }
    function drawCaret(f) {
      var rec = fieldEls[f.key];
      if (!rec || f.kind !== "charBox") return;
      Array.prototype.forEach.call(rec.ink.querySelectorAll(".fif-caret"), function (n) { n.remove(); });
      Array.prototype.forEach.call(rec.ink.querySelectorAll("[data-sel]"), function (n) { n.removeAttribute("data-sel"); });
      var inp = rec.box.querySelector("input[data-fif-input]");
      if (!rec.caretShown || !inp || document.activeElement !== inp || !rec.fit) return;
      var a = Math.min(inp.selectionStart || 0, inp.selectionEnd || 0), b = Math.max(inp.selectionStart || 0, inp.selectionEnd || 0);
      if (a !== b) {
        rec.fit.cells.forEach(function (c) {
          (c.glyphs || []).forEach(function (g) {
            if (!(g.start < b && g.end > a)) return;
            var sp = rec.fit.mode === "paired" ? rec.ink.querySelector('.fif-char[data-i="' + c.box + '"] .fif-slot[data-start="' + g.start + '"]') : rec.ink.querySelector('.fif-char[data-i="' + c.box + '"]');
            if (sp) sp.setAttribute("data-sel", "true");
          });
        });
        return;
      }
      if (a > rec.text.length) a = rec.text.length;
      var x = charFit().xFromCaret(rec.fit, f.colsPt, a, rec.fit.sizePt);
      x = Math.max(1, Math.min(f.rect.wPt - 1, x));
      rec.ink.appendChild(el("span", { class: "fif-caret", "data-fif-caret": String(a), style: "left:" + pct(x, f.rect.wPt) }));
    }
    function caretIndexAt(f, inp, clientX) {
      var rec = fieldEls[f.key];
      var r = rec.box.getBoundingClientRect();
      var xPt = (clientX - r.left) * f.rect.wPt / Math.max(1, r.width);
      var fit = rec.fit || fitOf(f, inp.value);
      return Math.max(0, Math.min(inp.value.length, charFit().caretFromX(fit, f.colsPt, xPt, inp.value.length)));
    }
    function setSel(inp, anchor, focus) {
      try { inp.setSelectionRange(Math.min(anchor, focus), Math.max(anchor, focus), focus < anchor ? "backward" : "forward"); } catch (err) { /* not focusable */ }
    }
    function wireGridEditing(f, box, inp) {
      box.addEventListener("mousedown", function (ev) {
        if (ev.button !== 0 || inp.disabled) return;
        ev.preventDefault(); // the browser would put the caret at the end of the invisible text
        var idx = caretIndexAt(f, inp, ev.clientX);
        var had = document.activeElement === inp;
        inp.focus({ preventScroll: true });
        var anchor = idx;
        if (ev.shiftKey && had) anchor = inp.selectionDirection === "backward" ? inp.selectionEnd : inp.selectionStart;
        setSel(inp, anchor, idx);
        drawCaret(f);
        function move(mv) { setSel(inp, anchor, caretIndexAt(f, inp, mv.clientX)); drawCaret(f); }
        function up() { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); }
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", up);
      });
      box.addEventListener("dblclick", function () { inp.focus({ preventScroll: true }); inp.select(); drawCaret(f); });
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
    // Wide screens: the field editor sits in a column beside the form, so it
    // never covers the form's own text or answers.
    function sideMode() { return !compact && rootEl.clientWidth >= (mode === "staff" ? 1180 : 1080); }
    function layoutPaper() {
      var side = sideMode();
      if ((rootEl.getAttribute("data-side") === "true") !== side) rootEl.setAttribute("data-side", side ? "true" : "false");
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
    function renderIntro() {
      var st = currentStep();
      var intro = mode === "customer" && st.kind === "section" ? sections[st.index].intro : null;
      introEl.hidden = !intro;
      introEl.textContent = intro ? tr(intro, "intro:" + sections[st.index].id).text : "";
      var anyAssist = (state.answers.__unsureFields || []).length > 0;
      legendEl.hidden = !(mode === "customer" && anyAssist);
      legendEl.textContent = S.assistLegend;
    }
    function renderFoot() {
      if (mode !== "customer") return;
      footEl.innerHTML = "";
      summaryEl.innerHTML = "";
      renderIntro();
      var st = currentStep();
      var backBtn = el("button", { type: "button", class: "fif-btn fif-btn--ghost", "data-fif-back": "", text: S.back, disabled: state.step === 0 && !opts.onBack ? true : null, onclick: function () { if (state.step === 0) { if (opts.onBack) flushSave().then(opts.onBack); } else goToStep(state.step - 1); } });
      footEl.appendChild(backBtn);
      footEl.appendChild(footMsgEl);
      if (st.kind === "section") {
        renderExtras(st.index);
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
      if (missingExtras(si).length && sectionComplete(si)) {
        state.validateExtras = true;
        renderFoot();
        footMsgEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", text: S.sectionIncomplete }));
        var firstQ = summaryEl.querySelector('[data-missing="true"] input, [data-missing="true"] select');
        if (firstQ) firstQ.focus();
        return;
      }
      if (!sectionComplete(si)) {
        renderFootMessage();
        var first = sections[si].entries.filter(function (e) { return entryMissing(e) || entryError(e); })[0];
        if (first) focusEntry(first);
        return;
      }
      goToStep(state.step + 1);
    }

    // One control per question asked off the printed form: a yes/no, a
    // choice, text, or a repeatable list of entries (add / remove rows).
    function questionBlock(q, idPrefix, rerender) {
      var wrap = el("div", { class: "fif-q", "data-fif-q": q.id });
      var lab = tr(q.labels, "question:" + q.id);
      var id = idPrefix + q.id;
      var showErr = state.validateAll || state.validateExtras;
      if (q.type === "repeatable-group") {
        wrap.appendChild(el("label", { text: lab.text + (q.required ? "" : " (" + S.optional + ")") }));
        var rowsEl = el("div", { class: "fif-rows", "data-fif-rows": q.groupDataKey });
        var items = Array.isArray(state.answers[q.groupDataKey]) ? state.answers[q.groupDataKey] : [];
        var shown = items.length ? items : [{}];
        shown.forEach(function (item, i) {
          var card = el("div", { class: "fif-rowcard", "data-fif-row": String(i) });
          card.appendChild(el("div", { class: "fif-rowcard-head" }, [el("span", { text: fmt(S.entryN, { n: i + 1 }) }),
            el("button", { type: "button", class: "fif-mini", "data-fif-row-remove": String(i), text: S.removeRow, onclick: function () {
              var next = (state.answers[q.groupDataKey] || []).slice(); next.splice(i, 1); state.answers[q.groupDataKey] = next; scheduleSave(); rerender();
            } })]));
          var grid = el("div", { class: "fif-rowgrid" });
          (q.subQuestions || []).forEach(function (sub) {
            var sid = id + "-" + i + "-" + sub.dataKey;
            var v = item[sub.dataKey];
            var ctrl;
            if (sub.datePart === "month") {
              ctrl = el("select", { id: sid, "data-fif-sub": sub.dataKey });
              ctrl.appendChild(el("option", { value: "", text: "—" }));
              MONTH_CODES.forEach(function (c) { ctrl.appendChild(el("option", { value: c, text: monthLabel(c) })); });
              ctrl.value = normalizeMonth(v);
            } else {
              var numeric = sub.datePart === "day" || sub.datePart === "year";
              ctrl = el("input", { id: sid, type: "text", "data-fif-sub": sub.dataKey, inputmode: numeric ? "numeric" : null, maxlength: sub.datePart === "day" ? "2" : sub.datePart === "year" ? "4" : null, autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
              ctrl.value = v == null ? "" : String(v);
            }
            var write = function () {
              var next = (state.answers[q.groupDataKey] || []).map(function (x) { return Object.assign({}, x); });
              while (next.length <= i) next.push({});
              var val = ctrl.value;
              if (sub.datePart === "day" || sub.datePart === "year") { val = val.replace(/\D/g, ""); if (val !== ctrl.value) ctrl.value = val; }
              next[i][sub.dataKey] = val;
              state.answers[q.groupDataKey] = next;
              scheduleSave();
            };
            ctrl.addEventListener(ctrl.tagName === "SELECT" ? "change" : "input", write);
            var subLab = tr(sub.labels, "question:" + q.id + "." + sub.dataKey).text;
            var labEl = el("label", { for: sid }, [el("span", { text: subLab + (sub.required === false ? " (" + S.optional + ")" : "") }), ctrl]);
            if (showErr && rowHasValue(item) && sub.required !== false && isBlank(v)) labEl.setAttribute("data-missing", "true");
            grid.appendChild(labEl);
          });
          card.appendChild(grid);
          (q.rowNotApplicable || []).forEach(function (fl) {
            var cb = el("input", { type: "checkbox" });
            cb.checked = !!item[fl.key];
            cb.addEventListener("change", function () {
              var next = (state.answers[q.groupDataKey] || []).map(function (x) { return Object.assign({}, x); });
              while (next.length <= i) next.push({});
              if (cb.checked) next[i][fl.key] = true; else delete next[i][fl.key];
              state.answers[q.groupDataKey] = next; scheduleSave();
            });
            card.appendChild(el("label", { class: "fif-unsure" }, [cb, el("span", { text: tr(fl.labels, "rowflag:" + fl.key).text })]));
          });
          rowsEl.appendChild(card);
        });
        wrap.appendChild(rowsEl);
        if (items.length < (q.maxCount || 1)) wrap.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-row-add": q.groupDataKey, text: S.addRow, onclick: function () {
          var next = (state.answers[q.groupDataKey] || []).slice(); if (!next.length) next.push({}); next.push({}); state.answers[q.groupDataKey] = next; rerender();
          var last = document.querySelector('[data-fif-rows="' + q.groupDataKey + '"] [data-fif-row="' + (next.length - 1) + '"] input, [data-fif-rows="' + q.groupDataKey + '"] [data-fif-row="' + (next.length - 1) + '"] select');
          if (last) last.focus();
        } }));
      } else {
        wrap.appendChild(el("label", { for: id, text: lab.text + (q.required ? "" : " (" + S.optional + ")") }));
        var cur = state.answers[q.dataKey];
        var c;
        if (q.type === "yesno") {
          c = el("select", { id: id });
          c.appendChild(el("option", { value: "", text: S.selectOption }));
          c.appendChild(el("option", { value: "true", text: S.yes }));
          c.appendChild(el("option", { value: "false", text: S.no }));
          c.value = cur === true ? "true" : cur === false ? "false" : "";
          c.addEventListener("change", function () { state.answers[q.dataKey] = c.value === "" ? undefined : c.value === "true"; scheduleSave(); refreshAllFields(); rerender(); var again = document.getElementById(id); if (again) again.focus(); });
        } else if (q.type === "select") {
          c = el("select", { id: id });
          c.appendChild(el("option", { value: "", text: S.selectOption }));
          (q.options || []).forEach(function (o) { c.appendChild(el("option", { value: o, text: o })); });
          c.value = cur || "";
          c.addEventListener("change", function () { state.answers[q.dataKey] = c.value; scheduleSave(); });
        } else {
          c = el("input", { id: id, type: "text" });
          c.value = cur == null ? "" : String(cur);
          c.addEventListener("input", function () { state.answers[q.dataKey] = c.value; scheduleSave(); });
        }
        wrap.appendChild(c);
        if (showErr && questionMissing(q)) wrap.setAttribute("data-missing", "true");
      }
      return wrap;
    }
    // Same rule as the server for questions asked off the form.
    function questionMissing(q) {
      if (!isGateSatisfied(q.showIf, state.answers) || isUnsureQ(q)) return false;
      if (q.type === "repeatable-group") {
        var items = Array.isArray(state.answers[q.groupDataKey]) ? state.answers[q.groupDataKey] : [];
        if (q.required && !items.some(rowHasValue)) return true;
        return items.some(function (it) {
          if (!rowHasValue(it)) return false;
          var na = {};
          (q.rowNotApplicable || []).forEach(function (fl) { if (it[fl.key] === true) fl.subKeys.forEach(function (k) { na[k] = true; }); });
          return (q.subQuestions || []).some(function (sub) { return sub.required !== false && !na[sub.dataKey] && isBlank(it[sub.dataKey]); });
        });
      }
      return !!q.required && !hasValue(q, state.answers);
    }
    function renderSupplementary() {
      var box = el("div", { class: "fif-supp" }, [el("strong", { text: S.supplementary })]);
      supplementary.forEach(function (q) {
        if (!isGateSatisfied(q.showIf, state.answers)) return;
        box.appendChild(questionBlock(q, "fif-supp-", function () { renderFoot(); }));
      });
      summaryEl.appendChild(box);
    }
    function renderExtras(si) {
      var ex = sections[si].extras;
      if (!ex || !ex.length) return;
      var box = el("div", { class: "fif-extras", "data-fif-extras": sections[si].id });
      var holder = { el: box };
      var draw = function () {
        box.innerHTML = "";
        ex.forEach(function (q) { if (isGateSatisfied(q.showIf, state.answers)) box.appendChild(questionBlock(q, "fif-ex-", draw)); });
      };
      draw();
      summaryEl.appendChild(holder.el);
    }
    function missingExtras(si) { return (sections[si].extras || []).filter(questionMissing); }

    function missingSupplementary() {
      return supplementary.filter(questionMissing);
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
      var extrasMissing = [];
      sections.forEach(function (sec, si) { extrasMissing = extrasMissing.concat(missingExtras(si)); });
      var formOk = !missing.length && !errors.length && !suppMissing.length && !extrasMissing.length;
      // Required now: the passport information page (uploaded below the
      // form) -- the server refuses submission without it too.
      var pass = opts.passport ? opts.passport.get() : { uploaded: true };
      // one passport component: the host's own upload panel, mounted here
      // (falls back to a summary box when the host has none)
      var passHost = opts.passport && opts.passport.mount ? el("div", { class: "fif-passport-host", "data-fif-passport": pass.uploaded ? "ok" : "missing" }) : null;
      var passBox = passHost || el("div", { class: "fif-passport", "data-fif-passport": pass.uploaded ? "ok" : "missing", "data-ok": pass.uploaded ? "true" : "false" }, [
        el("strong", { text: S.passportTitle }),
        el("div", { class: "fif-msg", text: S.passportExplain }),
        el("div", { class: "fif-msg", text: S.passportWhy }),
        el("div", { class: "fif-msg" + (pass.uploaded ? "" : " fif-msg--err"), "data-fif-passport-status": "", text: pass.uploaded ? fmt(S.passportUploaded, { name: pass.name || "" }) : S.passportMissing })
      ]);
      if (!passHost && !pass.uploaded && opts.passport && opts.passport.focus) passBox.appendChild(el("button", { type: "button", class: "fif-mini", text: S.passportUpload, onclick: function () { opts.passport.focus(); } }));
      summaryEl.appendChild(passBox);
      if (passHost) opts.passport.mount(passHost);
      // Certification, consent and signatures
      var certHost = el("div", { "data-fif-cert-host": "" });
      summaryEl.appendChild(certHost);
      var cert = opts.signing && L.signing ? mountCertification(certHost, { lang: lang, signing: L.signing, cacheKey: "fif-" + (opts.signing.key || "default"), getAnswers: function () { return state.answers; }, api: opts.signing, editable: opts.editable, beforeSign: flushSave, onChange: function () { renderFoot(); } }) : null;
      var certOk = !cert || cert.isComplete();
      var ok = formOk && pass.uploaded && certOk;
      var readyEl = ok ? el("div", { class: "fif-alert fif-alert--ok", "data-fif-ready": "", text: S.readyToSubmit }) : null;
      if (readyEl) summaryEl.insertBefore(readyEl, summaryEl.firstChild);
      // what FIS handles after submission (never a reason to wait)
      var handles = [];
      var filled = function (k) { return (state.answers[k] || []).filter(function (r) { return rowHasValue(r); }).length; };
      var nAssist = (state.answers.__unsureFields || []).length;
      if (nAssist) handles.push(["assist", fmt(S.fisHandlesAssist, { n: nAssist })]);
      if (L.signing && cert) {
        var pet = L.signing.signatories.filter(function (x) { return x.role === "petitioner"; })[0];
        var petNamed = pet && (pet.printedNameFrom || []).some(function (k) { var v = String(state.answers[k] || "").trim(); return v && !/^n\/?a$/i.test(v); });
        if (petNamed && !cert.has("petitioner")) handles.push(["petitioner", S.fisHandlesPetitioner]);
        if (cert.method("applicant") === "in_person") handles.push(["inPerson", S.fisHandlesInPerson]);
        if (L.signing.sworn) handles.push(["sworn", S.fisHandlesSworn]);
      }
      if (state.answers.moreThanTwoChildren === true && filled("additionalChildren")) handles.push(["children", S.fisHandlesChildren]);
      if (filled("additionalTrips")) handles.push(["trips", S.fisHandlesTrips]);
      if (handles.length || ok) {
        var hb = el("div", { class: "fif-handles", "data-fif-handles": String(handles.length) });
        if (handles.length) {
          hb.appendChild(el("strong", { text: S.fisHandlesTitle }));
          var ul = el("ul");
          handles.forEach(function (h) { ul.appendChild(el("li", { "data-fif-handle": h[0], text: h[1] })); });
          hb.appendChild(ul);
        }
        if (ok) hb.appendChild(el("p", { class: "fif-msg", text: S.fisHandlesNothingMore }));
        if (readyEl) summaryEl.insertBefore(hb, readyEl.nextSibling); else summaryEl.appendChild(hb);
      }
      var submitBtn = el("button", { type: "button", class: "fif-btn", "data-fif-submit": "", text: S.submit });
      submitBtn.addEventListener("click", function () {
        if (!ok) {
          state.validateAll = true;
          state.validateExtras = true;
          refreshAllFields();
          footMsgEl.innerHTML = "";
          var why = !formOk ? S.missingBeforeSubmit : !pass.uploaded ? S.passportWhy : S.signatureNeeded;
          footMsgEl.appendChild(el("div", { class: "fif-alert fif-alert--err", role: "alert", "data-fif-submit-result": "", text: why }));
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = S.submitting;
        flushSave().then(function () { return opts.onSubmit(cleanAnswers()); }).then(function () { /* the host re-renders */ }, function (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = S.submit;
          footMsgEl.innerHTML = "";
          // never "ready to submit" beside a refusal: the refusal says what is outstanding
          if (readyEl && readyEl.parentNode) readyEl.parentNode.removeChild(readyEl);
          // the server's own list (same rules), each problem linked to its field
          var problems = (err && err.problems) || [];
          var box = el("div", { class: "fif-alert fif-alert--err", role: "alert", "data-fif-submit-result": "" }, [problems.length ? S.submitProblems : ((err && err.message) || String(err))]);
          if (problems.length) {
            var ul = el("ul", { class: "fif-linklist" });
            problems.forEach(function (pr) {
              var target = entryForProblem(pr.key);
              ul.appendChild(el("li", null, [target ? el("button", { type: "button", class: "fif-link", text: entryLabel(target).text, onclick: function () { focusEntry(target); } }) : el("span", { text: pr.label })]));
            });
            box.appendChild(ul);
          }
          footMsgEl.appendChild(box);
        });
      });
      footEl.appendChild(submitBtn);
    }

    // "trips[1].departureDay" / "dobDay" -> the entry on the form
    function entryForProblem(key) {
      var m = /^([^[]+)\[(\d+)\]\.(.+)$/.exec(String(key || ""));
      var list = allEntries();
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (m && e.repeat && e.group.id === m[1] && e.repeat.index === +m[2] && e.repeat.subKey === m[3]) return e;
        if (!m && e.question && (e.question.id === key || e.question.dataKey === key)) return e;
      }
      return null;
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
    var offForm = supplementary.concat([].concat.apply([], sections.map(function (sec) { return sec.extras || []; })));
    function renderStaffSupplementary() {
      if (mode !== "staff") return;
      staffSuppEl.innerHTML = "";
      renderStaffEvidence();
      if (!offForm.length) return;
      staffSuppEl.appendChild(el("strong", { text: T.suppTitle }));
      offForm.forEach(function (q) {
        if (q.type === "repeatable-group") {
          var rows = (state.answers[q.groupDataKey] || []).filter(rowHasValue);
          var gwrap = el("div", { class: "fif-supp-row", "data-fif-supp-group": q.groupDataKey });
          gwrap.appendChild(el("label", { text: q.labels.en + " (" + rows.length + ")" }));
          if (!isGateSatisfied(q.showIf, state.answers)) gwrap.appendChild(el("div", { class: "fif-msg fif-msg--info", text: T.suppNotApplicable }));
          rows.forEach(function (r, i) {
            var parts = (q.subQuestions || []).map(function (sub) { return isBlank(r[sub.dataKey]) ? null : sub.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") + ": " + r[sub.dataKey]; }).filter(Boolean);
            (q.rowNotApplicable || []).forEach(function (fl) { if (r[fl.key]) parts.push(fl.labels.en); });
            gwrap.appendChild(el("div", { class: "fif-msg", text: (i + 1) + ". " + parts.join(" · ") }));
          });
          staffSuppEl.appendChild(gwrap);
          return;
        }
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
    var evidenceEl = el("div", { class: "fif-staff-evidence", "data-fif-staff-evidence": "" });
    function renderStaffEvidence() {
      if (mode !== "staff" || (!opts.signatureRoles && !opts.passport)) return;
      evidenceEl.innerHTML = "";
      evidenceEl.appendChild(el("strong", { text: "Signatures and required documents" }));
      (opts.signatureRoles || []).forEach(function (r) {
        var sig = (opts.signatures || []).filter(function (x) { return x.role === r.role; })[0];
        var who = r.role === "petitioner" ? "Petitioner" : "Applicant";
        var line = el("div", { "data-fif-staff-sig": r.role });
        if (!sig) line.appendChild(el("div", { class: "fif-msg fif-msg--warn", text: who + ": not signed yet" + (r.optional ? " (optional at submission — staff task)" : "") }));
        else if (sig.method === "in_person") line.appendChild(el("div", { class: "fif-msg", text: who + ": " + sig.signerName + " — chose to sign the printed form in person at FIS (consent given " + sig.signedAt + ")" }));
        else {
          line.appendChild(el("div", { class: "fif-msg" + (sig.current ? "" : " fif-msg--warn"), text: who + ": " + sig.signerName + " — signed electronically " + sig.signedAt + " · consent " + sig.consentVersion + (sig.current ? "" : " · given on an EARLIER version of the answers — not printed") + (sig.declaration ? " · " + sig.declaration : "") }));
          if (sig.imagePngBase64) line.appendChild(el("img", { class: "fif-sigimg", alt: who + " signature", src: "data:image/png;base64," + sig.imagePngBase64 }));
        }
        evidenceEl.appendChild(line);
      });
      var pp = opts.passport || [];
      if (Array.isArray(pp)) {
        if (!pp.length) evidenceEl.appendChild(el("div", { class: "fif-msg fif-msg--warn", "data-fif-staff-passport": "missing", text: "Passport information page: not uploaded" }));
        pp.forEach(function (d) { var a = el("a", { href: d.href, target: "_blank", rel: "noopener", text: "Passport information page: " + d.filename + " (" + d.uploadedAt + ")" }); evidenceEl.appendChild(el("div", { "data-fif-staff-passport": "ok" }, [a])); });
      }
      staffSuppEl.appendChild(evidenceEl);
    }
    function alertStaffNotice(msg) { staffAlertEl = el("div", { class: "fif-alert fif-alert--err", role: "alert", text: msg }); renderStaffBar(); }
    var tasksEl = el("div", { class: "fif-tasks", "data-fif-tasks": "", hidden: true });
    function renderIssues() {
      if (mode !== "staff") return;
      if (opts.tasks && opts.tasks.length) {
        tasksEl.hidden = false;
        tasksEl.innerHTML = "";
        tasksEl.appendChild(el("strong", { text: "Staff tasks (not fields on the form):" }));
        var ul = el("ul");
        opts.tasks.forEach(function (t) { ul.appendChild(el("li", { "data-fif-task": t.kind, text: t.text })); });
        tasksEl.appendChild(ul);
        if (!tasksEl.parentNode) rootEl.insertBefore(tasksEl, issuesEl);
      }
      issuesEl.innerHTML = "";
      var items = [];
      allEntries().forEach(function (e) { issuesFor(e).forEach(function (x) { items.push({ e: e, x: x }); }); });
      offForm.forEach(function (q) {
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
      staffBar.setAttribute("data-unsaved", n ? "true" : "false");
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
          state.answers.__unsureFields = (state.answers.__unsureFields || []).filter(function (k) {
            if (closed.indexOf(k) !== -1) return false;
            // a cell's request closes when staff filled that cell (as the server does)
            var m = /^([^[]+)\[(\d+)\]\.(.+)$/.exec(k);
            if (m && state.dirtyGroups[m[1]]) { var r = (state.answers[m[1]] || [])[+m[2]]; if (r && !isBlank(r[m[3]])) return false; }
            return true;
          });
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
      var refresh = function () { if (sheetVariant) refreshSheet(e); else renderEditor(); };
      // row-level "not applicable" (e.g. not yet departed): shown on every
      // cell of the row, so it can always be turned back off
      // a trip-level statement, shown as its own block naming the entry (it
      // is about the whole trip, not about the cell being edited)
      var flags = rowFlagsFor(e);
      if (flags.length) {
        var tripBox = el("div", { class: "fif-rowflag", "data-fif-rowflag-entry": String(e.repeat.index + 1) }, [el("div", { class: "fif-rowflag-head", text: fmt(S.rowFlagHead, { n: e.repeat.index + 1 }) })]);
        flags.forEach(function (fl) {
          var cb = el("input", { type: "checkbox", "data-fif-rowflag": fl.key });
          cb.checked = rowFlagOn(e, fl);
          cb.addEventListener("change", function () { setRowFlag(e, fl, cb.checked); refresh(); });
          tripBox.appendChild(el("label", { class: "fif-unsure" }, [cb, el("span", { text: tr(fl.labels, "rowflag:" + fl.key).text })]));
        });
        row.appendChild(tripBox);
      }
      if (rowNotApplicable(e)) return row;
      var u = el("input", { type: "checkbox" });
      u.setAttribute(sheetVariant ? "data-fif-sheet-unsure" : "data-fif-unsure", questionKey(e.question));
      u.checked = isUnsureQ(e.question);
      u.addEventListener("change", function () { setUnsure(e, u.checked); refresh(); });
      row.appendChild(el("label", { class: "fif-unsure" }, [u, el("span", { text: S.notSure })]));
      if (u.checked) row.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-unsure-cancel": "", text: S.assistUndo, onclick: function () { setUnsure(e, false); refresh(); } }));
      if (e.question.datePart) row.appendChild(datePicker(e, refresh));
      var f0 = e.fields[0];
      var selectLike = f0.kind === "checkbox" || e.question.type === "select" || e.question.datePart === "month";
      if (selectLike && !isBlank(readValue(e))) row.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-clear": "", text: S.clearSelection, onclick: function () { setValue(e, ""); refresh(); } }));
      if (naEligible(e)) {
        var on = isNA(e);
        row.appendChild(el("button", { type: "button", class: "fif-mini", "data-fif-na": e.question.dataKey, "aria-pressed": on ? "true" : "false", text: S.naToggle, onclick: function () { setNA(e, !isNA(e)); if (sheetVariant) refreshSheet(e); } }));
      }
      return row;
    }
    // A calendar picker for a whole DD / MMM / YYYY date (typing into the
    // boxes still works); writes the three parts the form prints.
    function dateEntriesOf(e) {
      var prefix = (e.repeat ? e.sub.labels.en : e.question.labels.en).replace(/\s*-\s*(DD|MMM|YYYY)$/, "");
      return allEntries().filter(function (x) {
        if (!x.question || !x.question.datePart) return false;
        if (e.repeat) return x.repeat && x.repeat.dataKey === e.repeat.dataKey && x.repeat.index === e.repeat.index && x.sub.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") === prefix;
        return !x.repeat && x.question.labels.en.replace(/\s*-\s*(DD|MMM|YYYY)$/, "") === prefix;
      });
    }
    function datePicker(e, refresh) {
      var parts = {};
      dateEntriesOf(e).forEach(function (x) { parts[x.question.datePart] = x; });
      var d = parts.day ? String(readValue(parts.day)) : "", m = parts.month ? normalizeMonth(readValue(parts.month)) : "", y = parts.year ? String(readValue(parts.year)) : "";
      var inp = el("input", { type: "date", class: "fif-mini", "data-fif-datepick": "", "aria-label": S.pickDate, title: S.pickDate });
      if (/^\d{4}$/.test(y) && m && /^\d{1,2}$/.test(d)) inp.value = y + "-" + ("0" + (MONTH_CODES.indexOf(m) + 1)).slice(-2) + "-" + ("0" + d).slice(-2);
      inp.addEventListener("change", function () {
        var mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inp.value);
        if (!mm) return;
        if (parts.year) setValue(parts.year, mm[1]);
        if (parts.month) setValue(parts.month, MONTH_CODES[+mm[2] - 1]);
        if (parts.day) setValue(parts.day, mm[3]);
        refresh();
      });
      return el("label", { class: "fif-unsure" }, [el("span", { text: S.pickDate + ":" }), inp]);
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
      if (e.repeat && opts.canEditCustomer) rowFlagsFor(e).forEach(function (fl) {
        var cb = el("input", { type: "checkbox", "data-fif-rowflag": fl.key });
        cb.checked = rowFlagOn(e, fl);
        cb.addEventListener("change", function () { setRowFlag(e, fl, cb.checked); renderEditor(); });
        nodes.push(el("label", { class: "fif-unsure" }, [cb, el("span", { text: fl.labels.en })]));
      });
      if (e.choice && opts.canEditStaff && !isBlank(readValue(e))) nodes.push(el("button", { type: "button", class: "fif-mini", "data-fif-clear": "", text: "Clear selection", onclick: function () { setValue(e, ""); } }));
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
      if (sideMode()) sideEl.appendChild(p); else layer.appendChild(p);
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
      if (popEl.parentNode === sideEl) {
        // beside the form, level with the field
        popEl.style.left = "0";
        popEl.style.top = Math.max(0, Math.min(Math.max(0, paperH - h), y0 * s - 12)) + "px";
        return;
      }
      // Docked at the right end of the form's rows, just under the field:
      // rows are typed from the left, so the card only covers the (usually
      // empty) right end of the rows below -- never their start, and never
      // the guidance indicators in the margin beside them.
      var left = Math.max(0, Math.min(paperW - w - 4, maxRowRight * s - w));
      // Always just below the field: near the foot of the form the card
      // extends past the document rather than flipping up over answers
      // already given.
      var top = y1 * s + 6;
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
      // the section indicator, progress and document viewport always follow
      // the field being edited (a tap or Previous/Next into another section
      // switches the section first)
      var cur = currentStep();
      if (mode === "customer" && cur.kind === "section" && typeof e.sectionIndex === "number" && cur.index !== e.sectionIndex) goToStep(stepOfSection(e.sectionIndex), true);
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
        // a text answer wraps onto as many lines as it needs, so a long
        // answer stays fully visible and editable on a phone (no hidden
        // sideways scrolling); it is still one line of data -- Enter moves on
        var wrap = !numeric && !q.datePart;
        ctrl = el(wrap ? "textarea" : "input", {
          type: wrap ? null : "text", rows: wrap ? "1" : null, class: wrap ? "fif-sheet-text" : null, "data-fif-sheet-input": "", "aria-label": lab.text, autocomplete: "off", spellcheck: "false", translate: "no",
          autocapitalize: f.textCase === "preserve" ? "none" : "characters", enterkeyhint: idx < list.length - 1 ? "next" : "done", inputmode: numeric ? "numeric" : (f.textCase === "preserve" && /mail/i.test(f.key) ? "email" : null),
          maxlength: q.datePart === "day" ? "2" : q.datePart === "year" ? "4" : null
        });
        ctrl.value = readValue(e);
        var grow = function () { if (!wrap) return; ctrl.style.height = "auto"; ctrl.style.height = Math.min(ctrl.scrollHeight, 160) + "px"; };
        ctrl.addEventListener("input", function () {
          var v = ctrl.value;
          if (wrap && /[\r\n]/.test(v)) { v = v.replace(/[\r\n]+/g, " "); ctrl.value = v; }
          if (numeric) { var d = v.replace(/\D/g, ""); if (d !== v) ctrl.value = v = d; }
          setValue(e, v);
          renderSheetMsgs(e);
          grow();
        });
        requestAnimationFrame(grow);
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
    // caret moves made with the keyboard (arrows, Home/End, shift-select)
    function onSelChange() {
      var a = document.activeElement;
      if (!a || !a.getAttribute || !rootEl.contains(a)) return;
      var key = a.getAttribute("data-fif-input");
      if (key && fieldsByKey[key]) drawCaret(fieldsByKey[key]);
    }
    document.addEventListener("selectionchange", onSelChange);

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
      // customer: the review foot; staff: the action bar (e.g. after the
      // host refreshed the readiness it passes to staffActionsEl)
      refresh: function () { if (mode === "customer") renderFoot(); else renderStaffBar(); },
      getAnswers: cleanAnswers,
      getStaffAnswers: function () { return Object.assign({}, state.staffAnswers); },
      flushSave: flushSave,
      missingTranslations: missingTranslations,
      isCompact: function () { return compact; },
      destroy: function () {
        clearTimeout(state.saveTimer);
        document.removeEventListener("mousedown", onDocDown);
        document.removeEventListener("keydown", onKey);
        document.removeEventListener("selectionchange", onSelChange);
        if (vv) { vv.removeEventListener("resize", onViewport); vv.removeEventListener("scroll", placeSheet); }
        if (ro) ro.disconnect();
        container.innerHTML = "";
      }
    };
  }

  return {
    mount: mount,
    mountCertification: mountCertification,
    valueForField: valueForField,
    validateDate: validateDate,
    normalizeMonth: normalizeMonth,
    overflowCount: overflowCount,
    STRINGS: STRINGS,
    LANGS: LANGS
  };
});
