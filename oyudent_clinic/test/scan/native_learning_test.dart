import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/native_learning.dart';
import 'package:oyudent_clinic/scan/dicom_import.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

import 'dicom_import_test.dart' show fixture;

void main() {
  const key = 'oyudent.scan.threshold.v1';
  setUp(() {
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
  });
  DicomVolume scan(int n) {
    final folder = Directory.systemTemp.createTempSync('native-learning');
    try {
      final file = File('${folder.path}/scan.dcm')
        ..writeAsBytesSync(fixture(slope: '$n'));
      return readDicom([file.path]);
    } finally {
      folder.deleteSync(recursive: true);
    }
  }

  test('No demo reads or writes, cancellation and local opt-in', () async {
    final learner = NativeLearning();
    final prefs = SharedPreferencesAsync();
    await prefs.setString(key, 'invalid data');
    expect(learner.enabled, false);
    await learner.enable(null);
    expect(learner.canSave, false);
    await expectLater(learner.save(4), throwsStateError);
    await expectLater(
      learner.enable(thresholdFeatures(scan(1))),
      throwsFormatException,
    );
    await learner.clear();
    final query = learner.enable(thresholdFeatures(scan(1)));
    learner.disable();
    await query;
    expect(await prefs.getString(key), isNull);
    expect(learner.canSave, false);
  });
  test(
    'Dart to native predictions, repeat reviews, validation and clear',
    () async {
      final learner = NativeLearning();
      final prefs = SharedPreferencesAsync();
      for (var i = 1; i <= 4; i++) {
        final volume = scan(i);
        final ctx = thresholdFeatures(volume);
        final state = await learner.enable(ctx);
        expect(state.count, i - 1);
        final value =
            volume.windowLow + (volume.windowHigh - volume.windowLow) * .7;
        if (i > 1) expect(state.suggestion, closeTo(value, 1e-7));
        final saved = await learner.save(value);
        expect(saved.saved, true);
        expect((await learner.save(value)).count, i);
      }
      final approved = await learner.enable(thresholdFeatures(scan(5)));
      expect(approved.checked, 4);
      expect(approved.held, false);
      for (var i = 1; i <= 4; i++) {
        final volume = scan(i);
        await learner.enable(thresholdFeatures(volume));
        await learner.save(volume.threshold);
      }
      final declined = await learner.enable(thresholdFeatures(scan(5)));
      expect(declined.held, true);
      expect(declined.suggestion, isNull);
      final data = jsonDecode((await prefs.getString(key))!) as Map;
      expect(data.keys.every((k) => k.length == 64), isTrue);
      expect(data.values.every((v) => v.length == 8), isTrue);
      await learner.clear();
      expect(await prefs.getString(key), isNull);
    },
  );
}
