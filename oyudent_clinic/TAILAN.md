# Эмнэлгийн тайлан · Clinic reports

**Туршилтын хувилбар. Зөвхөн зохиомол мэдээллээр шалгана уу.** Салбарын нэгтгэл, CSV файл нь дотоод хяналтын ноорог. Албан ёсны маягтыг бүрэн хөтлөх, баталгаажуулах, эрх бүхий байгууллагад илгээх ажлыг хариуцсан ажилтан гүйцэтгэнэ.

## Хэрхэн ашиглах вэ

1. Админ эрхээр **Эмнэлгийн тайлан** хэсгийг нээнэ. Салбар, сараа сонгоно. Туршилтын горимд нэг эмнэлэг харагдана.
2. **Шалгах үзлэг**-ийг шүүж, анхан шатны баримттай тулгана. ЭММ-18-ын төрөл, анхан эсвэл давтан үзлэг, үндсэн оношийн ӨОУА код, тохирох ажилбар, ЦЛА тэмдэглэгээ, эрүүлжсэн эсэхийг бүртгэнэ. Залруулга бүр өмнөх мэдээллээ хадгална.
3. **Жилээр** сонголтоор 12 сарын 31-ний нөөц, хүчин чадлын хэсгийг нээнэ. Ажилтныг үндсэн үүргээр нь нэг удаа тоолно. Тодорхойгүй тоог хоосон үлдээнэ.
4. **Экспортын нэгтгэл** хэсэгт дуусаагүй үзлэг, ээлж, холбоогүй шүдний бүртгэл, дутуу үзүүлэлтээ шалгана. **Ноорог CSV татах** товчоор зөвхөн нэгтгэсэн тоог хадгална. Цөөн тохиолдолтой мэдээллийг ч нууцална.

## Official basis checked on 30 December 2026

The [Health Development Center announcement](https://hdc.gov.mn/post/2034) identifies 25 March 2026 Order А/123 as replacing А/611. Refer to the [Ministry of Health order and annexes](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf) and confirm the current assigned forms, reporting entity, service scope and submission route with the appropriate provincial or capital health department. A branch in this app may be only one part of a licensed reporting organization.

| Source provision | Clinic review | Coverage here |
| --- | --- | --- |
| [Annex 1 §§7.3–7.4 and 7.12](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7) | Close at calendar month-end. Private providers report to the next level by the 2nd of the next month. | Month selector and calculated deadline. The December 2026 draft shows 2 January 2027. |
| [Annex 1 §§7.6 and 7.12](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7) | Close the calendar year on 31 December. Provide the confirmed annual activity return to the provincial or capital health department by 10 January. | Annual aggregation. For 2026 the displayed date is 10 January 2027. |
| [Annex 1 §3.4](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=5) | Management checks workforce, premises, equipment and infrastructure at year-end. | Four review flags and a local dental census for staffing, chairs, X-ray units and sterilizers. Complete the full resource record separately. |
| [Annex 2 ЭММ-18, starting on page 166](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=166) | The oral treatment record covers general, paediatric, surgical, prosthodontic, orthodontic and preventive care. | Transcribe selected fields from a completed source record. Full chart details, identification, procedure subtypes, notes and signatures remain in the authorized clinical record. |
| [Annex 1 §§4.2, 4.9–4.14 and 5.4](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=5) | Follow the applicable real-time recording, coding, cause, morbidity and notification rules. | Primary ICD code format check and visit counts only. The app does not check code validity, determine incidence, identify prior disease or notify authorities. |
| [Annex 1 §§7.1–7.2](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7) | Check daily event and holiday returns separately. The daily schedule covers births, deaths, emergency and ambulance services with an 11 am weekday cutoff and weekend information combined on Monday. | Reminder only. Confirm applicable event forms and zero-reporting instructions locally. |

[HDC annual collection notice](https://hdc.gov.mn/post/1851) describes collection from licensed providers across ownership types. [HDC’s description of 1313.mn](https://hdc.gov.mn/page/352) outlines national statistics functions. This build has no government API, digital signature, population register integration or submission receipt. No claim of official approval or completeness is made.

## Counting and access

- Keep demo data fictional. The shared test server stores append-only classifications and census revisions separately per branch. Only administrators can access these tables. Install the matching server version before testing changes. Selecting another clinic creates a separate snapshot without switching the front desk or patient chart. Reload that snapshot before final review.
- Completed visits count once using local treatment start, otherwise check-in, otherwise the scheduled day. The last fallback is flagged. Configure each workstation for its clinic’s local time. Open and cancelled visits are excluded from completed totals. Each unique patient is counted once per branch and period. Do not add these counts across branches without deduplication.
- The [older HDC ЭМТ-309.2 table](https://hdc.gov.mn/media/files/tusgai-tailan%20mayagt%20negtgel.pdf#page=170) informed the auxiliary age checks at 5–6, 12, 18 and other ages. Age is measured at the visit. Missing ages and other or unspecified gender values remain visible separately. Verify the currently assigned table before transferring values.
- One primary classification per visit is supported. For multi-specialty visits, reconcile each original record separately. Corrections supersede earlier entries by sequence number. A treatment flag counts once per visit. DMF flags describe recorded categories and cannot yield a clinical index. A patient with any positive rehabilitation flag counts once for the period. Teeth are distinct within each visit. Tooth service entries are counted separately.
- Attendance is based on shifts beginning in the selected period. Only closed shifts contribute minutes. Do not use attendance or account counts as year-end staffing totals. Missing census entries remain distinct from zero.
- The CSV uses UTF-8 with a byte-order mark. It excludes patient names, chart IDs, appointment descriptions, free-text notes and clinician names. It still contains branch labels and small-cell clinical totals. Share only through approved processes.
- Local tests run from the Flutter project using `flutter test --no-pub test/tailan_test.dart`. From the server folder use `python -m unittest test_tailan test_hospital`.
