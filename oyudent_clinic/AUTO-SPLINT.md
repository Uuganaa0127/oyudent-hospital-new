# Auto Splint and Night Guard · Oyudent Hospital

Open **Dentist → Dental studios**. For crowns, bridges, veneers and other restorations use **Oyudent CAD**. For a removable appliance, choose **Auto Splint** (flat-plane preview) or **Night Guard** (contoured preview). Both profiles are editable examples.

A new practice session builds a synthetic shell. **New** imports de-identified working and optional opposing scans. Opening from the Files tab of a chart uses that case’s meshes instead. Verify orientation, arch and scale before generating the shell. Switching the working arch of a linked pair exchanges the scans and resets the design after confirmation. Changing a scan requires returning to the case.

Use **Save case** to keep an editable .oysplint file. Reopen it with **Open** in the same appliance studio. The review JSON lists the design profile, items to inspect and measured geometry. STL exports are research drafts. When the app reports a download request, check that the file arrived before closing.

**For offline research with teaching scans only.** The preview estimates geometry at finite sample positions. It does not decide a therapeutic jaw position, validate seating, measure occlusal force or authorize fabrication. A closed mesh or a reduction in the overlap count cannot establish a suitable fit.

## Туршиж үзэх

1. **Dental studios → Auto Splint** хэсгээс сургалтын жишээг нээнэ. **Shell → Preview adjustments** дээр дарна.
2. **Before**, **After**, **Cuts** товчоор эх загвар, санал болгосон засвар, авах материалын зузааныг харьцуулна.
3. **Discard** дарж саналаас татгалзах эсвэл **Apply changes** дарж өөрчлөлтөө хийнэ. **Undo** нэг удаа дарахад өмнөх загвар сэргэнэ.
4. **Review → Find areas → Thin walls / Gap shortfalls** хэсгээс асуудалтай бүсийг сонгоно. Саарал өнгө нь хэмжилт байхгүйг илтгэнэ. Зөвхөн сургалт, туршилтад ашиглана.

## Working with a proposal

- Open **Dental studios → Auto Splint**. The practice example starts with a built shell. To start from scratch choose **Scans → Upper scans** or **Lower scans** and **Generate splint** or **Generate night guard**. The two meshes must already share a bite registration and use millimetres. Inspect the insertion direction, border, scan coverage, block-out and fitting surface first.
- In **Occlusion**, check the saved opening, gap target, maximum cut and wall warning. These are controls for a geometric experiment. The preview uses the saved opening and three simulated excursions. It does not consume the current temporary slider pose, an uploaded motion recording or a rescan.
- Use **Shell → Preview adjustments** or **Occlusion → Preview adjustments**. The worker tests the current shell, then evaluates up to four bounded reductions. The thirteen distinct positions comprise the reference and four samples on each of three 2 mm translations. Each site receives one cumulative cut allowance for the entire preview. Running and accepting additional previews is a separate edit with its own budget.
- The solver skips the fixed rim, protected points and any vertex missing a measurement in one of the poses. It holds the inner surface and XY coordinates fixed. A trial that worsens wall violations, loses measured coverage, increases a pose’s overlap count or gives no measurable improvement is rejected. It never adds material to establish missing contacts.
- **Before** and **After** use the same camera and gap scale. **Cuts** displays the actual change in the outer surface, in mm, with its own scale. The focus button zooms to the lowest measured gap or deepest proposed cut. Gray areas lack a measurement. The signed vertical gap can be negative where surfaces overlap.
- **Discard** leaves the original untouched. **Apply changes** commits one edit. **Undo** restores it. Save a review first if you want to keep results from a separately imported motion or rescan file. Editing invalidates those comparisons.
- Choose **Review → Find areas**. Inspect connected thin wall and low gap samples ranked by their worst shortfall. Each row shows the minimum value, approximate projected area and number of fixed sites. Selecting it centers the model. The ten most deficient areas per map are listed. The totals include every detected area. A separate between-face check can detect overlap missed by the vertices.
- **Save review JSON** includes the area summary and the most recent applied comparison while that revision is active. After reopening a saved .oysplint project the edited geometry remains available. This session's before/after summary is not embedded in that file.

## Teaching-case regression check

Both DenCT arches were tested with an illustrative bite, a 0.50 mm opening, 0.75 mm wall floor, 0.12 mm target and 0.45 mm cumulative cut cap. These are test parameters, not treatment recommendations. Each changed shell survived a save and reopen with identical vertex positions.

| Arch | Changed outer points | Overlapping face checks before | After | All-pose coverage | Remaining gap areas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Upper | 3,006 | 68,392 | 64,484 | 52.63% | 4 |
| Lower | 3,097 | 92,178 | 88,053 | 52.63% | 3 |

These counts are triangle checks across poses. One triangle can contribute multiple times. **Many overlaps remain.** No additional thin points were measured in these runs. The limited coverage is why the preview keeps partially sampled sites unchanged and displays the missing area separately.

## Design references

- [Sun et al., Journal of Dentistry, 2024](https://doi.org/10.1016/j.jdent.2023.104826) studied individually recorded movement. The simulated paths remain separate from the existing imported motion review.
- [Tomaka et al., Computer Vision and Image Understanding, 2025](https://doi.org/10.1016/j.cviu.2025.104527) describe a preclinical geometric workflow with operator-prescribed positioning and surface comparisons. Here the saved bite is fixed during the proposal.
- [3Shape Splint Studio](https://www.3shape.com/en-us/software/splint-studio) describes virtual articulation and thickness alerts. [exocad’s base design controls](https://wiki.exocad.com/wiki/index.php/Design_the_bite_splint_bottom) distinguish fit settings from the thickness floor. These public references informed the review controls. No proprietary code or clinical calibration is included.
- [Review of virtual occlusal records](https://pubmed.ncbi.nlm.nih.gov/37882237/) describes how registration methods influence accuracy. Check the source data separately even when all measured vertices satisfy the selected thresholds.
