import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/staffing/plan.dart';
import 'package:oyudent_clinic/workspace/management_overview.dart';

void main() {
  final day = DateTime(2027, 1, 2);
  setUpAll(() => initializeDateFormatting('mn'));
  tearDown(() {
    clinicLanguage.setLocale(const Locale('en'));
  });

  ClinicStore example({bool demo = false}) {
    final session = HospitalSession()
      ..user = 'test'
      ..role = 'admin'
      ..branch = 1
      ..branchName = 'Office 1'
      ..scopes = {
        'hr',
        'team',
        'billing',
        'stock',
        'lab',
        'schedule',
        'records',
      };
    final data = Clinic(
      const [Patient(1, 'Never displayed', '00000000')],
      [
        Visit(
          1,
          1,
          dentists[0],
          'Initial',
          DateTime(2027, 1, 2, 12),
          30,
          Stage.booked,
        ),
        Visit(2, 1, dentists[1], 'Initial', day, 45, Stage.finished),
        Visit(3, 1, dentists[2], 'Initial', day, 60, Stage.arrived),
        Visit(4, 1, dentists[0], 'Initial', day, 60, Stage.cancelled),
        Visit(
          5,
          1,
          dentists[0],
          'Initial',
          DateTime(2027, 1, 1),
          60,
          Stage.booked,
        ),
      ],
      branchId: 1,
      tables: const {
        'invoices': [
          {
            'id': 1,
            'amount': 100000,
            'date': '2026-12-11',
            'installments': [
              {'due': '2027-01-01', 'amount': 40000},
              {'due': '2027-01-02', 'amount': 30000},
              {'due': '2027-02-02', 'amount': 30000},
            ],
          },
          {'id': 2, 'amount': 60000, 'date': '2027-01-02'},
        ],
        'payments': [
          {'amount': 25000, 'invoice': 1, 'date': '2027-01-02T09:00:00'},
          {'amount': 5000, 'invoice': 1, 'date': '2026-12-29'},
        ],
        'lab': [
          {'stage': 'In production', 'due': '2027-01-01'},
          {'stage': 'Fitted', 'due': '2027-01-01'},
        ],
        'stock': [
          {'quantity': 2, 'minimum': 3, 'expiry': '2026-12-31'},
          {'quantity': 0, 'minimum': 3, 'expiry': '2026-12-31'},
        ],
        'attendance': [
          {'dentist': 'Dr. Anu', 'outAt': null},
        ],
      },
    );
    final snapshot = withSharedPlan(
      data,
      day,
      dentists[0],
      DoctorPlan(shift: RosterPeriod(540, 1080), leave: RosterPeriod(720, 840)),
    );
    return ClinicStore(snapshot, (_) async {}, session: demo ? null : session);
  }

  Future<void> show(
    WidgetTester t,
    ClinicStore store, {
    double width = 1200,
  }) async {
    await t.binding.setSurfaceSize(Size(width, 950));
    addTearDown(() => t.binding.setSurfaceSize(null));
    await t.pumpWidget(
      MaterialApp(
        theme: clinicTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: ManagementOverview(store: store, asOf: day),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  test(
    'payments for prior invoices count today, only remaining overdue installments qualify',
    () {
      final data = BranchBalances(example().clinic, day);
      expect(data.billedToday, 60000);
      expect(data.collectedToday, 25000);
      expect(data.outstanding, 130000);
      expect(data.overdue, 10000);
    },
  );

  test('monthly and annual periods roll over only after their due date', () {
    expect(upcomingReport(day, annual: false).key, '2026-12');
    expect(upcomingReport(DateTime(2027, 1, 3), annual: false).key, '2027-01');
    expect(upcomingReport(DateTime(2027, 1, 10), annual: true).key, '2026');
    expect(upcomingReport(DateTime(2027, 1, 11), annual: true).key, '2027');
  });

  testWidgets('branch activity and conflict filter update after refresh', (
    tester,
  ) async {
    final store = example();
    await show(tester, store);
    expect(find.text('Management dashboard'), findsOneWidget);
    expect(find.text('Never displayed'), findsNothing);
    expect(find.textContaining('Today’s visits  3'), findsOneWidget);
    expect(find.textContaining('Waiting  1'), findsOneWidget);
    expect(find.textContaining('With leave  1'), findsOneWidget);
    expect(find.textContaining('Clocked in  1'), findsOneWidget);
    expect(find.text('₮10,000'), findsOneWidget);
    expect(find.text('₮130,000'), findsOneWidget);
    expect(find.text('Monthly · 2026-12'), findsOneWidget);
    expect(find.text('Late lab orders'), findsOneWidget);
    expect(find.text('Expired lots on hand'), findsOneWidget);
    expect(find.text('Uncovered bookings  2'), findsOneWidget);
    await tester.tap(find.byType(FilterChip));
    await tester.pumpAndSettle();
    expect(find.text(dentists[1]), findsNothing);
    await store.update(
      (c) => withSharedPlan(
        c,
        day,
        dentists[0],
        DoctorPlan(shift: RosterPeriod(540, 1080)),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Uncovered bookings  1'), findsOneWidget);
    expect(find.text(dentists[0]), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('only matching admin sessions are shown', (tester) async {
    expect(ManagementOverview.allowed(example(demo: true)), isFalse);
    final store = example();
    store.session!.branch = 2;
    expect(ManagementOverview.allowed(store), isFalse);
    store.session!
      ..branch = 1
      ..role = 'reception';
    await show(tester, store);
    expect(find.text('Management dashboard'), findsNothing);
    expect(find.text('₮10,000'), findsNothing);
  });

  testWidgets(
    'Mongolian mobile view shows only the selected clinic’s totals after a switch',
    (tester) async {
      clinicLanguage.setLocale(const Locale('mn'));
      final store = example();
      await show(tester, store, width: 320);
      expect(find.text('Удирдлагын самбар'), findsOneWidget);
      expect(find.textContaining('12:00–14:00'), findsOneWidget);
      expect(find.text('₮130,000'), findsOneWidget);
      expect(find.textContaining('Office 1'), findsOneWidget);
      final next = example();
      next.session!
        ..branch = 2
        ..branchName = 'Office 2';
      next.clinic = const Clinic([], [], branchId: 2);
      await show(tester, next, width: 320);
      expect(find.textContaining('Office 2'), findsOneWidget);
      expect(find.textContaining('Office 1'), findsNothing);
      expect(find.text('₮130,000'), findsNothing);
      expect(find.textContaining('Өнөөдрийн үзлэг  0'), findsOneWidget);
      expect(find.textContaining('12:00–14:00'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
