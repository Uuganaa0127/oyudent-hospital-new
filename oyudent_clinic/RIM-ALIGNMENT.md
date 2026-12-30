# Rim alignment · 0.3.2

Open **Oyudent Ortho** or **Jaw Studio** and choose **Rim alignment** (Хоршилт). Inside Ortho Studio, the same action sits below Setup, Measure and Reviews. The study stays open while you use the comparison. Pause any work with the camera first. The tool opens with synthetic examples. Choose **MN** or **EN** to change language.

For training, use fictional test photos. Choose **Start blank assessment** to clear all examples. Use the patient’s left and right when choosing profiles. Drop a JPEG, PNG or WebP into the workspace or choose **Open photo**. Keep each view to one subject.

| View | Teal marks 1 and 2 | Amber marks 3 and 4 |
| --- | --- | --- |
| Front | Both pupil centers | Two ends of the same straight front edge of the Fox plate |
| Left or right profile | Inferior border of the nasal ala and your selected tragus point | Two separated points on the same edge of the visible wing |

For a profile, choose superior, midpoint or inferior before placing the tragus mark. Changing the choice clears mark 2 on an imported photo. Practice diagrams move mark 2 automatically. Choose a landmark to refine it with arrows, or drag the numbered point. Shift with an arrow moves 10 source pixels. Zoom does not affect measured angles.

The dashed line passes through the midpoint of the Fox edge, parallel to the teal reference. The large reading is the smaller 2D angle between the lines, from 0° to 90°. A zero reading means the lines are parallel within that image. Individual slopes use the image horizontal with clockwise positive, modulo 180°. The profile reference represents Camper’s line in that view.

The plate must be visible and seated against the rim for a meaningful comparison. Perspective, head rotation, landmark placement, reference choice and plate seating can change the readings. A photograph cannot establish occlusal height, depth, 3D plane position or clinical acceptability. No treatment threshold or adjustment is prescribed. The tool has not been clinically validated.

**Save image** exports the current annotated photo and its readings, including the face. **Angles CSV** exports only numbers and labels for completed views. Keep exports private. The comparison does not upload photos, edit a chart or sync marks across computers. Closing it discards the session. Existing saved files remain on disk.

## Verification

Use Node 22 or newer from the oyudent_clinic directory.

```sh
node --test tool/rim.test.cjs tool/rim-launch.test.cjs
```

The editable practice art is under tool/rim-art. Export the full page of each SVG as a 1000 × 760 PNG in web/jaw with the corresponding name. The two illustration files in the app are already rendered.

For a full source build, follow MAC-INTEGRATED.md. The resource-only updater in tool/mac/update_rim.cjs is specific to the pinned universal 0.3.0 release. Its --base argument accepts that original ZIP. Supply an --overlay directory containing web/index.html at its root with the Flutter base href resolved to /, plus jaw/index.html and jaw/rim* from web/jaw. Specify a new --out ZIP, then repeat with --verify. The packaging fixture test uses MAC_BASE with the absolute path to the original ZIP.

## Clinical background

[Modified Fox plane technique](https://pmc.ncbi.nlm.nih.gov/articles/PMC10209776/) describes the instrument and the frontal and profile comparisons. This publication concerns the clinical technique and does not validate this software.
