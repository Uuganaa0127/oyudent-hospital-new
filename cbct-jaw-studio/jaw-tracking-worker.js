"use strict";

// The worker receives only a single transferable camera frame at a time.
// Keep the model, runtime and all inference on this origin.
importScripts("vendor/mediapipe/vision_bundle.js", "jaw-motion.js");

const motion = JawMotion.create();
let detector;

async function prepare() {
  const base = new URL("vendor/mediapipe/", self.location.href);
  const files = await Vision.FilesetResolver.forVisionTasks(base.href.slice(0, -1));
  detector = await Vision.FaceLandmarker.createFromOptions(files, {
    baseOptions: {modelAssetPath:new URL("face_landmarker.task", base).href, delegate:"CPU"},
    runningMode:"VIDEO",
    numFaces:2,
    outputFaceBlendshapes:true,
    outputFacialTransformationMatrixes:true
  });
  self.postMessage({type:"ready"});
}

self.onmessage = ({data}) => {
  if (data.type === "reset") {
    motion.reset();
    return;
  }
  const {frame, timestamp, calibration} = data;
  try {
    const result = detector.detectForVideo(frame, timestamp);
    const reading = motion.update(result, timestamp);
    self.postMessage({type:"motion", calibration, reading});
  } catch (error) {
    console.error("Face tracking failed", error);
    self.postMessage({type:"error"});
  } finally {
    frame.close();
  }
};

prepare().catch(error => {
  console.error("Could not load the local face model", error);
  self.postMessage({type:"error"});
});
