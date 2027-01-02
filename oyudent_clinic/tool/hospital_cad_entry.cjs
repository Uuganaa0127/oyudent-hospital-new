'use strict';

// This function is inlined in the offline CAD bundle, before CadSetup.
function hospitalCAD() {
  const active = new URLSearchParams(location.search).get('mode') === 'cad';
  const linked = active && location.hash === '#case';
  const roles = new WeakMap();
  const arch = p => roles.get(p?.raw);
  const accepts = (p, teeth) => !arch(p) || teeth.every(n => (n < 30 ? 'upper' : 'lower') === arch(p));

  // Keep both native meshes in their exported bite frame. The CAD kernel
  // applies the same editable initial viewing axis to both meshes.
  function project(raw, other) {
    const q = CadProject.create(raw, 'crown', roles.get(raw) === 'upper' ? '-Z' : '+Z');
    return other ? CadProject.opposite(q, other) : q;
  }

  async function load(files) {
    if (!Array.isArray(files) || !files.length || files.length > 2)
      throw Error('Attach a working scan and optionally its opposing scan.');
    const pair = new Map();
    for (const file of files) {
      if (!['upper', 'lower'].includes(file?.kind) || pair.has(file.kind))
        throw Error('Use only one scan for each arch.');
      const {mesh} = CadImport.read(await file.arrayBuffer(), file.name);
      pair.set(file.kind, mesh);
      roles.set(mesh, file.kind);
    }
    return pair.has('upper') ? project(pair.get('upper'), pair.get('lower')) : project(pair.get('lower'));
  }

  // Show the current working jaw, even for a study cast without a tooth.
  // Switching swaps native meshes, never merely the arch labels.
  function setup($, p, change, first) {
    if (!active) return;
    $('Splints').hidden = true;
    if (!linked) return;
    const side = arch(p);
    $('Study').hidden = $('More').hidden = $('SampleBridge').hidden = true;
    $('Mine').hidden = !!side;
    $('Load').hidden = $('Opp').hidden = first && !!side;
    if (first) $('Open').hidden = true;
    let swap = $('SwapArch');
    if (!swap) {
      swap = document.createElement('button');
      swap.id = 'setupSwapArch';
      $('Sources').append(swap);
    }
    const opposite = roles.get(p?.other);
    swap.hidden = !side || !opposite;
    swap.textContent = 'Work on ' + opposite + ' arch';
    swap.onclick = () => {
      if (side && opposite) change(project(p.other, p.raw));
    };
    if (side) {
      $('SourceHeading').textContent = 'Working arch · ' + side;
      $('Badge').textContent = 'Hospital · ' + side + ' · ' + p.axis + ' · Verify axis and scale';
    }
  }

  async function launch(open) {
    const initial = document.getElementById('initial');
    document.getElementById('switchSplint').hidden = true;
    document.title = 'Oyudent CAD · Restorations';
    initial.textContent = linked ? 'Reading Hospital scans…' : 'Preparing the CAD workspace…';
    try {
      if (linked) open(await load(await window.hospitalCase));
      else {
        await CadSamples.init();
        open();
      }
      initial.hidden = true;
    } catch (err) {
      // A bad second mesh must not open the first mesh alone or a practice scan.
      const failure = document.createElement('dialog');
      failure.setAttribute('role', 'alertdialog');
      failure.textContent = 'CAD could not open this case. ' + err.message +
        ' Use Back to clinic to check the scans and reopen the case.';
      failure.oncancel = e => e.preventDefault();
      document.body.append(failure);
      failure.showModal();
      initial.textContent = '';
    }
  }
  return {active, linked, launch, setup, accepts};
}

module.exports = function hospitalCadEntry(html) {
  const marker = 'const HospitalCADEntry = (';
  if (html.includes(marker)) return html;
  const newline = html.includes('\r\n') ? '\r\n' : '\n';
  function replace(from, to) {
    if (html.split(from).length !== 2) throw Error('Review Hospital CAD integration point ' + from);
    html = html.replace(from, () => to.replace(/\r?\n/g, newline));
  }
  const setup = 'const CadSetup=(()=>{';
  replace(setup, marker + hospitalCAD.toString() + ')();\n' + setup);
  const trigger = '  on("switchSplint",splints);';
  replace(trigger, trigger + '\n  if(HospitalCADEntry.active){HospitalCADEntry.launch(caseSetup);return;}');
  replace('source=local?"user":"study";', 'source=local||HospitalCADEntry.linked?"user":"study";');
  const fdi = 'const i=chosen.indexOf(+b.dataset.fdi);';
  replace(fdi, fdi + '\n      b.disabled=!HospitalCADEntry.accepts(local,[+b.dataset.fdi]);');
  const guard = 'if(!target)throw Error("Load a working scan.");';
  replace(guard, guard + '\n        if(!HospitalCADEntry.accepts(target,chosen))throw Error("Check the working arch and tooth selection.");');
  const render = 'if(!error)updateBridge();fit();';
  replace(render, render + '\n    HospitalCADEntry.setup($,local,q=>{local=q;chosen=[];forms={};render()},options.first);');
  const read = 'async function loadFile(file,role){';
  replace(read, read + '\n    if(HospitalCADEntry.linked&&options.first)return show("Reopen the Hospital case to replace its scans.",true);');
  // Keep the header action, which remains available on every manual editing step.
  replace('    if(!cast&&[0,1,2,7].includes(stage))html+=section("",btn("auto","Auto design","magic"));', '');
  // Bring up the manual scan and orientation controls after tooth selection.
  replace('jump(q.kind==="bridge"&&q.result?2:7);',
    'jump(HospitalCADEntry.linked?0:q.kind==="bridge"&&q.result?2:7);');
  return html;
};
