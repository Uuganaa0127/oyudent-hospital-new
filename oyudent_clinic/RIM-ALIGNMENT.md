# Rim alignment and Smile

Open **Rim alignment** (Хоршилт) in Oyudent Ortho or Jaw Studio. The current study stays open. Pause camera work before switching. **MN** and **EN** change language. Use fictional images for training. The software has no clinical validation.

## One case at a time

The three rim views open with synthetic diagrams. **Start blank assessment** clears the examples. The Smile shortcut opens an empty Smile view. Choose **Open photo** or drop a JPEG, PNG or WebP onto the selected view. Use the patient’s left and right for profiles. Check that all four views show the same test case. Clear the entire assessment before changing cases.

| View | Teal marks 1 and 2 | Amber marks 3 and 4 |
| --- | --- | --- |
| Front | Both pupil centers | Two ends of the same straight front edge of the Fox plate |
| Left or right profile | Inferior border of the nasal ala and the selected tragus point | Two separated points along one visible edge of the same wing |
| Smile | Both pupil centers in a separate frontal smiling photograph | The two corners of the lips |

For a profile, select the superior border, midpoint or inferior border before placing mark 2. Changing this selection clears the second point on an imported photo. Practice diagrams move it automatically. Drag each point or select it and use the arrow keys. Shift plus an arrow moves 10 source pixels. Zoom has no effect on measurements.

The dashed line parallels the teal reference through the midpoint of the amber line. The main reading is the smaller 2D angle between the lines, from 0° to 90°. Slopes are clockwise from the image horizontal, modulo 180°. A zero reading means the lines project as parallel in this photograph. The profile reference is the selected representation of Camper’s line. The line between lip corners is a separate facial observation and cannot establish an occlusal plane.

Check the camera angle, head orientation and plate seating. A photograph cannot establish rim height, depth, three-dimensional position or clinical acceptability. No adjustment, ideal angle or treatment threshold is prescribed.

## Checking placement

- **Suggest eyes** and **Suggest eyes & lips** use the bundled MediaPipe Face Landmarker on one front-facing image. Iris centers approximate pupil centers. Inspect the purple marks against the photograph. Reflections, eyelids, facial rotation, occlusion or a second person can affect detection. Use manual placement when needed.
- **Fit Fox edge** looks for a straight contrast edge near marks 3 and 4. Place the marks far apart on the same visible plate border first. The fitter checks gradient direction and spatial coverage, then refits a line through the consistent observations. Support counts agreeing sample columns. RMS is their root mean square residual in original pixels. A low residual can still describe the wrong edge. The fitter can reject short, indistinct or competing edges.
- **Use suggestion** commits the preview. **Dismiss** leaves the marks untouched. You can still drag points or undo. Pending suggestions never affect angles or files.
- **Point movement** shows the sensitivity of the angle to moving each endpoint by up to the selected radius in source pixels. For segment length L and radius R, the line can rotate by up to asin(2R/L) when L exceeds 2R. The two bounds add and the displayed range is clipped to 0°–90°. A bound covering all angles is flagged. The radius is a user assumption. This range excludes perspective, pose, model error and camera distortion. It has no statistical confidence level.
- **Trace again** hides the first set of marks and locks the selected tragus point. Repeat all four placements. The gap compares signed differences modulo 180°, so opposite tilts of +5° and −5° give a 10° gap. This checks repeatability on one image. Reusing the same automated suggestion may reproduce the same error. **Restore first trace** replaces the repeat and can be undone.

## Preview tooth shapes

In **Smile**, mark the two lip corners manually or review and accept the suggested points. **Preview tooth shapes** shows an enlarged crop of the same image. The six illustrated upper front teeth follow the marked lip line. Choose **Rounded**, **Square** or **Tapered**. Adjust the combined width, horizontal and vertical position and opacity. One percent of position or width corresponds to one percent of the marked lip span.

Hold **Hold for original** with a pointer, or focus it and hold Space or Enter, to see the unaltered crop. Release to compare. **Reset preview** restores the initial settings. Closing the dialog clears the preview and its adjustments. It leaves every landmark, angle and export unchanged.

