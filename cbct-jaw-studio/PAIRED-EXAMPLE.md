# DenCT teaching case

Open the web hospital's **CBCT** workspace without a linked record, or open Jaw Studio directly. When the optional local study is installed, the first view shows a de-identified CBCT with the corresponding upper and lower intraoral scans. Select **Explore layers** (Давхаргууд) to isolate a structure or adjust its opacity. **Raw CBCT** switches the 3D reconstruction back to the threshold surface. The three slice images always use the original volume.

**Scan outlines** draws the registered upper surface in turquoise and the lower one in violet. **Original fit** uses the supplied registration, which has a visible offset. The default **Refined fit** uses separate rigid transformations fitted offline to predicted crown surfaces with iterative closest point registration. These two matrices in `paired-case.js` apply only to this exact study. They preserve the source meshes. Neither alignment establishes an accurate bite or clinical registration.

The precomputed ToothFairy2 Dataset119 output is unverified. The installed case produced 25 candidate tooth labels and 9 other labels. Tooth 36 has a particularly small prediction. The display keeps only the largest 26-connected component of each predicted mandibular canal to suppress disconnected fragments. These labels represent estimates of bony channels. No nerve fibers were traced. Metal artifacts, missing labels and false positives limit interpretation. This case is for demonstrating the software only.

**DenCT example** (DenCT жишээ) reloads the downloaded CBCT and both oral scans. Loading a DICOM series clears both example arches and predictions. Selecting the example from a personal study opens it in a separate tab to preserve your work. Linked records skip the teaching case entirely. The example is excluded from local case learning.

## Trying the four Design tools

Use **Design** on the DenCT panel or in the sidebar. Switch designs at the top of either editor. The study stays open. All four designs use this de-identified case’s oral meshes and models trained on synthetic examples. The sites and unit counts are teaching defaults. They do not establish which teeth need treatment.

- **AI Crown** uses the predicted tooth regions to offer an anatomical copy. Select an estimated FDI number or click a marked tooth. The original scan contains no verified preparation line. The preview includes estimated inner relief. Its shape and clearance are unverified.
- **AI Veneer** starts at an upper central incisor. Select the lower arch for a second example. The camera faces the veneer and shows its position relative to neighboring teeth.
- **AI Bridge** starts with four units across a lower gap. **AI RPD** uses two replacement teeth in the same space. The viewer rejects an unsupported automatic span across the upper palate.

**Generate** repeats the calculation and updates the generation number. Drag to rotate the 3D result, or use the rotation buttons. For a bridge or RPD, select one tooth and increase its height by 0.1 mm, then compare **Undo** and **Redo**. Choose a different **Clasp reach** to regenerate the RPD. A fresh generation replaces manual brush edits. **Suggest site** restores the case landmarks. **Show scan** toggles neighboring anatomy. The model coverage percentage describes support at outer vertices. It does not measure fit or accuracy. All four editors accept a matching encrypted lab model. **Export STL** saves just the generated restoration in its original oral scan coordinate frame, in millimetres. Compare it with that arch in a local viewer. The sample does not include reference restorations or verified margins. Changing to a patient study clears the teaching setup. These results are unsuitable for treatment or manufacturing.

## Separating joined crowns

Open **Tooth studio → Separate crowns** or use `?tool=teeth&arch=lower`. In the installed example the geometry view uses the full oral scan and the locations of nearby CBCT labels. The 11 lower and 14 upper regions are estimates. Two upper regions come from restored surfaces. Their presence does not establish two additional natural teeth.

Click a colored crown to select it. If two crowns share a color and number, choose **Split at contact** (Заагаар салгах) and click their seam. Refine the boundary with **End of region**. **Undo split** restores the previous split state. Changes to boundaries clear paint, root edits and movement for the arch. These corrections affect Tooth studio only. The CBCT labels and scan-derived guard remain independent.

## Upper and lower night guard test exports

Select **Auto splint** and choose **Upper** or **Lower** (Доод). The standalone shortcuts are `?tool=splint` and `?tool=splint&arch=lower`. Each guard uses its own full oral mesh with full wrap and 100% occlusal detail by default. No edits or simulated movement are required. **Reset anatomy** restores the defaults after edits.

