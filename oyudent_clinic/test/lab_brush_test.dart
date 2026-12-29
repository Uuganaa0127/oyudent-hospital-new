import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/hospital/lab_brush.dart';

void main() {
  test(
    'one drag fills gaps and skips background, repeated and hidden faces',
    () {
      final b = LabBrush(6);
      final ids = Int32List.fromList([0, 1, 1, -1, 2, 3, 4]);
      b.begin();
      expect(b.paint(ids, 7, 1, 0, 0, .5, 11), isTrue);
      expect(b.paint(ids, 7, 1, 6, 0, .5, 11), isTrue);
      expect(b.paint(ids, 7, 1, 0, 0, .5, 11), isFalse);
      b.end();
      expect(b.labels, [11, 11, 11, 11, 11, 0]);
      expect(b.count(11), 5);
      b.undo();
      expect(b.hasMarks, isFalse);
      expect(b.canUndo, isFalse);
      b.redo();
      expect(b.count(11), 5);
      expect(b.canRedo, isFalse);
    },
  );

  test('circle stays within its radius and separate drags do not connect', () {
    final b = LabBrush(9);
    final ids = Int32List.fromList(List.generate(9, (i) => i));
    b.begin();
    b.paint(ids, 3, 3, 1, 1, 1, 48);
    b.end();
    expect(b.labels, [0, 48, 0, 48, 48, 48, 0, 48, 0]);
    b.begin();
    b.paint(ids, 3, 3, 0, 0, 0, 21);
    b.end();
    b.begin();
    b.paint(ids, 3, 3, 2, 2, 0, 21);
    b.end();
    expect(b.labels[4], 48);
    expect(b.count(21), 2);
  });

  test(
    'overwriting, erasing and clearing preserve other teeth across undo',
    () {
      final b = LabBrush(4);
      final ids = Int32List.fromList([0, 1, 2, 3]);
      b.paint(ids, 4, 1, 0, 0, 1, 31);
      b.paint(ids, 4, 1, 3, 0, 1, 32);
      b.paint(ids, 4, 1, 1.5, 0, .5, 33);
      expect(b.labels, [31, 33, 33, 32]);
      expect(b.count(31), 1);
      b.undo();
      expect(b.labels, [31, 31, 32, 32]);
      b.redo();
      b.paint(ids, 4, 1, 0, 0, 1, 0);
      expect(b.labels, [0, 0, 33, 32]);
      b.undo();
      b.clear(33);
      expect(b.labels, [31, 0, 0, 32]);
      expect(b.canRedo, isFalse);
      b.undo();
      expect(b.labels, [31, 33, 33, 32]);
      b.redo();
      expect(b.count(33), 0);
    },
  );

  test('a cancelled change leaves redo intact and invalid FDI is rejected', () {
    final b = LabBrush(1);
    final ids = Int32List(1);
    b.paint(ids, 1, 1, 0, 0, 1, 11);
    b.undo();
    b.begin();
    b.paint(ids, 1, 1, 0, 0, 1, 12);
    b.paint(ids, 1, 1, 0, 0, 1, 0);
    b.end();
    expect(b.canUndo, isFalse);
    expect(b.canRedo, isTrue);
    expect(() => b.paint(ids, 1, 1, 0, 0, 1, 19), throwsArgumentError);
    b.redo();
    expect(b.labels, [11]);
  });

  test('long paint sessions retain a bounded undo history', () {
    final b = LabBrush(1);
    final ids = Int32List(1);
    for (var i = 0; i < 110; i++) {
      b.paint(ids, 1, 1, 0, 0, 1, i.isEven ? 11 : 12);
    }
    for (var i = 0; i < 80; i++) {
      expect(b.canUndo, isTrue);
      b.undo();
    }
    expect(b.canUndo, isFalse);
    expect(b.count(12), 1);
  });
}
