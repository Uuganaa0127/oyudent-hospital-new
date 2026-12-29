# Workforce

Workforce is an English and Mongolian administrator workspace for one clinic at a time. Use fictional information in the demo and shared test server.

## Branch setup

Open **Workforce → Employees → Add employee**. Record the position, contract start and optional end, optional license expiry, annual leave allowance, and current monthly or hourly rate in whole MNT. Choose a doctor to use that person's completed attendance. Only one employee can link to each doctor in the same clinic. An employee profile grants no login permissions.

The directory flags missing doctor license dates, expired licenses and contracts, and expiration dates within 30 calendar days of the device date. Alerts are shown inside Workforce. They do not verify licensing or prevent scheduling.

## Leave

The pending request shortcut in Apps opens the earliest pending date. In Shift planner and Management, approved full-day leave for linked doctors overrides the effective hours for those dates. The original shift and partial absence remain intact. Review and move affected bookings separately.

Select a calendar day and choose **Request leave** for an employee. Enter both dates within the same calendar year and contract. For a period spanning New Year, submit one request per year. Each calendar day counts, including weekends and both endpoints.

- Pending and approved dates cannot overlap another pending or approved period for that employee.
- The calendar shows pending and approved absences by day. The review list covers the selected year. Check active booking warnings for linked doctors and coordinate changes in Booking and Shift planner separately.
- Approval deducts the full interval from that person's annual allowance. The allowance is the current profile value for each year, without accrual, proration or carryover. Pending requests do not consume the balance.
- Approval or rejection requires confirmation and is final. Rejected dates can be requested again. The same administrator can submit and decide. The recorded actor identifies the most recent action.

## Gross pay planning

Pay estimates cover employees with a contract in the selected month. Linked doctors use completed attendance within that month and contract. Midnight splits allocate minutes to the actual calendar days in this estimate. The separate attendance report groups shifts by start day. Open shifts are excluded. Unlinked staff start at zero hours.

**Adjust hours** accepts total decimal hours including overtime, the overtime portion, a percentage from 100 through 500, and standard monthly hours for monthly rates. Manual figures replace attendance for this preview. **Reset** returns to automatic figures. Changing periods or closing the page discards manual figures.

An hourly rate is used directly. A monthly rate is divided by the standard monthly hours. Multiply the resulting rate by regular hours plus overtime hours weighted by the selected percentage. Each employee's estimate is rounded to whole MNT before summing. Initial assumptions are 160 monthly hours, 8 regular hours per day and 150% for overtime. These are editable planning assumptions. Current profile rates apply even when reviewing earlier months.

No funds are posted. The preview omits deductions, taxes, social insurance, paid leave and historical pay rates. It does not establish entitlements or calculate statutory payroll. CSV files contain employee names and pay information. Save them in a private location.

## Integration

The existing shared clinic revision protects the branch-local tables `employees` and `leaveRequests`. Only administrators with HR access receive those tables. The preview uses the clinic's existing demo store or the selected shared branch. Server validation rejects deleted records, invalid doctor links, overlapping requests, allowance violations and attempts to revise a final decision. A stale edit requires refreshing and reviewing the branch.

Run `flutter test test/workforce_test.dart` from the Flutter project and `python -m unittest test_workforce` from the server directory.
