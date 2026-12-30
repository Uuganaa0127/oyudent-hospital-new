# Arch measurements in Ortho and Auto Splint

This local viewer supports engineering review with test STLs and a generated practice pair. Clinical accuracy, treatment outcomes and device fit have not been validated. Do not use the output for diagnosis, treatment, bite adjustment or manufacturing.

## Review a pair

1. Open Arch measurements in the studio. Check the source label. **Practice pair** means two synthetic surfaces. If the hospital passes an upper arch, it becomes the reference and the initial viewing axis is −Z. A single lower arch starts at +Z. These are starting directions only.
2. To use other data, open a reference STL and optionally add an opposing STL. Use millimetres. STL carries no reliable unit declaration. Confirm both belong to the same test case and were exported in the same registered coordinate system. The viewer preserves coordinates and cannot recover a missing bite registration.
3. Choose a signed axis from the reference towards the opposing surface. Adjust the two tilts, check both views, verify orientation in the source program and confirm the pair. Changes to the analysis grid or axis reset the picks and require another check for imported pairs.
4. Use **3D calipers** to select two visible reference points. Repeat to compare readings or undo an imprecise pick. The measured length is the straight 3D chord between sampled points. Screen projection, path along a surface and arch perimeter are different measurements.
5. In **Axial gaps**, click a location or slide the row control. Check the cross section and coverage before reading area summaries. The vertical and horizontal scales differ. Repeat the measurement on a finer grid to check sampling sensitivity.
6. Export CSV to preserve measurements and settings. It omits raw coordinates, meshes, filenames and patient identifiers. Treat geometric information as sensitive. The viewer retains the case only in memory and does not upload scans or change the source models.

## Chart review

In **Patients → Files & studios**, open an attached STL or registered pair in Arch measurements. Use **Review for chart** after completing a distance pair or confirming the two arches. A two-arch review requires an overlap region. After changing projection, check the views and confirm again. Replacing either model with a local file disconnects chart review.

The review sends the readings to the parent window. **Sign and save** appends the measured chords, projection axis, tilts, pitch and any paired band and negative areas to the chart. The viewer never writes a chart by itself. See [the review guide](HOSPITAL-1.md#review-a-measurement-in-the-chart).

A [study of virtual interocclusal registration](https://pubmed.ncbi.nlm.nih.gov/29961618/) reported that the registration location affected apparent contacts. For repeat comparisons we keep the original files and sampling settings fixed. Results on separately acquired registrations need independent review.

## Interpretation

The reference projected bounding box defines a square-pitch grid. At each cell centre, barycentric interpolation evaluates triangles along the selected direction. From reference hits take the maximum axial coordinate and from opposing hits take the minimum. Their signed difference is the opposing coordinate minus the reference coordinate. No surface normals, guessed points or filled holes enter that calculation.

- **Negative** values mean the two sampled envelopes reverse order along a ray. Reversed axes, registration errors and overlapping geometry can all cause this result. It does not establish a physical intersection.
- **Within band** covers differences from zero through the selected limit. The default is 0.10 mm for exploration. A 1e−9 mm tolerance handles floating point equality. Negative samples are counted separately.
- **Projected areas** count cells times squared pitch. Coverage is the share of reference hits with a matching opposing hit. Rays missing one arch contribute to neither area. Small features can fall between samples. These values cannot measure force, true surface area, appliance thickness or shortest 3D distance.
- **Sensitivity** recomputes the band with the opposing model translated by ±0.10 mm along the selected direction. This simple perturbation illustrates pose dependence. It does not estimate scanner uncertainty or certify registration.

For resource limits the viewer accepts single-solid ASCII up to 12 MiB and binary STL up to 32 MiB, at most 660,000 faces per model. It skips degenerate faces, rejects invalid coordinates, and bounds raster work per model. Edge-on views, extreme scales and excessive triangle overlap can require another view or a smaller test file.

## Evidence informing the design

- [Gintaute et al., Precision of maxillo-mandibular registration with intraoral scanners in vitro](https://doi.org/10.1016/j.jpor.2019.05.006) compared registrations and considered a 0.1 mm interval and penetrations. We expose an adjustable interval and separate signed categories. Their study metrics and this projected area are not interchangeable.
- [Sources of error in maximum intercuspation from complete dentate full-arch intraoral scans in vitro](https://pubmed.ncbi.nlm.nih.gov/34553893/) motivated preserving paired coordinates and asking the operator to check registration.
- [A novel method for testing accuracy of bite registration using intraoral scanners](https://pmc.ncbi.nlm.nih.gov/articles/PMC10387426/) motivated showing the effect of a relative pose change alongside a colour map.
- [Reproducibility and reliability of dental arch measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC11684092/) motivated repeat landmark picks. Consecutive measurement differences do not establish reproducibility without a controlled protocol.

## Reproduce the numerical checks

Run `node --test tool/precision.test.cjs` from `oyudent_clinic`. Tests cover both STL encodings, malformed input, layered surfaces, missing rays, signed classification, tilted coordinate systems, 3D distances, embedded case delivery and CSV output.

For two synthetic planes with different slopes, the independent analytic line–plane solution and sampled gap agreed to within 1e−9 mm on 130,219 paired rays across three tilts and three grid resolutions. This checks arithmetic on generated double-precision inputs only. It excludes scanner and registration errors, STL quantisation, landmark selection and operator variability.

In the generated +Z example with a 0.10 mm band, changing the grid produced the following estimates.

| Long edge in cells | Pitch (mm) | Within band (mm²) | Negative (mm²) |
|---:|---:|---:|---:|
| 384 | 0.1566 | 58.89 | 30.83 |
| 640 | 0.0940 | 58.52 | 31.07 |
| 1024 | 0.0587 | 58.66 | 31.03 |

The next validation step is a blinded comparison against independently measured reference models and repeated registrations, with repeat landmark placement by multiple operators. Report signed bias, limits of agreement, repeatability and missing coverage separately for each workflow.
