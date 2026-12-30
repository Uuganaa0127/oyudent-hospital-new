"use strict";
// One photo per worker. Detector, model and runtime are bundled with Jaw
// Studio. Transfer just the relevant normalized positions to the workspace.
importScripts('vendor/mediapipe/vision_bundle.js');
self.onmessage=async({data:{bitmap,smile}})=>{
  let model;
  try{
    const folder=new URL('vendor/mediapipe/',self.location.href);
    const files=await Vision.FilesetResolver.forVisionTasks(folder.href.slice(0,-1));
    model=await Vision.FaceLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:new URL('face_landmarker.task',folder).href,delegate:'CPU'},
      runningMode:'IMAGE',numFaces:2
    });
    const result=model.detect(bitmap),faces=result.faceLandmarks||[];
    if(faces.length!==1||faces[0].length<478){
      self.postMessage({error:'singleFace'});
      return;
    }
    const points=new Array(478);
    for(const index of smile?[468,473,61,291]:[468,473]){
      const {x,y}=faces[0][index];
      points[index]={x,y};
    }
    self.postMessage({points});
  }catch{
    self.postMessage({error:'noModel'});
  }finally{
    bitmap.close();model?.close();
  }
};
