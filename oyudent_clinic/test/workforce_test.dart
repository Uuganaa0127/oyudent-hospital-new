import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/attendance_model.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/workforce/model.dart';
import 'package:oyudent_clinic/workforce/workforce.dart';

HrRow employee({String name = 'Ada'}) => {
  'name': name,
  'role': 'doctor',
  'doctorId': 'Dr. Anu',
  'start': '2026-01-01',
  'end': null,
  'licenseExpiry': '2026-04-18',
  'rate': 10000,
  'payType': 'hourly',
  'leaveDays': 3,
};

void main() {
  setUpAll(() => initializeDateFormatting('mn'));
  tearDown(() => clinicLanguage.setLocale(const Locale('en')));
  const empty = Clinic([], []);
  test('Only demo and a matching branch admin with HR can open profiles', () {
    final api = HospitalSession()
      ..role = 'admin'
      ..branch = 1
      ..scopes = {'hr'};
    final s = ClinicStore(empty.copy(branchId: 1), (_) async {}, session: api);
    expect(Workforce.allowed(s), isTrue);
    api.role = 'doctor';
    expect(Workforce.allowed(s), isFalse);
    api.role = 'admin';
    api.branch = 2;
    expect(Workforce.allowed(s), isFalse);
    api.branch = 1;
    api.scopes = {};
    expect(Workforce.allowed(s), isFalse);
  });

  test(
    'Alert window, calendar-day overlap, pending decisions and balances',
    () {
      final base = saveEmployee(empty, employee());
      expect(hrAlerts(employee(), DateTime(2026, 3, 18)), isEmpty);
      expect(hrAlerts(employee(), DateTime(2026, 3, 19)), hasLength(1));
      expect(
        hrAlerts(employee(), DateTime(2026, 4, 19)),
        contains('License expired'),
      );
      expect(() => saveEmployee(base, employee()), throwsFormatException);
      expect(
        () => requestLeave(base, 1, '2026-02-29', '2026-03-01'),
        throwsFormatException,
      );
      expect(
        () => requestLeave(base, 1, '2026-12-31', '2027-01-01'),
        throwsFormatException,
      );
      final pending = requestLeave(base, 1, '2026-04-02', '2026-04-04');
      expect(leaveUsed(pending, 1, 2026), 0);
      expect(
        () => requestLeave(pending, 1, '2026-04-04', '2026-04-05'),
        throwsFormatException,
      );
      final approved = decideLeave(pending, 1, approve: true);
      expect(leaveUsed(approved, 1, 2026), 3);
      expect(leaveUsed(approved, 1, 2027), 0);
      expect(
        () => decideLeave(approved, 1, approve: false),
        throwsFormatException,
      );
      expect(
        () => saveEmployee(approved, {...employee(), 'id': 1, 'leaveDays': 2}),
        throwsFormatException,
      );
      final second = requestLeave(approved, 1, '2026-04-05', '2026-04-05');
      expect(
        () => decideLeave(second, 2, approve: true),
        throwsFormatException,
      );
      final rejected = decideLeave(second, 2, approve: false);
      expect(
        requestLeave(
          rejected,
          1,
          '2026-04-05',
          '2026-04-05',
        ).rows('leaveRequests'),
        hasLength(3),
      );
    },
  );

  test(
    'Closed attendance split over midnight, overtime, manual pay and safe CSV',
    () {
      var c = saveEmployee(empty, employee(name: '=FORMULA()'));
      final now = DateTime(2026, 6);
      final april = DateTime(2026, 4), may = DateTime(2026, 5);
      c = recordShift(
        c,
        dentist: 'Dr. Anu',
        start: DateTime(2026, 4, 30, 15),
        end: DateTime(2026, 5, 1, 1),
        reason: 'Test',
        now: now,
      );
      c = recordShift(
        c,
        dentist: 'Dr. Anu',
        start: DateTime(2026, 5, 3, 7),
        end: null,
        reason: 'Open',
        now: now,
      );
      final data = estimates(c, april, {});
      expect(data.single.hours.overtime, 60);
      expect(data.single.gross, 95000);
      expect(estimates(c, may, {}).single.gross, 10000);
      const manual = PayHours(600, 120, factor: 200, manual: true);
      expect(estimates(c, may, {1: manual}).single.gross, 120000);
      expect(
        manual.gross({...employee(), 'payType': 'monthly', 'rate': 1600000}),
        120000,
      );
      expect(
        () => const PayHours(60, 61).gross(employee()),
        throwsFormatException,
      );
      final csv = utf8.decode(payCsv('Main, "A"', april, data));
      expect(csv, contains("'=FORMULA()"));
      expect(csv, contains('"Main, ""A"""'));
      expect(csv, contains('95000'));
    },
  );

  for (final mobile in [false, true]) {
    testWidgets(
      'Create profile, review leave and adjust pay • mobile=$mobile',
      (tester) async {
        if (mobile) clinicLanguage.setLocale(const Locale('mn'));
        await tester.binding.setSurfaceSize(
          Size(mobile ? 320 : 880, mobile ? 700 : 890),
        );
        addTearDown(() => tester.binding.setSurfaceSize(null));
        final s = ClinicStore(empty, (_) async {});
        await tester.pumpWidget(
          MaterialApp(
            theme: clinicTheme(),
            home: Scaffold(
              body: SingleChildScrollView(child: Workforce(store: s)),
            ),
          ),
        );
        Future<void> press(String en, String mn) async {
          final f = find.text(hrText(en, mn)).last;
          await tester.ensureVisible(f);
          await tester.pumpAndSettle();
          await tester.tap(f);
          await tester.pumpAndSettle();
        }

        await press('Add employee', 'Ажилтан нэмэх');
        await tester.enterText(find.byType(TextFormField).first, 'Demo');
        await tester.enterText(find.byType(TextFormField).at(1), '10');
        await tester.enterText(find.byType(TextFormField).at(2), '1600000');
        await press('Save profile', 'Хадгалах');
        expect(s.clinic.rows('employees').single['rate'], 1600000);
        await press('Leave', 'Амралт');
        await press('Request leave', 'Амралт хүсэх');
        await press('Submit request', 'Хүсэлт илгээх');
        await press('Approve', 'Зөвшөөрөх');
        await press('Confirm', 'Батлах');
        expect(s.clinic.rows('leaveRequests').single['status'], 'approved');
        await press('Pay estimates', 'Цалингийн тооцоо');
        await press('Adjust hours', 'Цаг өөрчлөх');
        await tester.enterText(find.byType(TextFormField).first, '8');
        await press('Apply estimate', 'Тооцоолох');
        expect(find.textContaining('80,000'), findsNWidgets(2));
        expect(tester.takeException(), isNull);
      },
    );
  }
}
