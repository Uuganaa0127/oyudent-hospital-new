# ToothSeg model attribution

The included numeric model is adapted from [ToothSeg checkpoints, v1](https://zenodo.org/records/14893540), published by Fabian Isensee, Niels van Nistelrooij, Lars Krämer and Shankeeth Vinayahalingam, 19 February 2025, under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The authors have no role in validating or endorsing this viewer.

The two best fold 5 checkpoints are Dataset121 for tooth classes and Dataset123 for core and border voxels. The inference tensors were converted to numeric NumPy archives. Training state, duplicate tensors and auxiliary training outputs were omitted.

The [published pipeline](https://github.com/MIC-DKFZ/ToothSeg/tree/b29d1017fa124f89645fa56f98649e3f3f43bdb0) supplies the unmodified ToothFairy2 pair distributions in `fdi_pair_distrs.json`. See the bundled Apache 2.0 LICENSE. The local implementation in correction.py adapts the instance separation and minimum-cost assignment algorithms for in-memory use. Changes include viewer crop and orientation handling, memory-dependent windows, nearest-neighbor label resampling to the semantic grid, sparse class probabilities, editable bite checks, an ordered alternative for duplicate numbers and a second check for rejected regions. The full option averages mirrored predictions. Quick omits mirroring and the second check. Original AI retains the previous semantic-only implementation. The authors’ published accuracy figures do not apply to this adaptation.

The checkpoint record credits [ToothFairy2](https://toothfairy2.grand-challenge.org/dataset/) as the training dataset. Dataset terms are separate. No training cases are included. Review applicable rights and local requirements before any hospital or commercial deployment.

## Integrity

- Dataset121 checkpoint SHA-256 `e61872464950fc5bb1e8bc1afbd91f6d5a3a4a8e23258f1fb8b00946b8d1efe4`
- Dataset121 numeric archive SHA-256 `72aba7efd63ed0e09bfac2df8b20c5bf75e786f83b8808684673ed41f004a248`
- Dataset123 checkpoint SHA-256 `a0b7f8ab0897371872d0079cb733bc7c7bf2e1505755977cb8926642776cfd0f`
- Dataset123 numeric archive SHA-256 `be7e35effaee8fd0d0e2d5152b2507ffe9eee4e57c454f1705b99102998da92b`

Use this experimental adaptation for software research and teaching only. It can misclassify, merge, truncate or miss teeth. No patient accuracy, numbering accuracy or treatment outcome is established.

## ToothFairy2 research layers

The local anatomy viewer uses MIC at DKFZ's [Dataset119 ToothFairy2 nnU-Net](https://huggingface.co/MIC-DKFZ/nnUNet_toothfairy2), CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). The local adaptation uses the plain 3D full-resolution fold_all network, no mirroring, a dental crop, endpoint-preserving interpolation, Gaussian-weighted fusion of each tile’s top two class probabilities and component filtering. Published results do not describe this adaptation. The weights are unmodified and excluded from Git.

Use [checkpoint_final.safetensors](https://huggingface.co/MIC-DKFZ/nnUNet_toothfairy2/resolve/main/Dataset119_ToothFairy2_All/nnUNetTrainer_onlyMirror01_DASegOrd0__nnUNetPlans__3d_fullres/fold_all/checkpoint_final.safetensors?download=true) in tooth-ai alongside the existing ToothSeg installation. The loader verifies the file hash. Launch Start Offline AI.cmd. File-only mode cannot call the Python server.

The automatic flow estimates whole teeth, jawbones and canal spaces in the dental crop. It cannot identify nerve fibers or confirm root boundaries. Only use synthetic examples in the viewer. The synthetic 28-tooth phantom produced 31 predicted tooth labels. No clinical use.

The optional public_smoke.py regression uses only the exact checksum-pinned 3D Slicer [CBCTDentalSurgery preoperative example](https://github.com/Slicer/SlicerTestingData/releases/download/SHA256/7bfa16945629c319a439f414cfb7edddd2a97ba97753e12eede3b56a0eb09968) in Downloads, with the checksum as filename. It wraps GIPL voxels in a test DICOM container in memory, assumes LPS orientation and leaves intensity values unchanged. It exercises the local API, simulated controls and software rendering. It cannot establish anatomical accuracy, calibration, laterality or native scanner compatibility.
