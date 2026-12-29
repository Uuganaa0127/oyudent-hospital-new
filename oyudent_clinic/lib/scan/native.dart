import 'dart:ffi';
import 'dart:typed_data';
import 'dicom_import.dart';

@Native<Pointer<Void> Function()>(symbol: 'jaw_create')
external Pointer<Void> _create();
@Native<Void Function(Pointer<Void>)>(symbol: 'jaw_destroy')
external void _destroy(Pointer<Void> handle);
@Native<Pointer<Float> Function(Pointer<Void>, Int32, Int32, Int32)>(
  symbol: 'jaw_volume',
)
external Pointer<Float> _volume(Pointer<Void> handle, int x, int y, int z);
@Native<Pointer<Double> Function(Pointer<Void>)>(symbol: 'jaw_geometry')
external Pointer<Double> _geometry(Pointer<Void> handle);
@Native<Int32 Function(Pointer<Void>, Double, Int32)>(symbol: 'jaw_rebuild')
external int _rebuild(Pointer<Void> handle, double threshold, int limit);
@Native<Int32 Function(Pointer<Void>)>(symbol: 'jaw_triangles')
external int _count(Pointer<Void> handle);
@Native<
  Pointer<Uint8> Function(
    Pointer<Void>,
    Int32,
    Int32,
    Double,
    Double,
    Double,
    Int32,
  )
>(symbol: 'jaw_render')
external Pointer<Uint8> _render(
  Pointer<Void> handle,
  int width,
  int height,
  double yaw,
  double pitch,
  double zoom,
  int preview,
);
@Native<
  Pointer<Uint8> Function(
    Pointer<Void>,
    Int32,
    Int32,
    Int32,
    Int32,
    Double,
    Double,
  )
>(symbol: 'jaw_slice')
external Pointer<Uint8> _slice(
  Pointer<Void> handle,
  int plane,
  int index,
  int width,
  int height,
  double center,
  double window,
);

/// Owned by a single worker isolate. Keep the borrowed volume and pixel
/// buffers inside that isolate. Only the copied frame is sent to Flutter.
final class CpuStudy {
  Pointer<Void> _handle;
  final DicomVolume volume;
  CpuStudy._(this._handle, this.volume);

  factory CpuStudy.open(List<String> files) {
    final handle = _create();
    if (handle == nullptr) throw StateError('Unable to allocate a scan.');
    try {
      final volume = readDicom(
        files,
        allocate: (w, h, d) {
          final ptr = _volume(handle, w, h, d);
          if (ptr == nullptr) {
            throw const FormatException('Insufficient memory for this series.');
          }
          return ptr.asTypedList(w * h * d);
        },
      );
      _geometry(handle).asTypedList(12).setAll(0, [
        ...volume.origin,
        ...volume.basis.expand((axis) => axis),
      ]);
      return CpuStudy._(handle, volume);
    } catch (_) {
      _destroy(handle);
      rethrow;
    }
  }
  int rebuild(double threshold) {
    final status = _rebuild(_handle, threshold, 260);
    if (status != 0) {
      throw const FormatException(
        'Cannot reconstruct this scan. Check geometry and available memory.',
      );
    }
    return _count(_handle);
  }

  Uint8List pixels({
    required int width,
    required int height,
    required int view,
    required int index,
    required double center,
    required double window,
    required double yaw,
    required double pitch,
    required double zoom,
    required bool preview,
  }) {
    final ptr = view == 0
        ? _render(_handle, width, height, yaw, pitch, zoom, preview ? 1 : 0)
        : _slice(_handle, view - 1, index, width, height, center, window);
    if (ptr == nullptr) {
      throw const FormatException('Unable to render this view.');
    }
    final bytes = ptr.asTypedList(width * height * 4);
    if (view != 0 && volume.photo == 'MONOCHROME1') {
      for (var i = 0; i < bytes.length; i += 4) {
        if (bytes[i] == bytes[i + 1] && bytes[i] == bytes[i + 2]) {
          bytes[i] = bytes[i + 1] = bytes[i + 2] = 255 - bytes[i];
        }
      }
    }
    return bytes;
  }

  void dispose() {
    _destroy(_handle);
    _handle = nullptr;
  }
}
