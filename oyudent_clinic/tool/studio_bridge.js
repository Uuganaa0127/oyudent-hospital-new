// This script is placed before either studio initializes. A failed import
// must never display the teaching example as if it were the selected case.
(() => {
  'use strict';
  if (location.hash !== '#case') return;
  const receive = () => {
    if (parent === window) {
      if (location.hostname !== '127.0.0.1') throw Error('Open this case in the hospital.');
      const read = async path => {
        const r = await fetch(path,{cache:'no-store',redirect:'error',credentials:'omit'});
        if (!r.ok) throw Error('Case expired. Reopen the selected record.');
        return r;
      };
      return read('manifest').then(r=>r.json()).then(async rows=>{
        for (const [i,row] of rows.entries()) row.bytes=new Uint8Array(await (await read('file/'+i)).arrayBuffer());
        return rows;
      });
    }
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{window.removeEventListener('message',listener);reject(Error('Reopen this case in the hospital.'))},60000);
      function listener(e) {
        if (e.origin!==location.origin || e.source!==parent || e.data?.type!=='oyudent-case' || e.origin==='null') return;
        window.removeEventListener('message',listener);
        clearTimeout(timer);
        resolve(e.data.files);
      }
      window.addEventListener('message',listener);
    });
  };
  window.hospitalCase=receive().then(rows=>{
    if (!Array.isArray(rows) || !rows.length) throw Error('No scans received.');
    let total=0;
    return rows.map(({kind,ext,bytes},index)=>{
      if (!['upper','lower','cbct'].includes(kind)||!['dcm','dicom','zip','stl','ply','obj'].includes(ext)||
        !(bytes instanceof Uint8Array)||!bytes.length||bytes.length>134217728||(total+=bytes.length)>268435456)
        throw Error('Check the case files and size.');
      const f=new File([bytes],kind+'-'+index+'.'+ext);
      f.kind=kind;
      return f;
    });
  });
  window.hospitalCase.catch(()=>{}); // Handled by the viewer on load.
})();
