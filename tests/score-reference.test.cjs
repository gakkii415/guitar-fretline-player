const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({});
for (const file of ['catalog.js','full-songs.js','timed-scores.js','additional-songs.js','score-timing.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
}
const {songs, timedScores, shapes} = vm.runInContext('({songs,timedScores,shapes})',context);
const legacy = new Set('one-last-kiss shanghai-honey moves-like-jagger payphone the-middle tie-me-down happy-now yoru-odoriko hadaka-live seven-explicit buriki k-bump'.split(' '));
function pitch(name) {
  const note = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[name[0]];
  return (note + ({'#':1,'♭':-1,b:-1}[name[1]] || 0) + 12) % 12;
}
test('new scores identify the recording and carry chord/time pairs',()=>{
  assert.equal(new Set(songs.map(s=>s.id)).size,songs.length);
  for(const s of songs){
    const ref=timedScores[s.id];
    if(!ref){assert.ok(legacy.has(s.id),'Missing reference for '+s.id);continue;}
    assert.equal(ref.video,s.video);
    assert.ok(new URL(ref.source).protocol==='https:');
    const played=s.events.filter(e=>e.c!=='待機' && e.c!=='終了');
    assert.equal(played.length,ref.points.length);
    for(const [i,[beat,sec,harmony]] of ref.points.entries()){
      const e=played[i];
      assert.equal(e.t,sec);
      if(harmony==='N.C.'){assert.equal(e.c,'休み');continue;}
      const form=(s.shapes||shapes)[e.c][0];
      const notes=[...form].flatMap((f,j)=>f==='x'?[]:[([4,9,2,7,11,4][j]+s.capo+Number(f))%12]);
      const quality=harmony.split('/')[0].replace(/^[A-G][#♭b]?/,'');
      const intervals={
        '':[0,4,7],m:[0,3,7],m7:[0,3,7,10],'7':[0,4,7,10],
        maj7:[0,4,7,11],M7:[0,4,7,11],dim:[0,3,6],dim7:[0,3,6,9],
        'm7-5':[0,3,6,10],aug:[0,4,8],sus4:[0,5,7],sus2:[0,2,7],
        add9:[0,2,4,7],madd9:[0,2,3,7],'6':[0,4,7,9],m6:[0,3,7,9],
        '9':[0,2,4,7,10],m9:[0,2,3,7,10],'7-9':[0,1,4,7,10],
        '7sus4':[0,5,7,10]
      }[quality];
      assert.ok(intervals,'Unreviewed chord quality: '+quality);
      const expected=new Set(intervals.map(v=>(v+pitch(harmony))%12));
      assert.deepEqual(new Set(notes),expected,s.id+' chord at beat '+beat);
      if(harmony.includes('/'))assert.equal(notes[0],pitch(harmony.split('/')[1]));
    }
  }
});
test('additional recordings have usable diagrams and traceable, finite score boundaries',()=>{
 const additions=songs.filter(s=>s.scoreEvidence);
 assert.ok(additions.length>0);
 for(const s of additions){
  const ref=timedScores[s.id];
  assert.match(s.video,/^[A-Za-z0-9_-]{11}$/);
  assert.equal(s.scoreEvidence.method,'published-video-score');
  assert.ok(Number.isInteger(s.capo)&&s.capo>=0&&s.capo<=7);
  assert.ok(ref.points.length>20);
  assert.ok(Number.isFinite(ref.end[1])&&ref.end[1]>ref.points.at(-1)[1]);
  assert.ok(ref.points.every(p=>p.length===3&&p.every(v=>typeof v==='string'||Number.isFinite(v))));
  assert.ok(s.events.every((e,i)=>i===0||e.t>s.events[i-1].t),s.id+' timestamps');
  assert.equal(s.events.at(-1).c,'終了');
  for(const [name,[frets,fingers]] of Object.entries(s.shapes)){
   assert.match(frets,/^[x0-9]{6}$/);
   assert.match(fingers,/^[0-4]{6}$/);
   const pressed=[];
   for(let i=0;i<6;i++){
    if(frets[i]==='x'||frets[i]==='0')assert.equal(fingers[i],'0',s.id+' '+name);
    else {assert.notEqual(fingers[i],'0');pressed.push(Number(frets[i]));}
    if(frets[i]!=='x')assert.ok(Number(frets[i])+s.capo<=9,s.id+' photo range');
   }
   if(pressed.length)assert.ok(Math.max(...pressed)-Math.min(...pressed)<=3,s.id+' stretch '+name);
  }
  assert.ok(Object.values(ref.cues).every(c=>!c),'new scores contain no lyric excerpts');
 }
});
test('video mismatch is rejected, and a local timing correction does not shift its neighbors',()=>{
 const s=songs[0],ref=structuredClone(timedScores[s.id]);
 assert.throws(()=>context.eventsFromReference(s,{...ref,video:'other'}),/Video mismatch/);
 ref.points[1][1]+=0.1;
 const updated=context.eventsFromReference(s,ref);
 assert.equal(updated[1].t,s.events[1].t);
 assert.equal(updated[2].t,s.events[2].t+0.1);
 assert.equal(updated[3].t,s.events[3].t);
});
