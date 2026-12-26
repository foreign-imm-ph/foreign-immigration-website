# Interactive Official Forms: Consolidated Linguistic Review (six languages)

Date: 15 December 2026. Status: **automated and AI-assisted consistency
review completed. Native-speaker review is PENDING for all five non-English
languages** (zh-CN, zh-Hant, ko, ja, vi). Nothing here is a native-speaker
certification.

## Scope

| Source | Content |
|---|---|
| `src/assets/js/interactive-form.js` `STRINGS` | 57 customer interface strings × 6 languages; staff strings are English (the Staff Portal is English-only) |
| `bi-forms-library/engine/lib/interactive-vocabulary.json` | 32 section names and 9 field hints × 6 languages, shared by all 14 forms |
| `configs/2014-13-002/interactive-presentation.json` | that form's own section names and hints |
| `configs/*/questionnaire.json` | question labels (existing) plus the new 2021-03-001 `acrApplies` / `icrApplies` questions |
| `src/assets/js/instant-services-apply.js` | checkout wording ("Application Form" × 6) |
| `src/assets/js/portal-bi-form.js` | language selector, now showing each language's own name |

## Checks performed

1. Every customer string key exists in all six languages (57/57 each);
   unit-tested.
2. Messages that quote another control's label quote it exactly.
3. The live zh-CN interface was scanned on three forms (2014-13-002,
   ARD04.QF.003, 2021-03-001), desktop and phone, for visible Latin text
   outside official form wording.
   - Result: only proper names and codes remain: FIS, ACR I-Card, ICR,
     key names, form numbers.
4. Official English wording is shown once, marked `lang="en"`, labelled
   "On the form", and never translated in place. Names and ID numbers are
   never translated, and the hints say so.

## Corrected in this pass

- Korean and Japanese: the new "do not leave blank" message quoted the
  "not sure" option with different wording than the checkbox shows. Now
  identical.
- Language selectors showed locale codes ("zh-CN"). They now show
  English, 简体中文, 繁體中文, 한국어, 日本語, Tiếng Việt.
- Middle-name and alias hints on forms that say "write N/A if not
  applicable" said "leave it blank". They now say to choose "Not
  applicable", in six languages.
- Checkout: "Questionnaire" became "Application Form" in six languages
  (previous pass).

## For native-speaker review (flagged, not changed)

| Item | Concern |
|---|---|
| *Petitioner*: zh-CN 申请担保人, zh-Hant 申請擔保人, ja 申請者（請願者）, vi Người bảo lãnh | "Guarantor" is not the immigration meaning of petitioner, and vi uses nearly the same term as *character reference* (Người bảo lãnh nhân thân). Confirm the terms used in Philippine immigration practice for each audience. |
| *Character reference*: ko 신원 보증인, ja 身元保証人 | Both read as a legal guarantor. Confirm, or prefer "reference person". |
| zh-Hant | Written in Taiwan usage; confirm the intended audience (Taiwan or Hong Kong). |
| ko, ja politeness | Mixed 합니다/하세요 and です/ます/てください. Confirm the house style. |
| Official option names (e.g. ARD04 application types, visa status categories) | Shown in English because they are the official categories printed on the form, and the questionnaires carry no translations of them. Decide whether translated guidance should accompany them. |
| *Barangay* and other Philippine administrative terms | Kept in Latin script by design. Confirm. |
| All hints | Drafted by FIS engineering. Check that none implies a requirement the official form does not state. |

## Not translated, by design

- The official form itself and anything printed on the generated PDF.
- Names and ID numbers.
- The Staff Portal (English).

## Addendum — 18 December 2026 (owner acceptance corrections)

New or changed customer-facing wording in this round. **All drafted by FIS
engineering in six languages; native-speaker review is PENDING** (same
status as everything above).

| Source | New / changed |
|---|---|
| `src/assets/js/interactive-form.js` `STRINGS` | 42 new keys × 6 languages (now 99 per language): clear selection, calendar picker, help-request legend and "cancel the help request", "completed by FIS", add/remove entry, passport panel (title, explanation, uploaded / missing / upload / replace / progress / error), certification and consent (title, explanation, sworn-application wording for 2021-03-001, consent checkbox, printed name, signature pad instructions, clear / sign / sign again / remove, sign in person, signed / in-person confirmations, FIS representative line, petitioner title, explanation, name and declaration), submission problem list, additional-documents heading and note |
| `bi-forms-library/engine/lib/interactive-vocabulary.json` | `intros.travelRecordsGuide` (the owner's travel-records guidance), hints `travelDay` and `travelFlight` |
| `configs/2014-13-006/questionnaire.json` | row flag "I have not left the Philippines since this arrival"; "Additional trips (optional)"; `additionalTravelHistory` relabelled "Anything else about your travel that FIS should know (optional)" |
| `configs/BOC04.QF.001/questionnaire.json` | "Do you have more than two children?"; "Your other children (child 3 onwards)" with name and date-of-birth labels |
| `src/assets/js/portal-bi-form.js` | classic overflow warning reworded ("too long to print legibly … even with two characters to a box") |

Points for the native reviewer:

1. **Legal register.** The certification and consent texts summarise BI's
   printed certification; reviewers should confirm the register is
   appropriately formal and that "swear or affirm" (2021-03-001) is
   rendered with the correct legal sense in each language.
2. **Petitioner.** Chinese uses 担保人 / 擔保人, Korean 청원인, Japanese
   申請保証人, Vietnamese người bảo lãnh. Confirm these match the terms
   applicants know from BI practice.
3. **"Not yet departed".** Confirm the row flag reads naturally and is not
   mistaken for "I will not depart".

## Addendum — round 3 (20 Dec 2026)

New or changed customer strings, machine-drafted in all six languages and
awaiting native-speaker review: `passportExplain` and `passportWhy` (the
owner's passport wording), `boxesHintAdaptive`, `lineHint`, `rowFlagHead`.
English is the owner's text where the owner supplied it.

## Addendum — round 4 (25 Dec 2026)

New or changed customer strings (machine-drafted, six languages, awaiting
native-speaker review): `readyToSubmit`, `certSworn`, `petitionerExplain`,
`fisHandlesTitle`, `fisHandlesAssist`, `fisHandlesPetitioner`,
`fisHandlesSworn`, `fisHandlesInPerson`, `fisHandlesChildren`,
`fisHandlesTrips`, `fisHandlesNothingMore`; the processing-option
`processingNotice`; and the petitioner signing page (title, introduction,
review note, done and invalid-link messages).

## Addendum — application photographs (26 Dec 2026)

New customer strings (machine-drafted, six languages, awaiting native-speaker
review): the Client Portal photograph panel (`src/assets/js/portal-photo.js`:
title, introduction, three options, confirmations, six illustrated tips), the
photo request label and the eight replacement reasons
(`worker/src/lib/photos.js`), and the receipt / email "What happens next"
heading.
