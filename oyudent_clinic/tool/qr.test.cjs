'use strict';
const {matrix,draw}=require('../web/hub/qr.js');
const {test}=require('node:test');
const assert=require('node:assert/strict');

// One hexadecimal word per 29-module row. Reference output produced with
// ReportLab qrencoder.QRCode(3, L), QR8bitByte, makeImpl(False, 0).
const vectors=[
  ['https://192.168.55.102:8843/phone',
   '1fc44b7f 10488241 1752275d 1749935d 17499b5d 10477a41 1fd5557f 122a00 1df11cc4 171bb469 17d77447 1bbdda12 15467c4b 1e0e6c69 4ec81cb 1e8e39ea 16511f6b 92b9c6d 15ff5c33 e0ddfba 14c67df0 165117 1fd48b5b 105e1f18 175d39f1 17439c97 175f5719 1051e94a 1fde791b'],
  ['https://[fd00:1::3]:9443/phone',
   '1fc9937f 10477e41 175dd45d 174ee35d 1744435d 10488341 1fd5557f 1dde00 1df66ec4 1e866069 11f88957 9022ca2 1ff11a6b 1c13bc69 5c7741b 1115dbca 1f7a6a4b 13a634d 17e08443 c92280a 14e119f0 13b117 1fdb7b5b 105ddf1b 175279f2 174a63b4 175088b9 105e39d2 1fd1190f'],
  ['https://'+'a'.repeat(39)+'/phone',
   '1fce667f 1046bb41 1751115d 1744665d 174e665d 1046bb41 1fd5557f 1aee00 1df899c4 1da999c9 18c04477 dbdee22 145799cb 48899c9 16e8447b 122ee2a edd99cb aa599cd 17504473 a02ee2a 15e599f0 159b17 1fd4475b 105eed18 175d99f3 17419835 17544539 105aef82 1fd59bd3']
];
test('QR output matches independent Version 3-L samples for IPv4, IPv6 and 53 bytes',()=>{
  for(const [url,expected] of vectors){
    const rows=matrix(url);
    assert.equal(rows.length,29);
    assert.ok(rows.every(r=>r.length===29&&r.every(c=>typeof c==='boolean')));
    assert.equal(rows.map(r=>r.reduce((n,b)=>2*n+Number(b),0).toString(16)).join(' '),expected);
  }
});
test('no QR for private paths, secret-bearing links or long phone URLs',()=>{
  for(const url of ['https://x/phone?code=34343434','https://x/phone#34343434','https://x/phone/123',
    'https://user:pass@localhost/phone','https://'+'a'.repeat(40)+'/phone','javascript:alert(1)',null])assert.equal(matrix(url),null);
  let cleared=false;
  assert.equal(draw('https://x/patient',{replaceChildren:()=>{cleared=true}}),false);
  assert.equal(cleared,true);
});

const id='BkdQeA_lTj-Us4bXczRwNQ';
test('certificate symbols match independent Version 3-L and 4-L output',()=>{
  // qrcode-terminal/vendor/QRCode, error level 1 (L), makeImpl(false,0).
  const samples=[
    ['https://192.168.55.102:8843/p/'+id,
     '1fcc8b7f 10477241 1756175d 174f635d 1742cb5d 104afa41 1fd5557f 1cba00 1df41cc4 393d469 1f790447 1b30aa12 2c28c4b 1f213c69 1364d1cb 1814b9ea 3c1df6b d111c6d 11410c33 d9acfba 14ca3df0 13d117 1fd51b5b 1058cf1a 175599f3 1749fc95 1759c719 105bd94a 1fd0fd1b'],
    ['https://'+'a'.repeat(45)+'/p/'+id,
     '1fc20667f 1046abb41 17530115d 174f6665d 174c6665d 1046fbb41 1fd55557f 18cee00 1df2399c4 10bd999c9 3445447b 8ccee2a fd5199c9 10a1799cd 12d584473 1a3edee2a 16d2b99c3 23f099c5 a5d1447b 10b8aee2a a41099c3 905d99c5 12cd0447b 9bb9ee22 16ccb99f0 1c09b1b 1fd0c475f 105caed13 1754d99f2 17451983a 17540453f 1053eef82 1fdc19bd3']
  ];
  for(const [url,expected] of samples){
    const rows=matrix(url);
    assert.equal(rows.length,url.length>53?33:29);
    assert.equal(rows.map(r=>r.reduce((n,b)=>2*n+Number(b),0).toString(16)).join(' '),expected);
  }
});

test('only canonical public certificate paths fit on cards',()=>{
  const base='https://lab.example/p/';
  for(const url of [base,base+id.slice(1),base+id+'a',base+id+'?user=1',base+id+'#secret',
    base+id+'/',base+id.slice(1)+'%',base+id.slice(1)+'/',base+id.slice(1)+'.',
    'https://private@lab.example/p/'+id,'https://'+'a'.repeat(46)+'/p/'+id]){
    assert.equal(matrix(url),null);
  }
});
