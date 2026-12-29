"use strict";
(async () => {
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  const expectFailure=async(operation,message)=>{
    try { await operation(); }
    catch { return; }
    throw Error(message);
  };
  const $=id=>document.getElementById(id);
  const wait=async(condition,message,limit=15000)=>{
    const deadline=performance.now()+limit;
    while(!condition()){
      if(performance.now()>deadline)throw Error(message+" / "+($("adMessage")?.textContent||""));
      await new Promise(resolve=>setTimeout(resolve,80));
    }
  };
  try {
    check(window.oyudentDesktop?.platform==="windows","Missing native bridge");
    const host=window.oyudentDesktop;
    await wait(()=>$("initial").hidden,"Studio did not finish loading");
    {
      const button=id=>document.querySelector('[data-sp="'+id+'"]');
      const act=id=>{
        const b=button(id);
        check(b&&!b.disabled,"Missing splint action "+id+" / "+$("spNotice").textContent);
        b.click();
      };
      const idle=async expected=>{
        await wait(()=>$("spLoading")?.hidden,"Splint operation timed out",30000);
        const status=$("spNotice");
        check(!status.classList.contains("bad")&&(!expected||status.textContent.includes(expected)),
          "Splint operation failed / "+(status.textContent||expected));
      };
      const snap=async name=>{
        await new Promise(resolve=>setTimeout(resolve,200));
        window.testSnap=name;
        await wait(()=>!window.testSnap,"Could not capture "+name);
      };
      const shell=()=>button("stage-3")?.classList.contains("current")&&!button("export").disabled;
      await idle();
      check(shell()&&$("spInfo").textContent.includes("Upper"),"Expected an upper study splint on startup");
      await snap("splint");
      const frameSp=()=>new Promise(r=>setTimeout(r,140));
      const screen=$("spView");
      function clickAt(kind,x,y){
        const r=screen.getBoundingClientRect();
        screen.dispatchEvent(new PointerEvent("pointer"+kind,{bubbles:true,button:0,pointerId:9,
          clientX:r.left+r.width*x,clientY:r.top+r.height*y}));
      }
      function tapAt(x,y){clickAt("down",x,y);clickAt("up",x,y)}
      {
        const set=(k,v)=>{
          const el=$("sp-n-"+k);check(el,"Missing "+k);el.value=v;el.dispatchEvent(new Event("change",{bubbles:true}));
        };
        const upload=async(id,name,data)=>{
          const input=$("spFile"),dt=new DataTransfer();
          const old=input.click;input.click=()=>{};try{act(id)}finally{input.click=old}
          dt.items.add(new File([data],name));input.files=dt.files;
          input.dispatchEvent(new Event("change",{bubbles:true}));await idle();
        };
        const probes=[[.26,.39],[.74,.39],[.5,.83],[.27,.35],[.31,.5],[.5,.17],[.25,.64],[.71,.62]];
        act("stage-1");set("threshold",.2);act("compare");await idle();
        check(document.querySelectorAll(".spMatrix button").length===9,"Missing tilt candidates");
        await snap("axes");act("candidate-1");check($("spDialog").open,"No axis confirmation");
        $("spCancel").click();act("stage-3");set("blockSlope",2.2);await idle();
        check($("spLegend").textContent.includes("Automatic block-out"),"Missing lift map");
        act("trials");await idle();act("trial-1");
        check($("spDialog").open&&$("spConfirm").textContent==="Apply trial","No block-out trial preview");
        $("spConfirm").click();check(+$("sp-n-blockSlope").value===1.3,"Trial slope was not applied");
        act("undo");check(+$("sp-n-blockSlope").value===2.2,"Trial undo failed");
        act("tool-relieve");await frameSp();
        for(const pt of probes){tapAt(...pt);if(!button("clearRelief").disabled)break}
        check(!button("clearRelief").disabled,"No fitting side hit");
        await snap("relief");act("undo");check(button("clearRelief").disabled,"Undo did not remove relief");
        act("redo");check(!button("clearRelief").disabled,"Redo did not return relief");
        act("stage-4");act("tool-protect");act("view-top");await frameSp();
        for(const pt of probes){tapAt(...pt);if(!button("clearMask").disabled)break}
        check(!button("clearMask").disabled,"No exterior hit for protect");
        act("tool-polish");act("falloff-fine");await snap("locks");
        check(button("falloff-fine").classList.contains("active"),"Could not change falloff");
        act("tool-fill");act("tool-groove");act("clearMask");act("undo");
        check(!button("clearMask").disabled,"Undo did not restore protection");
        act("stage-6");await idle();act("review-regions");await snap("zones");
        check(document.querySelectorAll(".spZones button").length===8,"Missing zone totals");
        act("zone-reference-1");check($("spLegend").textContent.includes("Bite gap"),"Did not focus the reference bite");
        act("review-motion");
        await upload("loadMotion","poses.csv",CadSplintMotion.header+"\n0,1,0,0,0,0,1,0,0,0,0,1,0\n25,1,0,0,1,0,1,0,0,0,0,1,0");
        act("motionWorst");set("frame",2);act("showBite");await snap("motion");
        check($("spLegend").textContent.includes("Frame 2"),"Missing motion pose");
        act("review-rescan");
        const pair=CadSamples.studyPair("upper"),base=CadSplintCase.build(CadSplintCase.create(pair.raw,pair));
        await upload("loadRescan","reference.stl",CadSplintCase.stl(base));
        set("tolerance",.15);await idle();act("rescanInside");await snap("rescan");
        check(document.querySelector(".spDeviation")&&$("spLegend").textContent.includes("rescan"),"Rescan unavailable");
        act("report");await idle("Geometric review saved");
        act("stage-0");act("demoUpper");$("spConfirm").click();await idle();
        check(shell()&&!window.oyudentDirty,"Teaching example did not reset");
      }
      act("section");await frameSp();
      check(!$("spProfile").hidden&&$("spProfile").width>200,"No splint section inset");
      await snap("section");act("uncut");
      act("stage-2");await frameSp();
      const study=CadSamples.studyPair("upper"),scan=CadProject.work(study.raw,study.axis,[0,0]),box=CadView.bounds(scan);
      const w=screen.clientWidth,h=screen.clientHeight;
      const factor=Math.min(w*.85,h*1.04)*Math.min(1.04,Math.max(.94,h/w*1.09))/(1.24*box.span);
      const coords=CadOutline.suggest(scan).map(([x,y])=>[.5+(x-box.center[0])*factor/w,.5-(y-box.center[1])*factor/h]);
      const [x,y]=coords[4];clickAt("down",x,y);clickAt("move",x+.006,y);clickAt("up",x+.006,y);
      check(button("export").disabled,"Border drag missed the handle");
      act("undo");await frameSp();
      act("trace");await frameSp();
      const guide=coords.filter((_,i)=>i%4===1);
      for(const [a,b] of [...guide,guide.at(-1)])tapAt(a,b);
      check(!button("closeBorder")&&button("export").disabled,"Double-click did not close the splint trace / "+$("spNotice").textContent);
      act("undo");act("smoothBorder");
      check(button("export").disabled&&!button("undo").disabled,"Changing the border must invalidate the shell");
      await snap("border");
      act("next");await idle("Shell built");
      check(shell(),"Edited border failed to rebuild the shell");
      act("stage-4");act("tool-pad");
      check($("sp-n-height")&&button("placeFeature")?.disabled,"Pad placement must wait for a surface point");
      act("view-top");await frameSp();
      for(const [a,b] of [[.26,.39],[.74,.39],[.5,.83],[.27,.35],[.31,.5]]){
        tapAt(a,b);if(!button("placeFeature").disabled)break;
      }
      check(!button("placeFeature").disabled,"No shell hit for contact pad");
      await snap("sculpt");act("placeFeature");
      check(!button("resetSculpt").disabled,"Contact pad failed to alter surface / "+$("spNotice").textContent);
      act("undo");check(button("resetSculpt").disabled,"Pad undo failed");
      act("tool-add");act("view-top");await frameSp();
      for(const [a,b] of [[.26,.39],[.74,.39],[.5,.83],[.27,.35],[.31,.5]]){
        clickAt("down",a,b);clickAt("move",a+.01,b);clickAt("up",a+.01,b);
        if(!button("resetSculpt").disabled)break;
      }
      check(!button("resetSculpt").disabled,"No sculpt stroke on shell / "+$("spNotice").textContent);
      act("undo");check(button("resetSculpt").disabled,"One stroke should take one undo");
      act("redo");act("stage-5");act("firstContact");
      check(+$("sp-n-pose-vertical").value<0,"First simulated contact failed");
      const shift=$("sp-n-pose-vertical");
      shift.value="-2";shift.dispatchEvent(new Event("change",{bubbles:true}));
      check($("sp-r-pose-vertical").value==="-2","Vertical bite shift was not applied");
      act("sweep");await idle("five poses");
      await snap("bite");act("adapt");await idle("vertices adjusted");act("undo");
      act("stage-6");await idle("Full mesh checked");act("runChecks");await idle("Full mesh checked");
      await snap("guardreview");
      act("save");await idle("Editable splint saved");
      act("report");await idle("Geometric review saved");
      act("export");await idle();
      check($("spDialog").open&&$("spConfirm").textContent==="Save STL","Missing research STL confirmation");
      $("spConfirm").click();await idle("Shell exported");
      act("new");check($("spNew").open&&$("spStart").disabled,"New case should require the working arch");
      const lower=CadSamples.studyPair("lower");$("spArch").value="lower";$("spArch").dispatchEvent(new Event("change"));
      for(const [key,mesh] of [["spWorkingFile",lower.raw],["spOtherFile",lower.other]]){
        const files=new DataTransfer();files.items.add(new File([CadRepair.ply(mesh)],key+".ply"));
        $(key).files=files.files;$(key).dispatchEvent(new Event("change"));
      }
      await snap("newguard");$("spStart").click();await idle("Check scan alignment");
      check(button("stage-0").classList.contains("current")&&$("spInfo").textContent.includes("Lower")&&button("noOpp"),"Dual-scan import failed");
      act("repair");await wait(()=>$("fxDialog")?.open&&!$("fxSave").disabled,"No working model repair preview");$("fxCancel").click();
      act("stage-1");await snap("insertion");
      check($("sp-axis").value==="+Z","Unexpected insertion axis");
      act("stage-0");act("auto");await idle("Shell built");
      check(shell(),"Imported lower arch auto design did not finish");
      act("stage-0");act("demoUpper");check($("spDialog").open,"Missing unsaved-case guard");
      $("spConfirm").click();await idle();check(shell()&&!window.oyudentDirty,"Study did not reset");
      // Complete a new splint from raw study scans, using only normal controls.
      {
        const changeSp=(id,value)=>{
          const el=$(id);check(el,"Control missing "+id);
          el.value=String(value);el.dispatchEvent(new Event("change",{bubbles:true}));
        };
        const param=async (k,value)=>{
          changeSp("sp-n-"+k,value);await idle();
          check(+$("sp-n-"+k).value===value,"Setting did not stick "+k);
        };
        const frame=async name=>{act("view-"+name);await frameSp()};
        act("stage-0");act("freshUpper");
        check(button("export").disabled&&button("noOpp")&&$("spStudy").textContent==="Teaching scan","Expected both raw arches without a design");
        changeSp("spName","U01 · Upper movement study");
        await snap("u01-01");
        for(const role of ["working","opposing"]){
          act("repair");check($("fxDialog").open,"No repair panel");
          if(role==="opposing")changeSp("fxRole",role);
          changeSp("fxHole",0);
          if(role==="opposing")$("fxDebris").click();
          await wait(()=>!$("fxRun").disabled&&!$("fxApply").disabled,"Repair preview not ready for "+role);
          check($("fxResults").textContent.includes("Duplicate"),"Missing repair summary");
          await snap("u01-"+role);
          $("fxApply").click();await frameSp();await idle();
          check(!$("fxDialog").open,"Repair was not applied");
        }
        act("next");await param("tiltX",-6);
        check($("sp-axis").value==="-Z"&&$("spLegend").textContent.includes("Undercut"),"Insertion survey unavailable");
        await snap("u01-02");act("next");act("suggest");await idle("Proposed outline");
        act("smoothBorder");act("smoothBorder");await idle();
        await snap("u01-03");act("stage-3");await param("flatness",.35);await param("smooth",.8);
        await param("edgeRound",.65);await param("pitch",.3);act("build");await idle("Shell built");
        check(shell(),"Could not generate from a custom outline");
        act("refine");await idle();
        check($("spDialog").open&&$("spConfirm").textContent==="Apply refinement","No rim refinement preview");
        await snap("u01-preview");$("spConfirm").click();await frameSp();
        check($("spLegend").textContent.includes("Distance to scan"),"Missing fit analysis");
        await frame("base");await snap("u01-fit");act("stage-2");await snap("u01-trim");act("next");
        act("section");await param("slice",65);await snap("u01-cut");act("uncut");
        await frame("oblique");await snap("u01-04");
        act("next");await frame("top");act("falloff-soft");await param("strength",.25);
        const pair=CadSamples.studyPair("upper");
        const cleaned=CadRepair.repair(pair.raw,{maxHole:0}).mesh;
        const q=CadSplintCase.create(cleaned,{axis:"-Z",tilt:[-6,0]});
        const line=CadOutline.smooth(q.scan,CadOutline.smooth(q.scan,CadOutline.suggest(q.scan)));
        const base=CadSplintCase.build(q,{...q.options,flatness:.35,smooth:.8,edgeRound:.65,pitch:.3},line);
        const b=CadView.bounds(CadSplintFit.refine(base).result.mesh);
        const k=Math.min(w*.85,h*1.04)*Math.min(1.04,Math.max(.94,h/w*1.09))/(1.24*b.span);
        for(const [cx,cy,radius,count] of [[-18.6,12,4.5,5],[30.4,12.4,5.5,8],[4.5,-22.2,5,10]]){
          await param("radius",radius);
          for(let j=0;j<count;j++)tapAt(.5+(cx-b.center[0])*k/w,.5-(cy-b.center[1])*k/h);
        }
        check(!button("resetSculpt").disabled,"No sculpt strokes");
        await frame("oblique");await snap("u01-05");
        act("gap");check(button("tool-add").classList.contains("active"),"Overlay turned the sculpt brush off");
        act("stage-5");act("allPaths");await idle();
        check(document.querySelectorAll("#spInspector .spRoute button").length===4,"Missing movement summary");
        check(document.querySelectorAll("#spInspector .spRoute .bad").length>0,"Test design should show a high spot");
        await snap("u01-before");
        act("adaptAll");await idle("vertices adjusted");
        check(!document.querySelector("#spInspector .spRoute .bad"),"Overlaps remaining after movement reduction");
        await frame("top");await snap("u01-06");
        act("next");await idle("Full mesh checked");
        check(!document.querySelector("#spInspector .spRoute .bad,#spInspector .spRoute .warn"),"Review still reports projected high points");
        check($("spInspector").textContent.includes("Incomplete bite data"),"Incomplete path coverage should be visible");
        check($("spInspector").textContent.includes("non-manifold"),"Source scan warnings missing");
        await frame("oblique");await snap("u01-07");
        act("save");await idle("Editable splint saved");
        act("report");await idle("Geometric review saved");
        act("export");await idle();check($("spDialog").open,"Export lost warning");
        $("spConfirm").click();await idle("Shell exported");
        check(!window.oyudentDirty,"Unexpected changes after export");
        act("stage-3");await frame("oblique");await snap("u01-final");
      }
      act("restoreApp");
      await wait(()=>$("setupDialog")?.open,"Restoration setup did not open after splint study");
    }
    check($("setupDialog")?.open&&$("setupCreate").disabled,"New orders must start before tooth selection");
    const chooseFDI=fdi=>document.querySelector("#setupChart [data-fdi='"+fdi+"']").click();
    const act=k=>{
      const b=document.querySelector("#inspector [data-action='"+k+"']");
      check(b&&!b.disabled,"Missing action "+k+" / "+$("notice").textContent);b.click();
    };
    const stage=i=>document.querySelector("#steps [data-stage='"+i+"']").click();
    const form=document.querySelector(".setupForm");
    check(form.clientWidth>=240&&form.scrollWidth<=form.clientWidth+2,"Order form cut off");
    chooseFDI(16);
    check(!$("setupCreate").disabled,"FDI 16 did not activate");
    $("setupCreate").click();
    check(!$("setupDialog").open&&$("chart").children.length===1&&$("chart").textContent==="16"&&$("export").disabled,
      "An empty, tooth-focused case should open");
    const canvas=document.getElementById("view");
    const gl=canvas.getContext("webgl2");
    check(gl || canvas.getContext("2d"),"No renderer");
    await new Promise((resolve,reject)=>{
      const request=indexedDB.open("oyudent-win-smoke",1);
      request.onsuccess=()=>{request.result.close();resolve()};
      request.onerror=()=>reject(request.error);
    });
    await new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(new Blob(["postMessage(42)"],{type:"text/javascript"}));
      const worker=new Worker(url);
      worker.onmessage=event=>{
        worker.terminate();URL.revokeObjectURL(url);
        if(event.data===42)resolve();else reject(Error("Incorrect worker result"));
      };
      worker.onerror=()=>reject(Error("Blob worker failed"));
    });
    await expectFailure(()=>fetch("data:text/plain,no-network"),"connect-src was unexpectedly open");
    const project=CadProject.demo("crown");
    const bytes=CadProject.exportSTL(project);
    const result=await host.auditSTL(bytes);
    check(result.faces===new DataView(bytes.buffer,bytes.byteOffset).getUint32(80,true) &&
      result.area>0 && result.volume>0 && result.edges===result.faces*1.5 && result.threads>0,
      "Invalid mesh confirmation");
    const bad=bytes.slice();
    bad.copyWithin(96,108,120);
    await expectFailure(()=>host.auditSTL(bad),"A collapsed triangle was accepted");
    await expectFailure(()=>host.auditSTL(bytes.subarray(0,-1)),"Truncated STL accepted");
    await expectFailure(()=>host.save(bytes,"../test.oycad"),"Path validation failed");
    await expectFailure(()=>host.save(bytes,"test.cmd"),"Extension validation failed");
    check(await host.save(bytes,"cancel.oycad")===false,"Cancel did not propagate");
    const data=new TextEncoder().encode('{"ok":true}');
    check(await host.save(data,"test-result.json")===true,"Save did not commit");
    check($("kind").value==="crown" && !$("autoDesign").disabled && !window.oyudentDirty,
      "Expected a clean crown case on launch");
    check(document.querySelectorAll("script[data-cad-kernel]").length>5,"Missing bundled solver scripts");
    $("help").click();
    $("systemCheck").click();
    await wait(()=>$("testStatus")?.className,"System check did not finish",60000);
    check($("testStatus").className==="checked"&&$("testResults").textContent.includes("Background worker"),
      "System check failed: "+$("testStatus").textContent);
    $("close").click();
    const frame=()=>new Promise(r=>setTimeout(r,220));
    const snap=async name=>{await frame();window.testSnap=name;await wait(()=>!window.testSnap,"Could not capture "+name)};
    function point(kind,dx,dy){
      const rect=canvas.getBoundingClientRect();
      canvas.dispatchEvent(new PointerEvent("pointer"+kind,{bubbles:true,button:0,pointerId:7,
        clientX:rect.left+rect.width/2+dx,clientY:rect.top+rect.height/2+dy}));
    }
    function tap(x,y){point("down",x,y);point("up",x,y)}
    function change(key,value){
      const input=$("n-"+key);
      check(input,"Missing parameter "+key);
      input.value=String(value);input.dispatchEvent(new Event("change",{bubbles:true}));
    }
    const scale=span=>Math.min(canvas.clientWidth*.85,canvas.clientHeight*1.04)/span;
    stage(1);act("suggest");act("manual");await frame();
    const guide=CadSamples.posterior().trace.ring.filter((p,i)=>i%8===0);
    for(const [x,y] of [...guide,guide.at(-1)])tap(x*scale(18),-y*scale(18));
    check($("notice").textContent.includes("Margin closed"),"Trace double click failed "+$("notice").textContent);
    act("suggest");act("whole");act("nudge-x+");
    check($("notice").textContent.includes("samples moved"),"Margin movement failed "+$("notice").textContent);
    act("preop");check(!$("export").disabled,"Original tooth did not seat. "+$("notice").textContent);
    act("donorSite");await frame();
    const b=CadView.bounds(CadSamples.posterior().scan),t=-74*Math.PI/180;
    const donorX=Math.cos(t)*42.4-Math.sin(t)*1.2,donorY=-Math.sin(t)*42.4-Math.cos(t)*1.2;
    tap((donorX-b.center[0])*scale(b.span*1.15),-(donorY-b.center[1])*scale(b.span*1.15));
    change("width",10.3);change("depth",10.8);change("rotation",153);
    $("copyMirror").click();act("insertCopy");
    check(!$("export").disabled&&$("mirror")?.checked,"Opposite tooth did not fit "+$("notice").textContent);
    $("undo").click();
    act("shape-square");
    check($("n-roundness").value==="0.85","Shape preset did not update");
    act("place");await frame();
    point("down",0,0);point("move",11,0);point("up",11,0);
    check(+$("n-moveMD").value>0,"Tooth drag did not change position "+$("notice").textContent);
    act("centerDesign");check(+$("n-moveMD").value===0,"Recenter failed");
    change("angle",10);check(+$("n-angle").value===10,"Tooth rotation failed");change("angle",0);
    const pickSelect=(key,value)=>{
      const select=document.querySelector('#inspector [data-select="'+key+'"]');
      check(select,"No selector "+key);select.value=String(value);select.dispatchEvent(new Event("change",{bubbles:true}));
    };
    act("morph");await snap("morph");pickSelect("grabPlane","lift");pickSelect("falloff","firm");
    document.querySelector('[data-view="top"]').click();await frame();
    point("down",0,0);point("move",0,-8);point("up",0,-8);
    check(!document.querySelector('[data-action="original"]').disabled,"Morph drag failed "+$("notice").textContent);
    for(const k of ["groove","flatten","sharpen","cusp","restore","add","remove","smooth"]){
      act(k);tap(0,0);
      check(document.querySelector('[data-action="'+k+'"]').classList.contains("active"),"Missing sculpt tool "+k);
    }
    stage(2);
    act("online");
    const waitLibrary=()=>wait(()=>$("libPanel")?.open&&!$("libPanel").hasAttribute("aria-busy"),"Library did not finish / "+$("libMessage").textContent+" / "+$("notice").textContent);
    await waitLibrary();$("libOffline").click();await waitLibrary();
    check($("libCollection").value.includes("Dundee")&&$("libScope").value==="target"&&$("libMirror").checked,
      "Dundee for 16 not selected. "+$("libMessage").textContent);
    check($("libGrid").querySelectorAll("button:not([hidden])").length===1,"Catalog should show target tooth");
    $("libApply").click();
    await wait(()=>!$("libPanel").open,"Could not apply Dundee tooth");
    stage(6);act("openJaw");act("travel");
    check($("readout").textContent.includes("Sweep minimum"),"Bite sweep failed "+$("notice").textContent);
    act("resetBite");
    stage(2);
    $("autoDesign").click();
    await wait(()=>$("adPanel")?.open,"Auto design dialog did not open");
    await wait(()=>!$("adRun").disabled,"Auto design worker did not finish",60000);
    const choices=document.querySelectorAll("#adList button");
    check(choices.length>1,"Insufficient proposals: "+$("adList").textContent+" / "+$("adMessage").textContent);
    choices[1].click();
    check(document.querySelector("#adList button:nth-child(2).active") &&
      !$("adDetails").hidden && $("adMetrics").children.length>2,"Alternative preview did not load");
    const before=document.querySelector('#adModes [data-mode="original"]');
    check(!before.hidden,"Original comparison missing");before.click();
    check($("adLabel").textContent.includes("Before Auto design"),"Original view did not load");
    if(!$("adShowBite").hidden){
      $("adShowBite").click();
      check($("adShowBite").classList.contains("active"),"Opposing jaw did not turn on");
      $("adShowBite").click();
    }
    const wall=document.querySelector('#adModes [data-mode="wall"]');
    wall.click();
    check(wall.classList.contains("active")&&!$("adLegend").hidden,"Wall overlay did not load");
    document.querySelector('#adModes [data-mode="shape"]').click();
    $("adReport").click();
    await wait(()=>/saved/i.test($("adMessage").textContent),"Review report export failed");
    function queueCase(){
      const pair=new DataTransfer();
      pair.items.add(new File([CadProject.save(project)],"practice.oycad"));
      $("adFiles").files=pair.files;
      $("adFiles").dispatchEvent(new Event("change"));
    }
    queueCase();
    await wait(()=>$("adQueue").children.length===2&&!$("adRun").disabled,"Batch import did not finish");
    $("adRun").click();
    $("adStop").click();
    check(!$("adRun").disabled&&$("adStop").hidden,"Cancel did not leave the queue usable");
    $("adRun").click();
    await wait(()=>!$("adRun").disabled,"Batch run did not complete",60000);
    check($("adMessage").textContent.includes("2 / 2 ready"),"A queued case did not complete. "+$("adMessage").textContent);
    $("adQueue").children[1].click();
    check(!$("adSave").disabled&&$("adTooth").value==="36","Queued proposal missing");
    $("adSave").click();
    await wait(()=>/Saved editable proposal/.test($("adMessage").textContent),"Could not save an editable draft");
    $("adRemove").click();
    check($("adQueue").children.length===1,"Unexpected queue state");
    document.querySelector("#adList button:nth-child(2)").click();
    $("adApply").click();
    check(!$("adPanel").open && !$("undo").disabled && window.oyudentDirty,"Applying a proposal failed");
    $("undo").click();
    check(!$("redo").disabled && !$("export").disabled,"Undo did not restore the original case");
    $("teach").click();
    await wait(()=>$("styleDialog")?.open && !$("styleClose").disabled,"Local learning did not open");
    check($("styleCurrent").textContent && !$("styleTeach").disabled,"Missing active learning context");
    // Practice only, in the smoke executable's isolated profile.
    const count=Number($("stylePractice").textContent);
    $("styleTeach").click();
    await wait(()=>!$("styleClose").disabled,"Learning did not finish");
    check(Number($("stylePractice").textContent)===count+1,"Practice learning failed: "+$("styleStatus").textContent);
    $("styleUndo").click();
    await wait(()=>!$("styleClose").disabled,"Learning undo did not finish");
    check(Number($("stylePractice").textContent)===count,"Learning undo did not restore the previous profile");
    $("styleClose").click();
    check(!$("styleDialog").open,"Local learning did not close");
    $("changeOrder").click();
    document.querySelector('[data-order-kind="cast"]').click();
    $("setupCreate").click();
    check($("kind").value==="cast" && $("autoDesign").disabled,"Study cast should use its own workflow");
    $("undo").click();
    check($("kind").value==="crown" && !$("autoDesign").disabled,"Undo did not restore the crown workflow");
    $("new").click();
    if($("discard"))$("discard").click();
    $("setupMore").click();
    const blind=document.querySelector('[data-exercise="11"]');
    if(blind){
      blind.click();
      await wait(()=>$("adPanel").open&&!$("adRun").disabled,"Blind exercise failed",60000);
      check(!$("adCompare").hidden&&$("adMetrics").textContent.includes("Margin median"),"Reference metrics missing");
      $("adCompare").click();
      check(!$("adLegend").hidden&&$("adLegend").classList.contains("contour"),"Reference overlay did not activate");
      $("adManual").click();
      check($("inspector").textContent.includes("Study annotation"),"Could not inspect the unmarked die");
    }else{
      $("close").click();
      $("undo").click();
    }
    $("new").click();
    if($("modal").open&&$("discard"))$("discard").click();
    check($("setupDialog").open,"Return to new order failed");
    document.querySelector('[data-order-kind="bridge"]').click();
    chooseFDI(12);chooseFDI(22);
    check($("setupSelected").textContent.match(/12.*11.*21.*22/),"Cross-midline tooth selection failed");
    document.querySelector('[data-order-kind="crown"]').click();chooseFDI(36);
    const sendSTL=async role=>{
      const pair=new DataTransfer();
      pair.items.add(new File([bytes],role+"36.stl"));
      $("setupFile").dataset.role=role;
      $("setupFile").files=pair.files;
      $("setupFile").dispatchEvent(new Event("change"));
      await wait(()=>!$("setupDialog").classList.contains("reading"),"Import did not finish");
    };
    await sendSTL("working");
    check(!$("setupCreate").disabled&&!$("setupOpp").disabled,"Could not start a local case "+$("setupInfo").textContent);
    $("setupTop").click();await frame();
    const target=$("setupCanvas").getBoundingClientRect();
    for(const event of ["pointerdown","pointerup"]){
      $("setupCanvas").dispatchEvent(new PointerEvent(event,{button:0,pointerId:8,bubbles:true,
        clientX:target.left+target.width/2,clientY:target.top+target.height/2}));
    }
    check(!$("setupUnmark").hidden,"Could not pick the working site "+$("setupInfo").textContent);
    await sendSTL("opposing");
    check(!$("setupBite").hidden&&!$("setupUnmark").hidden,"Adding opposing mesh lost the picked site");
    $("setupBite").click();$("setupCreate").click();
    check($("chart").textContent==="36"&&$("onlySite").classList.contains("active")&&!$("onlySite").disabled&&$("export").disabled,"Imported site did not persist");
    $("onlySite").click();check(!$("onlySite").classList.contains("active"),"Whole arch toggle failed");
    $("onlySite").click();
    // All stages on the scanned 44-47 example, through the same UI as a saved case.
    $("new").click();if($("modal").open&&$("discard"))$("discard").click();
    document.querySelector('[data-order-kind="bridge"]').click();
    $("setupPontic").click();chooseFDI(45);
    check($("setupRoles").querySelectorAll("select").length===1&&!$("setupCreate").disabled,"Pontic-first selection failed");
    check($("setupBadge").textContent.includes("Bridge preview"),"No selected span "+$("setupInfo").textContent);
    $("setupSampleBridge").click();
    const base=$("setupRoles").querySelector("select");
    base.value="ovate";base.dispatchEvent(new Event("change",{bubbles:true}));
    check($("setupBadge").textContent.includes("Bridge preview"),"Bridge preview failed "+$("setupInfo").textContent);
    await snap("setup");$("setupCreate").click();await frame();
    check(!$("export").disabled&&$("kind").value==="bridge"&&$("chart").textContent==="44454647","Missing bridge after setup "+$("notice").textContent);
    const checkVisible=()=>check(document.querySelector('[data-eye="design"]:not(.off)')&&+$("designVal").textContent.replace("%","")>0,"Design layer hidden");
    checkVisible();await snap("bridge");act("showBridge");checkVisible();
    const verifyStep=async index=>{
      stage(index);$("stepCheck").click();
      await wait(()=>$("modal").open&&$("checkReport")&&$("busy").hidden,"Stage "+index+" check did not return");
      check(!$("stepCheck").classList.contains("failed"),"Stage "+index+" failed "+$("checkReport").textContent);
      $("checkBack").click();
    };
    await verifyStep(7);stage(0);$("stepCheck").click();
    await wait(()=>$("fxResults")?.children.length>10,"Repair preview failed");
    check(!$("fxApply").disabled,"Expected duplicate scan faces "+$("fxStatus").textContent);
    $("fxBefore").click();$("fxAfter").click();await snap("repair");$("fxSave").click();
    await wait(()=>$("fxStatus").textContent.includes("PLY saved"),"Scan export failed");
    $("fxApply").click();
    check($("export").disabled&&!$("undo").disabled,"Scan replacement did not clear the derived design");
    $("undo").click();checkVisible();
    await verifyStep(5);await verifyStep(1);stage(2);
    check(document.querySelector('[data-select="ponticForm"]').value==="ovate","Lost first pontic");
    act("unit-2");pickSelect("ponticForm","hygienic");change("ponticGap",1.2);
    act("unit-1");check(document.querySelector('[data-select="ponticForm"]').value==="ovate","Pontic changes crossed units");
    change("connector",1.1);change("embrasure",.25);
    act("underside");checkVisible();act("showBridge");
    act("libraries");
    check($("libPanel")?.open,"Open library failed / "+$("notice").textContent+" / "+$("libMessage").textContent+" / "+$("busy").hidden);
    await waitLibrary();
    check(+$("libUnit").value===1,"Library did not follow the selected pontic");
    $("libApply").click();await wait(()=>!$("libPanel").open,"Pontic copy failed");
    change("donor-angle",12);change("donor-scaleMD",1.08);change("donor-shiftBL",.25);
    check(+$("n-donor-angle").value===12,"Copied pontic edit was lost");
    await verifyStep(2);await verifyStep(3);await verifyStep(6);await verifyStep(4);
    $("save").click();await wait(()=>!window.oyudentDirty,"Bridge save failed");
    $("export").click();await wait(()=>$("notice").textContent.includes("STL saved"),"Bridge STL failed",30000);
    stage(2);change("connector",1.05);
    stage(7);
    for(const index of [0,5,1,2,3,6,4]){
      $("next").click();
      await wait(()=>$("busy").hidden,"Next stalled");
      check(document.querySelector("#steps button.current").dataset.stage===String(index),
        "Automatic transition failed at "+index+" / "+$("notice").textContent);
    }
    check(document.querySelectorAll("#steps button.done, #steps button.needsReview").length===7,"Prior checks were lost");
    window.testState="PASS "+(gl?"WebGL2":"software")+" renderer, IndexedDB, blob worker, " +
      "Angle comparison, slope trials, relief, protection, regions, imported CSV and aligned rescan. Upper U01 from raw study, both scan repairs, insertion, border refinement, fit map, 13 simulated positions and correction. Splint studies, 2-scan import, auto design, section, trace closure, border edit, pad, brush, simulated contact and motion cuts, preflight, case, report, STL. CSP, native IPC, negative cases, cancel and disk save. Empty order, selected site, double-click closure, margin nudge, pre-op and mirrored scan copies, tooth drag and rotation, shape presets, Dundee library, hinge sweep, span selection, 9 sculpt tools, bridge preview, both pontics, individual donor controls, 8 step checks, repair, undo, bridge file and STL, STL pair import, site picking and isolation. Auto design: "+choices.length+
      " proposals, wall preview, report, apply, undo, local learning, undo learning, cast switch, system check, two-case batch, cancellation, editable draft"+(blind?", margin comparison":"")+". Crown "+JSON.stringify(result);
  } catch(error) { window.testState="FAIL "+String(error.stack||error); }
})();
