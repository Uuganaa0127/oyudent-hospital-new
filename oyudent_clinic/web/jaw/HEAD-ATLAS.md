# Oyudent head atlas

## What the atlas shows

The offline atlas in `head-data.js` contains 165 reference surfaces, including 32 permanent teeth, the jaws and skull, muscles, joints, nerves and vessels. The viewer loads the geometry locally. The links below document its sources. Viewing the atlas requires no network connection or patient scan.

The separate `head-teeth.js` bundle adds 250 schematic surfaces on demand. Each of the 32 teeth has enamel, coronal and radicular dentin, cementum, a periodontal ligament, a pulp chamber and one or more root canals. The 58 canals illustrate selected configurations. Dental Scope generated these tissues from the outer tooth shapes and typical anatomical proportions. The model cannot establish a patient's canal count, position, patency or working length.

**For teaching and orientation only.** This generic model uses its own coordinate system. It has no registration to an individual's CBCT or oral scan. The displayed paths, shapes and distances cannot establish a patient's anatomy. Do not use them for diagnosis, nerve clearance measurements, surgical planning, or splint or guide fabrication.

Dental Scope fitted nerve and vessel paths to the reference jaws and adjusted dental branches to meet the tooth apices. It added schematic structures including superior alveolar nerves, several cranial nerve branches, mandibular canal envelopes and joint discs. It also modeled the maxillary sinuses and derived the four wisdom teeth from second molars. These choices illustrate typical relationships and omit individual variation.

## Credits and source licenses

- [Dental Scope](https://github.com/Yoosseph/dental-scope) by Yoseph and the Dental Scope contributors supplied the [source models](https://github.com/Yoosseph/dental-scope/tree/main/public/models) and `manifest.json`. The team selected and simplified the meshes, separated jaw structures, shaped the gingiva and fitted the neurovascular paths. See the [original credits](https://github.com/Yoosseph/dental-scope/blob/main/CREDITS.md) and [per-structure modifications](https://github.com/Yoosseph/dental-scope/blob/main/docs/assets.md). The original `core.glb` and `context.glb` carry CC BY-SA 2.1 Japan. The original `neurovascular.glb` carries CC BY-SA 4.0 International.
- [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) supplied the underlying anatomy through [Kevin M. Moerman's STL mirror](https://github.com/Kevin-Mattheus-Moerman/BodyParts3D). Dental Scope identifies this version as [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en).
- [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) by Lluís Vinent and contributors supplied the nerve and vessel centrelines under [CC BY-SA 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). Dental Scope extracted them from `Startup.blend` and published the [fitted paths](https://github.com/Yoosseph/dental-scope/blob/main/tools/pipeline/data/z-anatomy-neurovascular.json).
- The [32 tooth tissue models](https://github.com/Yoosseph/dental-scope/tree/main/public/models/teeth) from Dental Scope also carry [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). The [layer generation method](https://github.com/Yoosseph/dental-scope/blob/main/tools/pipeline/tooth_layers.py) describes the estimated tissue boundaries and canal paths.

> BodyParts3D, © The Database Center for Life Science licensed under CC Attribution-Share Alike 2.1 Japan

## Oyudent adaptation and reuse

Oyudent distributes the adapted atlas geometry in `head-data.js` and `head-teeth.js` under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). When redistributing the atlas, preserve these credits, source and license links, and the modification history. Indicate further changes and share adaptations under the same or a compatible license. This notice covers the atlas geometry only. The geometry comes without warranty or endorsement by its creators.

Oyudent converted the Y-up centimetre coordinates to an independent left-posterior-superior (LPS) frame in millimetres. It simplified dense surfaces while preserving the neurovascular triangle meshes, rounded vertex coordinates to a 0.01 mm grid and packed the geometry into a compressed JavaScript asset. The viewer recomputes surface normals for shading. The grid spacing describes storage precision only. It provides no measure of anatomical accuracy.

For the separate tooth bundle, Oyudent retained the original tissue names and FDI tooth numbers and marked every tissue as schematic. The simplifier targets 2,000 triangles per dense tissue surface and keeps extra detail where the error limit would be exceeded.

## Rebuilding the asset

Run the following command from the repository root with Node.js. The first path points to Dental Scope's `public/models` directory containing the three head GLBs, `manifest.json` and the `teeth/` subdirectory. Include all 32 `teeth/tooth-<FDI>.glb` files for quadrants 1–4 and positions 1–8. The second path points to an installed [meshoptimizer 0.24](https://www.npmjs.com/package/meshoptimizer/v/0.24.0) package directory containing `meshopt_decoder.js` and `meshopt_simplifier.js`.

```sh
node oyudent_clinic/tool/prepare_atlas.cjs "path/to/dental-scope/public/models" "path/to/node_modules/meshoptimizer"
```

The script writes `head-data.js` (`OyudentHeadData`) and `head-teeth.js` (`OyudentToothData`) to both `cbct-jaw-studio/` and `oyudent_clinic/web/jaw/`. Each object records the input GLB SHA-256 hashes in `hashes` and the source classification for each surface in `parts`. The script reads no patient data.
