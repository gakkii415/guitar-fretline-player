const test = require('node:test');
const assert = require('node:assert/strict');
require('../local-voicings.js');

function verify(harmony, display, expected, bass) {
  const {forms,shapes} = localVoicings([harmony]);
  assert.equal(forms[harmony],display);
  const [shape,fingers] = shapes[display];
  assert.match(shape,/^[x0-5]{6}$/);
  assert.match(fingers,/^[0-4]{6}$/);
  const sounded=[], pressed=[];
  for (const [i,f] of [...shape].entries()) {
    assert.equal(fingers[i]==='0',f==='x'||f==='0');
    if (f==='x') continue;
    sounded.push([40,45,50,55,59,64][i]+Number(f)+4);
    if (f!=='0') pressed.push(Number(f));
  }
  assert.ok(Math.max(...pressed)-Math.min(...pressed)<=3);
  assert.deepEqual(sounded,[...sounded].sort((a,b)=>a-b));
  assert.deepEqual(new Set(sounded.map(n=>n%12)),new Set(expected));
  if (bass!==undefined) assert.equal(sounded[0]%12,bass);
}

test('familiar shape remains exact with capo 4',()=>{
  verify('E','C',[4,8,11]);
  assert.deepEqual(localVoicings(['E']).shapes.C,['x32010','032010']);
});
test('Unicode accidentals keep the original input key and get ASCII diagrams',()=>{
  verify('F♯M7','Dmaj7',[6,10,1,5]);
  verify('D♭7','A7',[1,5,8,11]);
  verify('Am7-5','Fm7b5',[9,0,3,7]);
  const {forms,shapes} = localVoicings(['D♭7','C#7','D♭7']);
  assert.equal(forms['D♭7'],forms['C#7']);
  assert.deepEqual(Object.keys(shapes),['A7']);
});
test('slash bass and all chord tones are preserved even for added bass notes',()=>{
  verify('D/F♯','Bb/D',[2,6,9],6);
  verify('C/D','Ab/Bb',[0,4,7,2],2);
  verify('E/B','C/G',[4,8,11],11);
});
test('no approximation for impossible shapes or unsafe input',()=>{
  assert.throws(()=>localVoicings(['Cdim7/G']),/カポ4/);
  for (const bad of ['__proto__','constructor','Cconstructor','CtoString','A<script>','G\n','N.C.','D/nope','',null,5,{}]) {
    assert.throws(()=>localVoicings([bad]),/未対応/);
  }
  assert.throws(()=>localVoicings('C'));
  const {forms,shapes} = localVoicings([]);
  assert.equal(Object.getPrototypeOf(forms),null);
  assert.equal(Object.getPrototypeOf(shapes),null);
});
