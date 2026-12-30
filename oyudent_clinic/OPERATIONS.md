# Operations

Open **Operations** in Patient 360. The branch displayed above the department title is the source for every list and total. Switching branches or logging in with another account resets the department filters. A new clinic starts empty. The local demo generates fictional staff, shifts, requests, invoices, receipts, materials and lab cases. Use fictional data only in this evaluation build.

| Team | Operations access |
| --- | --- |
| Admin | All six departments, including private contracts, pay estimates and leave decisions |
| Reception | Daily queue, booking shortcut and arrival confirmation |
| Approved doctor | Own schedule and lab cases, plus branch supplies for review |
| Billing | Branch invoice ledger and payment status |
| Stock | Lots, movements and purchase suggestions |
| Laboratory | Case tracking and handoffs through receipt |
| Patient or unapproved doctor | No Operations access |

The server checks permissions and revisions on saves. If another workstation has saved first, refresh and review its changes before retrying. This screen uses the existing Clinic v4 tables. A staff profile grants no login rights. A doctor still needs an approved account and a link to the roster.

## Daily use

1. In **Front desk**, select a day or use the week strip. Check in a patient only after confirming identity and arrival. The on-site filter includes waiting patients and active sessions. Reception receives an active flag while clinical timing stays private.
2. In **Workforce**, add staff, link existing doctors, review pending leave and check expiring licenses or contracts. Pending requests show overlapping bookings. Decisions are final. Resolve appointment conflicts separately.
3. In **Shifts & time**, set a dentist's shift and optional time away. The coverage list flags visits outside the contract, outside shifts, during leave or without a shift. Approved leave covers the entire day. Changing coverage keeps existing bookings in place. Clock actions record the local workstation time to the minute and keep an audit history. Synchronize clocks and time zones across workstations.
4. In **Collections**, check overdue and due-today installments. Payments reduce the earliest unpaid installment first. Issued and collected totals cover the calendar month through today. Open balances include older invoices. Use the patient record for billing actions.
5. In **Supplies**, add a lot or record a receipt, use or discard. Stock and its movement are saved together. Only discard is available after expiry. Enter a reason for use or discard and keep patient details out of the note. The CSV contains materials and quantities only.
6. In **Laboratory**, confirm each handoff in sequence. The lab can move a prescription into production and confirm receipt. Admin or the assigned doctor can record fitting. Existing prescription details stay locked.

## Calculation guide

- **Pay preview** uses closed attendance from linked doctors split at local midnight and restricted to the selected month and contract. Monthly rates are divided by standard monthly hours. The initial assumptions are 160 hours per month, 8 regular hours per day and 150% for hours beyond that daily threshold. Adjust them under **Pay assumptions**. Totals are rounded to whole tugriks per person. Open shifts, unlinked time, benefits, taxes, deductions and paid leave adjustments are excluded. This is a planning estimate. It cannot issue payments or establish statutory pay.
- **Leave** counts both dates and weekends. Split requests at year-end. Only approvals consume the annual balance. Date warnings use a 30-day window and do not verify professional credentials.
- **Purchasing** groups material names and units without regard to case. It counts usage and treatments over the last 28 complete days, scales demand to 7, 14 or 30 days, rounds upward, adds the largest recorded minimum in the group and subtracts usable stock. It excludes expired and future receipts. Review near-expiry lots, incoming deliveries and recent changes in demand before ordering.
- **Department checklists** use today's authorized counts. They omit names, IDs, notes, individual compensation and patient details. They work offline, make no model calls and never write records. The separate clinic assistant can offer a local draft when configured by the server operator.

## Phone intake

The phone QR represents only the same clinic upload address printed beside it. Verify the server certificate and address on the clinic network, then enter the separate pairing code. The symbol uses QR version 3-L with four clear modules per side. Long addresses beyond 53 ASCII bytes fall back to the displayed link. Check the chosen chart before accepting any image.

## Verification

From the clinic directory, run `node --test tool/ops*.test.cjs tool/qr.test.cjs`. The Python integration test uses an isolated SQLite fixture and fictional data. The optional browser test needs Playwright and Chromium. Set `CHROME_PATH` to an existing browser executable when it is outside the usual paths. QR reference matrices cover IPv4, IPv6 and the maximum byte length.
