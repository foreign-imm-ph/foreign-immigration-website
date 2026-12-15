// Journey 16: questionnaire usability for ordinary foreign nationals.
//
// - Middle name and alias questions are optional (BI's own newer forms
//   label middle name "(if applicable)"; many applicants have neither),
//   are visibly marked "(optional)", and a questionnaire can be submitted
//   with them blank -- nobody is forced to type "N/A" onto the official
//   form.
// - Date parts follow the official DD / MMM / YYYY boxes: the month is a
//   JAN-DEC dropdown (stored in the official 3-letter code) and day/year
//   are numeric with a maxlength matching the form's character boxes, so
//   they can't silently overflow.
const { test, expect } = require("@playwright/test");
const {
  beginGuestOrderAndSignIn,
  createActiveCheckoutServiceDirect,
  fillGenericQuestionnaireAndSubmit,
  uniqueSuffix,
  d1Json,
  chooseClassicQuestionnaire,
} = require("../fixtures/testHelpers");

const FORM_ID = "CCS-A-CDR-2016";
const OPTIONAL_KEYS = ["middleName", "otherName1", "otherName2"];

test("optional names can be left blank; dates follow the official DD/MMM/YYYY boxes", async ({ page }) => {
  const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-usability-${uniqueSuffix()}`, biFormId: FORM_ID, title: "E2E Questionnaire Usability" });
  const { orderId } = await beginGuestOrderAndSignIn(page, { serviceId, fullName: "E2E Usability Tester", emailPrefix: "e2e-j16" });
  await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
  await chooseClassicQuestionnaire(page);

  const step = page.locator(".portal-wizard-step-form");
  await expect(step).toBeVisible({ timeout: 15_000 });

  for (const key of OPTIONAL_KEYS) {
    const wrapper = step.locator(`[data-question-wrapper]:has([data-answer-key="${key}"])`);
    await expect(wrapper.locator(".portal-optional-mark")).toHaveText("(optional)");
    await expect(wrapper.locator(".portal-required-mark")).toHaveCount(0);
  }

  const month = step.locator('select[data-answer-key="dobMonth"]');
  await expect(month.locator("option")).toHaveCount(13); // "—" + 12 months
  await expect(month.locator('option[value="JUN"]')).toHaveText(/^JUN – June$/);
  await expect(step.locator('input[data-answer-key="dobDay"]')).toHaveAttribute("maxlength", "2");
  await expect(step.locator('input[data-answer-key="dobYear"]')).toHaveAttribute("maxlength", "4");

  // Continuing with a required field empty marks it in place and focuses it.
  await page.click(".portal-wizard-continue");
  const lastNameWrapper = step.locator('[data-question-wrapper]:has([data-answer-key="lastName"])');
  await expect(lastNameWrapper).toHaveClass(/portal-field-missing/);
  await expect(lastNameWrapper.locator(".portal-field-error")).toBeVisible();
  await expect(step.locator('[data-answer-key="lastName"]')).toHaveAttribute("aria-invalid", "true");
  await expect(step.locator(".portal-field-missing").first().locator("[data-answer-key]")).toBeFocused();
  await expect(step.locator('[data-question-wrapper]:has([data-answer-key="middleName"])')).not.toHaveClass(/portal-field-missing/);
  await step.locator('[data-answer-key="lastName"]').fill("Tanaka");
  await expect(lastNameWrapper).not.toHaveClass(/portal-field-missing/);

  // Fill every required field on this step; leave the optional names blank.
  await step.locator('input[data-answer-key="dobDay"]').fill("07");
  await month.selectOption("JUN");
  await step.locator('input[data-answer-key="dobYear"]').fill("1988");
  const fields = step.locator("[data-answer-key]:visible");
  const count = await fields.count();
  for (let i = 0; i < count; i++) {
    const field = fields.nth(i);
    const key = await field.getAttribute("data-answer-key");
    if (OPTIONAL_KEYS.includes(key)) continue;
    const tag = await field.evaluate((el) => el.tagName.toLowerCase());
    const type = await field.getAttribute("type");
    if (type === "radio") continue;
    if (tag === "select") {
      if (!(await field.inputValue())) {
        const values = await field.locator("option").evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean));
        await field.selectOption(values[0]);
      }
    } else if (!(await field.inputValue())) {
      await field.fill("Test Value");
    }
  }
  await page.click(".portal-wizard-continue");

  // Remaining steps: the existing generic filler (it only fills empty
  // fields on the steps still ahead).
  await fillGenericQuestionnaireAndSubmit(page);
  await expect(page.locator("text=Choose a Processing Option")).toBeVisible({ timeout: 15_000 });

  const submissionId = d1Json(`SELECT bi_form_submission_id FROM checkout_orders WHERE id = '${orderId}'`)[0].bi_form_submission_id;
  const answers = JSON.parse(d1Json(`SELECT customer_answers_json FROM bi_form_submissions WHERE id = '${submissionId}'`)[0].customer_answers_json);
  expect(answers.dobMonth).toBe("JUN");
  expect(answers.dobDay).toBe("07");
  expect(answers.dobYear).toBe("1988");
  for (const key of OPTIONAL_KEYS) expect(answers[key] || "").toBe("");
  const status = d1Json(`SELECT status FROM bi_form_submissions WHERE id = '${submissionId}'`)[0].status;
  expect(status).toBe("submitted");
});
