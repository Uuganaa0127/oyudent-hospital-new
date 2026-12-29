// Run using flutter test tool/ui_preview_test.dart to review the real
// bilingual widget layout with synthetic data. No clinic profile is read.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/l10n/language.dart';
import 'package:oyudent_clinic/main.dart';
import 'package:oyudent_clinic/workforce/model.dart';

void main() {
  testWidgets('Desktop design review', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(1440, 1000);
    final fonts = FontLoader('Inter');
    for (final weight in [400, 500, 600, 700]) {
      fonts.addFont(rootBundle.load('assets/fonts/Inter-$weight.ttf'));
    }
    final icons = FontLoader('MaterialIcons')
      ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    await fonts.load();
    await icons.load();
    final now = DateTime.now();
    var sample = Clinic.demo(now);
    for (final id in [1, 2, 3, 4]) {
      sample = saveEmployee(sample, {
        'name': id == 4 ? 'Example Assistant' : dentists[id - 1],
        'role': id == 4 ? 'assistant' : 'doctor',
        'doctorId': id == 4 ? null : dentists[id - 1],
        'start': hrDay(DateTime(now.year, 1, 1)),
        'end': null,
        'licenseExpiry': id == 4
            ? null
            : hrDay(now.add(Duration(days: id == 2 ? 25 : 90))),
        'payType': id == 4 ? 'hourly' : 'monthly',
        'rate': id == 4 ? 14000 : 2500000,
        'leaveDays': 16,
      });
    }
    sample = requestLeave(sample, 2, hrDay(now), hrDay(now));
    sample = requestLeave(sample, 4, hrDay(now), hrDay(now));
    sample = decideLeave(sample, 2, approve: true);
    sample = sample.putRow('coordination', {
      'patient': 1,
      'dentist': dentists[0],
      'kind': 'recall',
      'subject': 'Example follow-up',
      'due': hrDay(now),
      'status': 'open',
      'history': [
        {
          'at': now.toUtc().toIso8601String(),
          'actor': 'Demo',
          'status': 'open',
          'dentist': dentists[0],
          'due': hrDay(now),
          'note': 'Confirm next appointment',
        },
      ],
    });
    clinicLanguage.setLocale(const Locale('en'));
    final key = GlobalKey();
    await t.pumpWidget(
      RepaintBoundary(
        key: key,
        child: ClinicApp(store: ClinicStore(sample, (_) async {})),
      ),
    );
    await t.pumpAndSettle();
    Future<void> capture(String name) async {
      await t.pumpAndSettle();
      final render =
          key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      await t.runAsync(() async {
        final image = await render.toImage();
        final data = await image.toByteData(format: ui.ImageByteFormat.png);
        final file = File('build/design-review/Oyudent-$name.png');
        await file.parent.create(recursive: true);
        await file.writeAsBytes(data!.buffer.asUint8List());
        image.dispose();
      });
    }

    await t.tap(find.text('Apps'));
    await capture('Workspace');
    await t.tap(find.textContaining('Leave requests ·'));
    await t.pumpAndSettle();
    await capture('Leave');
    await t.tap(find.text('Employees').first);
    await capture('Workforce');
    expect(t.takeException(), isNull);
  });
}
