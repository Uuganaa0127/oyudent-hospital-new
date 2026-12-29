# Shift and leave planner

Open **Shifts & time off** in HR. Select a date and choose **Plan** next to a doctor. Set a single same-day shift and an optional full day or timed absence. The time shown under each name subtracts the portion of leave overlapping the shift. Editing an existing plan and turning both switches off offers **Remove plan**.

The planner reviews booked and checked-in visits for the selected day in the current clinic snapshot. Warnings distinguish missing shifts, appointments outside the shift and overlaps with leave. Adjacent endpoints do not overlap. A booking that straddles a leave boundary is flagged. Cancelled and completed visits are excluded. Refresh shared clinic data separately if a colleague has recently changed appointments.

## Shared clinic

Use one updated hospital server for the clinic and sign in on each PC. Administrators with HR and schedule access share plans for their selected branch. The planner uses the hospital's normal synchronization setting. **Reload plan** checks the server even when auto-sync is off. After another PC saves a change, a stale save stops without overwriting it. Reload and review the updated schedule before trying again. Shared changes require a server connection. A failed request never falls back to device preferences.

Each plan is a branch-specific `staffing` record keyed by its doctor and calendar day. Clearing a plan resets both intervals and preserves its ID. The planner adds no patient information or leave reasons to these records. The standard hospital audit records the saving account and branch.

## Demo mode

Demo plans stay in the current device's preferences. Clearing the app or browser storage removes them. A demo plan is never imported into a shared session. The demo checks for stale changes before saving but has no cross-window locking.

Plans do not block or move appointments, clock staff in or out, request approval or change payroll. Continue to use **HR attendance** for actual hours.

The Flutter entry point is `Staffing(store: store)` in `lib/staffing/staffing.dart`. Run `flutter test test/staffing_test.dart` after editing the planner. From `server/`, run `python -m unittest test_staffing test_staff` for authorization, validation and five-session conflict checks.
