import 'dart:math' as math;
import 'dart:typed_data';

import 'lab_mesh.dart' show maxLabTriangles;

/// Row-major image. A face index of -1 marks the background. Other indices
/// refer directly to the input triangle order, including skipped triangles.
class LabProjection {
  const LabProjection(this.width, this.height, this.faces, this.light);

  final int width;
  final int height;
  final Int32List faces;
  final Uint8List light;
}

typedef LabProjectionInput = ({
  Float32List vertices,
  double yaw,
  double pitch,
  double zoom,
  double panX,
  double panY,
  int width,
  int height,
});

const _invalid = FormatException('Cannot display this scan.');

/// Orthographic projection, viewed from +Z with +Y up. Rotate about the
/// original bounding-box center, first around Y and then X (radians).
/// Pan is measured in output pixels, positive to the right and downward.
LabProjection projectLabMesh(LabProjectionInput input) {
  final w = input.width, h = input.height, points = input.vertices;
  if (w < 1 ||
      w > 1200 ||
      h < 1 ||
      h > 1200 ||
      points.length % 9 != 0 ||
      points.length > maxLabTriangles * 9 ||
      !input.yaw.isFinite ||
      !input.pitch.isFinite ||
      !input.zoom.isFinite ||
      input.zoom <= 0 ||
      input.zoom > 1024 ||
      !input.panX.isFinite ||
      !input.panY.isFinite) {
    throw _invalid;
  }
  final faces = Int32List(w * h)..fillRange(0, w * h, -1);
  final light = Uint8List(w * h);
  final result = LabProjection(w, h, faces, light);
  if (points.isEmpty) return result;

  var minX = points[0], minY = points[1], minZ = points[2];
  var maxX = minX, maxY = minY, maxZ = minZ;
  for (var i = 0; i < points.length; i += 3) {
    final x = points[i], y = points[i + 1], z = points[i + 2];
    if (!x.isFinite || !y.isFinite || !z.isFinite) throw _invalid;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  final cx = (maxX + minX) * .5,
      cy = (maxY + minY) * .5,
      cz = (maxZ + minZ) * .5;
  final dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
  final sy = math.sin(input.yaw), cyaw = math.cos(input.yaw);
  final sp = math.sin(input.pitch), cp = math.cos(input.pitch);
  // Fit the rotated bounds with a small border. Integer screen coordinates
  // below represent pixel centers, so pixel (0, 0) samples at (0.5, 0.5).
  final spanX = cyaw.abs() * dx + sy.abs() * dz;
  final spanY = cp.abs() * dy + sp.abs() * (sy.abs() * dx + cyaw.abs() * dz);
  if (spanX == 0 || spanY == 0) return result;
  final scale = .92 * input.zoom * math.min(w / spanX, h / spanY);
  final centerX = (w - 1) * .5 + input.panX;
  final centerY = (h - 1) * .5 + input.panY;
  final xx = scale * cyaw, xz = scale * sy;
  final yx = -scale * sp * sy, yy = -scale * cp, yz = scale * sp * cyaw;
  final zx = -scale * cp * sy, zy = scale * sp, zz = scale * cp * cyaw;
  final depth = Float64List(w * h);

  // Limit pathological STL files with many large superimposed triangles.
  // A vertex limit alone does not bound their pixel coverage.
  var budget = 64000000;
  for (var i = 0, face = 0; i < points.length; i += 9, face++) {
    final ax = points[i] - cx, ay = points[i + 1] - cy, az = points[i + 2] - cz;
    final bx = points[i + 3] - cx,
        by = points[i + 4] - cy,
        bz = points[i + 5] - cz;
    final cx0 = points[i + 6] - cx,
        cy0 = points[i + 7] - cy,
        cz0 = points[i + 8] - cz;
    final x0 = centerX + xx * ax + xz * az;
    final x1 = centerX + xx * bx + xz * bz;
    final x2 = centerX + xx * cx0 + xz * cz0;
    final left = math.max(0.0, math.min(x0, math.min(x1, x2)));
    final right = math.min(w - 1.0, math.max(x0, math.max(x1, x2)));
    if (left > right) continue;
    final y0 = centerY + yx * ax + yy * ay + yz * az;
    final y1 = centerY + yx * bx + yy * by + yz * bz;
    final y2 = centerY + yx * cx0 + yy * cy0 + yz * cz0;
    final top = math.max(0.0, math.min(y0, math.min(y1, y2)));
    final bottom = math.min(h - 1.0, math.max(y0, math.max(y1, y2)));
    if (top > bottom) continue;
    final startX = left.ceil(), endX = right.floor();
    final startY = top.ceil(), endY = bottom.floor();
    if (startX > endX || startY > endY) continue;

    final ux = x1 - x0, uy = y1 - y0, vx = x2 - x0, vy = y2 - y0;
    final determinant = ux * vy - uy * vx;
    final area = determinant.abs();
    if (area < 1e-10) continue;
    budget -= (endX - startX + 1) * (endY - startY + 1);
    if (budget < 0) throw _invalid;
    final z0 = zx * ax + zy * ay + zz * az;
    final uz = zx * bx + zy * by + zz * bz - z0;
    final vz = zx * cx0 + zy * cy0 + zz * cz0 - z0;
    final winding = determinant < 0 ? -1.0 : 1.0;
    final shade = _shade(
      (uy * vz - uz * vy) * winding,
      (uz * vx - ux * vz) * winding,
      area,
    );

    // Increment barycentric edge tests by one x step at a time. Include
    // shared edges to avoid holes, and interpolate depth at the sample.
    final du = vy * winding, dv = -uy * winding;
    final slopeU = uz / area, slopeV = vz / area;
    final epsilon = 1e-9 * area;
    for (var y = startY; y <= endY; y++) {
      var u = (startX - x0) * du - (y - y0) * vx * winding;
      var v = (startX - x0) * dv + (y - y0) * ux * winding;
      var pixel = y * w + startX;
      for (var x = startX; x <= endX; x++, u += du, v += dv, pixel++) {
        if (u < -epsilon || v < -epsilon || u + v > area + epsilon) continue;
        final z = z0 + u * slopeU + v * slopeV;
        if (faces[pixel] >= 0 && z <= depth[pixel]) continue;
        depth[pixel] = z;
        faces[pixel] = face;
        light[pixel] = shade;
      }
    }
  }
  return result;
}

// Camera-facing normal, diffuse upper-left key light and soft highlight.
int _shade(double x, double y, double z) {
  final inverse = 1 / math.sqrt(x * x + y * y + z * z);
  final diffuse = math.max(0.0, (-.38 * x - .49 * y + .78 * z) * inverse);
  var highlight = math.max(0.0, (-.20 * x - .26 * y + .94 * z) * inverse);
  highlight *= highlight;
  highlight *= highlight;
  highlight *= highlight;
  highlight *= highlight;
  return (73 + 138 * diffuse + 17 * z * inverse + 25 * highlight).round();
}