For **Lower**, the crown footprint has three disconnected sections. The full-wrap design filters narrow folds behind the molars and adds two curved connectors. Four attachment sites are defined specifically for this installed example. Each connector follows a curve fitted to the scanned ridge between its endpoints. These spans are added material. They do not represent missing teeth. The lower guard uses a finer surface projection to clear steep scan faces. The original oral scan is unchanged. No connectors are added to personal studies or the upper guard.

When the shell is ready, select **Download night guard STL** or **Download lower night guard STL** (Доод шөнийн каппын STL татах). The file contains only the current guard in that oral scan's original coordinates, in millimeters. The CBCT alignment selector affects the overlay only. Switching arches or editing the design clears the previous download. Disconnected sections appear in amber and cannot be downloaded. Select **Reset anatomy** to return to a one-piece example. The STL is for local CAD testing. Fit and bite have not been verified. Do not use the guard for patient wear.

Use **Show on scan** to inspect the guard over the original oral mesh. The opacity slider changes only the view. It leaves the exported geometry unchanged.

### Trimming the sides

Choose **Trim edge** (Зах тайрах), set the brush diameter and drag across an unwanted edge on the splint canvas. Each stroke removes the entire thickness in the arch view. The editor closes the new wall and rejects strokes that open an internal hole or split the shell. **Undo cut** reverses the last stroke. **Clear cuts** restores the perimeter for the active arch.

Select **Done** (Дуусгах) to rotate and inspect the result. Check tooth coverage and the new edge before saving. The current export includes the cut and has `-trimmed` in the filename. Cuts last for this editor session and are cleared when the study or scan input changes. Export the test STL before closing.

### Checking the default lower STL

With the example installed, run this command from the repository root in PowerShell after downloading the default lower guard.

```powershell
node .\cbct-jaw-studio\check-lower-fit.cjs "$env:USERPROFILE\Downloads\DenCT-lower-night-guard-v2-TEST-NOT-FOR-WEAR.stl"
```

The check reopens the file, compares its bytes to a fresh default export, counts connected pieces and measures separation from the full lower oral scan. Check for one closed piece, zero intersecting pairs and zero guard facets below the default 0.4 mm relief. The minimum gap varies with the scan surface. This static comparison does not assess tissue outside the scan, insertion, retention, connector strength or the opposing bite.

## Local installation

The public source is [DenCT by Zoltán Dul](https://github.com/ZoliQua/Dental-CBCT-Viewer/tree/325103206c216042d1c1c627712e6e5e4457f883/public/sample-io). See the [source description and alignment limitations](https://github.com/ZoliQua/Dental-CBCT-Viewer/blob/325103206c216042d1c1c627712e6e5e4457f883/CHANGELOG.md) and [upstream license](https://github.com/ZoliQua/Dental-CBCT-Viewer/blob/325103206c216042d1c1c627712e6e5e4457f883/LICENSE). The installer copies scan data only, with no upstream program code.

Use the five files from `public/sample-io` in a separate directory outside the project. The scripts check their exact sizes and SHA-256 hashes. From the repository root with the offline anatomy environment and weights installed, run the following in PowerShell.

```powershell
$sample = 'C:\workspace\oyudent-example'
& .\tooth-ai\runtime\python.exe -B .\tooth-ai\predict_example.py $sample
& .\tooth-ai\runtime\python.exe -B .\tooth-ai\install_example.py $sample
node --test .\cbct-jaw-studio\paired-case.test.js
```

The first command generates the raw predictions and metadata in the sample directory. The second creates local `paired-data.js` files for the standalone viewer, hospital web source and existing hospital web build. No server inference is needed to open the installed sample.

These optional files are ignored by Git and excluded from the offline transfer ZIP. A Flutter hospital web build copies its web source, including any installed example. Remove the generated files from all three locations before distributing a hospital build. Check rights separately before redistributing scan data. Without the generated file the viewer opens the synthetic example.