This is a visual illustration. It uses neither a scan nor an estimate of the underlying anatomy. Shapes can overlap the lips and do not predict the outcome of treatment.

## Files and privacy

**Save image** exports the current annotated photo, including the whole face, to an unencrypted PNG after confirmation. **Save summary** exports a PNG with measurements only. **Angles CSV** exports completed views with reference choice, target label, signed and acute angles, movement radius, sensitivity bounds, first trace and gap when available, and marking methods. The target angle column is now named `target_clockwise_deg` to accommodate both lip and Fox lines. Decimal places record calculations only. Keep all exports private.

When opened from a linked chart photo, **Review for chart** sends the current numeric reading to the in-app review dialog. The clinician checks the source and selects **Sign and save** to write a new history entry. The session keeps photos and landmarks in memory. Closing discards unsaved marks and previews. See [the sign-off guide](HOSPITAL-1.md#review-a-measurement-in-the-chart) for the retry workflow.

Only the original linked view can submit a measurement. Changing to another view, opening a local replacement, starting an unfinished repeat or leaving an unreviewed suggestion blocks that transfer. The chart compares signed angle differences modulo 180 degrees on matching source, view, tragus definition and pixel radius. The saved sensitivity bound assumes the specified endpoint radius in original image pixels.

## Integration

The ordinary entry is jaw/rim.html with an optional #mn fragment. Use #smile or #smile-mn to start on the empty Smile tab. Once the embedded tool sends oyudent-rim-ready, the same-origin parent can send one oyudent-rim-photo message to that frame with an ArrayBuffer in bytes and a MIME string in mime. Use view front, left, right or smile plus a fresh 32-hex-character linkId to enable chart review. The parent checks frame, origin, link and report structure, then supplies the authenticated chart and attachment IDs. The filename is ignored. A valid photo needs confirmation before it can replace marks. The tool rejects foreign sources, mismatched file signatures, invalid decodes, images over 16 MiB or 25 megapixels and sides under 96 pixels.

Serve the same-origin jaw/rim-landmarks-worker.js and existing jaw/vendor/mediapipe assets with a JavaScript MIME type for scripts, application/wasm for WebAssembly and application/octet-stream for face_landmarker.task. This optional feature requires Web Workers, transferable ImageBitmap, CPU-compatible WebAssembly SIMD and a browser supporting the bundled Vision runtime. It requests no camera access and uses no CDN. The worker stops after one image, a timeout or cancellation. Manual placement remains available if loading or inference fails.

## Verification

Use Node 22 or newer in oyudent_clinic.

```sh
node --test tool/rim*.test.cjs
```

In the deterministic strip test, the line fitter returned results for all 120 synthetic strips. Mean absolute angular error changed from 0.3898° for the perturbed starting lines to 0.0047° after fitting. The maximum fitted error was 0.0183°. Each strip contains an ideal straight edge with synthetic noise, blur, an obscured central section and one of two polarities. Separate tests cover rejection cases and 5,000 bounded sets of endpoint displacements. These tests do not evaluate clinical photographs, face detection, user behavior or camera calibration.

The editable practice illustrations are in tool/rim-art. Export the full page of each SVG as a 1000 × 760 PNG in web/jaw. For a source build, follow MAC-INTEGRATED.md. The legacy resource updater in tool/mac/update_rim.cjs is specific to the pinned universal 0.3.0 release.

## Research context

- [A Study of Parallelism of the Occlusal Plane and Ala-Tragus Line](https://pmc.ncbi.nlm.nih.gov/articles/PMC3463096/) compared three posterior landmarks. Recording the chosen point prevents comparisons across different definitions.
- [Evaluation of Facial Asymmetry Using Digital Photographs with Computer Aided Analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC3332314/) informed the separate frontal smiling view and lip-corner comparison.
- [Accuracy and reliability of 2-dimensional photography versus 3-dimensional soft tissue imaging](https://pubmed.ncbi.nlm.nih.gov/32206616/) motivated reporting repeatability separately from imaging accuracy.
- [Modified Fox plane technique](https://pmc.ncbi.nlm.nih.gov/articles/PMC10209776/) describes the instrument and the frontal and profile comparisons.

These papers supply context for the controls. They do not validate the edge fitter, model, thresholds or app.
