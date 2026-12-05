const {test}=require('node:test');
const assert=require('node:assert/strict');
const {GuitarAudio,chordNotes,makeTimeline}=require('../guitar-audio.js');
const shapes={G:['320003','320004'],C:['x32010','032010'],Em7:['020000','020000']};
const events=[{t:0,c:'G',n:4},{t:4,c:'C',n:4},{t:8,c:'終了'}];
class Param{
 constructor(){this.value=1;this.events=[];}
 setValueAtTime(value,time){this.events.push(['set',value,time]);this.value=value;}
 linearRampToValueAtTime(value,time){this.events.push(['ramp',value,time]);this.value=value;}
 setTargetAtTime(value,time){this.events.push(['target',value,time]);this.value=value;}
 cancelScheduledValues(time){this.events.push(['cancel',time]);}
 cancelAndHoldAtTime(time){this.events.push(['hold',time]);}
}
class Context{
 constructor(){this.state='running';this.currentTime=0;this.sources=[];this.destination={};this.resumeCalls=0;}
 resume(){this.resumeCalls++;return Promise.resolve();}
 createGain(){return{gain:new Param(),connect(){},disconnect(){}};}
 createDynamicsCompressor(){return{threshold:{},knee:{},ratio:{},attack:{},release:{},connect(){}};}
 createWaveShaper(){return{connect(){}};}
 createPeriodicWave(real,imaginary){return{real,imaginary};}
 createOscillator(){
  const source={frequency:{value:440},starts:[],stops:[],setPeriodicWave(wave){this.wave=wave;},connect(){},disconnect(){this.disconnected=true;},start(t){this.starts.push(t);},stop(t){this.stops.push(t);}};
  this.sources.push(source);return source;
 }
}
async function enabled(chart=events,fingerings=shapes,capo=0){
 const original=global.AudioContext;global.AudioContext=Context;
 try{const g=new GuitarAudio();g.setSong(chart,fingerings,capo);assert.equal(await g.enable(),true);return g;}
 finally{global.AudioContext=original;}
}
function advance(g,time,rate=1){g.context.currentTime=time/rate;g.sync(time,rate);}
function pitches(g){return g.context.sources.map(source=>Math.round(69+12*Math.log2(source.frequency.value/440)));}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}

test('notes match six-string tuning, muted strings, open strings and capo',()=>{
 assert.deepEqual(chordNotes(shapes.G),[43,47,50,55,59,67]);
 assert.deepEqual(chordNotes(shapes.C,2),[50,54,57,62,66]);
 assert.deepEqual(chordNotes(shapes.Em7,7),[47,54,57,62,66,71]);
 for(const shape of [undefined,['xxxxxx'],['bad']])assert.deepEqual(chordNotes(shape),[]);
});

test('timeline ignores beat counts and coalesces consecutive identical displayed chords',()=>{
 const timeline=makeTimeline([{t:0,c:'G',n:4},{t:2,c:'G',n:4.5},{t:3,c:'休み'},{t:3.5,c:'休み'},
  {t:4,c:'G',n:1.5},{t:5,c:'C',n:99},{t:6,c:'終了'}],shapes,0);
 assert.deepEqual(timeline.map(e=>e.time),[0,3,4,5,6]);
 assert.deepEqual(timeline[1].notes,[]);assert.deepEqual(timeline.at(-1).notes,[]);
});

test('default off allocates no context; enabling also makes no sample requests',async()=>{
 const originalFetch=global.fetch;let requests=0;global.fetch=()=>{requests++;throw new Error('Unexpected audio download');};
 try{
  const g=new GuitarAudio();assert.equal(g.enabled,false);assert.equal(g.volume,.7);
  g.setSong(events,shapes,0);g.sync(1);assert.equal(g.context,null);assert.equal(g.voices.size,0);
  const on=await enabled();on.sync(0);assert.equal(requests,0);assert.equal(on.context.sources.length,6);
 }finally{global.fetch=originalFetch;}
});

test('a chord starts simultaneously, holds an electronic tone, then decays within 0.7–0.9 seconds',async()=>{
 const g=await enabled();g.sync(0);
 assert.deepEqual(g.context.sources.map(s=>s.starts),Array(6).fill([0]));
 assert.deepEqual(pitches(g),chordNotes(shapes.G));
 assert(g.wave.imaginary[2]>0,'harmonics distinguish it from a pure sine');
 for(const voice of g.group){
  const automation=voice.gain.gain.events;
  assert(automation.some(([type,value,time])=>type==='set'&&value>0&&time>.6),'sustained plateau');
  assert(voice.source.stops[0]>=.7&&voice.source.stops[0]<=.9);
  assert(automation.some(([type,value,time])=>type==='ramp'&&value===0&&time>=.7&&time<=.9));
 }
});

test('all five rates schedule each chord once, with no per-beat or repeated-event attacks',async()=>{
 for(const rate of [.5,.75,1,1.5,2]){
  const g=await enabled([{t:0,c:'G',n:4},{t:1,c:'G',n:1.5},{t:2,c:'G',n:8},{t:4,c:'C',n:4},{t:8,c:'終了'}]);
  for(let wall=0;wall<(4-.17*rate)/rate;wall+=.1)advance(g,wall*rate,rate);
  assert.equal(g.context.sources.length,6,`one G attack at ${rate}x`);
  const time=4-.1*rate;advance(g,time,rate);
  assert.equal(g.context.sources.length,11,`one upcoming C at ${rate}x`);
  const expectedStart=g.context.currentTime+.1;
  for(const source of g.context.sources.slice(6))assert(Math.abs(source.starts[0]-expectedStart)<1e-8);
  const count=g.context.sources.length;g.sync(time,rate);advance(g,4,rate);advance(g,4+.1*rate,rate);
  assert.equal(g.context.sources.length,count,'same chord is not retriggered at its scheduled boundary');
  assert.deepEqual(pitches(g),[...chordNotes(shapes.G),...chordNotes(shapes.C)]);
 }
});

test('chart, fingering and capo edits automatically change the generated notes',async()=>{
 const g=await enabled();g.sync(0);const old=g.context.sources.slice();
 g.setSong([{t:0,c:'Custom'},{t:2,c:'G'},{t:4,c:'終了'}],{...shapes,Custom:['x02010']},7);
 assert.equal(g.anchor,null);assert(old.every(s=>s.stops.at(-1)===0));
 g.sync(0);assert.deepEqual(pitches(g).slice(6),[52,59,62,67,71]);
 advance(g,1.9);assert.deepEqual(pitches(g).slice(-6),chordNotes(shapes.G,7));
});

test('off cancels future attacks before they start and cannot play until enabled again',async()=>{
 const g=await enabled();g.sync(3.9);
 const future=g.context.sources.filter(s=>s.starts[0]>0);assert.equal(future.length,5);
 g.disable();assert.equal(g.enabled,false);assert.equal(g.ready,false);
 for(const source of future)assert(source.stops.at(-1)<source.starts[0]);
 const before=g.context.sources.length;g.sync(4);assert.equal(g.context.sources.length,before);
});

test('negative timing offsets wait for the first chart change',async()=>{
 const g=await enabled();g.sync(-.5);assert.equal(g.context.sources.length,0);
 g.context.currentTime=.4;g.sync(-.1);assert.equal(g.context.sources.length,6);
 assert(Math.abs(g.context.sources[0].starts[0]-.5)<1e-8);
});

test('a fast next chord cuts the previous envelope, and repeated holds cannot postpone release',async()=>{
 const g=await enabled([{t:0,c:'G'},{t:.3,c:'C'},{t:2,c:'終了'}]);g.sync(0);
 const previous=g.context.sources.slice();advance(g,.2);
 assert(previous.every(s=>Math.abs(s.stops.at(-1)-.33)<1e-8),'first chord releases at the next change');
 g.stop();const stopped=g.context.sources.map(source=>source.stops.at(-1));
 g.context.currentTime=.21;g.stop();assert.deepEqual(g.context.sources.map(source=>source.stops.at(-1)),stopped);
 assert(previous.every(s=>Math.abs(s.stops.at(-1)-.23)<1e-8),'hold moves a future release earlier');
});

test('seek, rate change and missed lookahead cancel old notes without replaying a backlog',async()=>{
 const g=await enabled([{t:0,c:'G'},{t:.4,c:'C'},{t:.8,c:'Em7'},{t:2,c:'終了'}]);g.sync(0);
 g.context.currentTime=1.2;g.sync(1.2);assert.equal(g.context.sources.length,12,'only current Em7 is caught up');
 const active=g.context.sources.slice(-6);g.sync(.1,2);
 assert.equal(g.anchor.rate,2);assert.equal(g.context.sources.length,23,'seek plays only destination G and the next C inside lookahead');
 assert(active.every(s=>s.stops.at(-1)<=1.23));
 g.context.currentTime=1.3;g.sync(.3,2);assert.equal(g.context.sources.length,23,'the upcoming C is not queued twice');
});

test('waiting, rest, missing fingering and end events are silent and cut earlier voices',async()=>{
 const g=await enabled([{t:0,c:'待機'},{t:1,c:'G'},{t:1.3,c:'休み'},{t:2,c:'C'},
  {t:2.3,c:'Unknown'},{t:3,c:'G'},{t:3.3,c:'終了'}]);
 g.sync(0);assert.equal(g.context.sources.length,0);
 for(const [start,end,count] of [[1,1.3,6],[2,2.3,11],[3,3.3,17]]){
  advance(g,start);const current=g.group.slice();advance(g,end-.1);
  assert.equal(g.context.sources.length,count);assert.equal(g.group.length,0);
  assert(current.every(v=>Math.abs(v.source.stops.at(-1)-(end+.03))<1e-8));
 }
 advance(g,4);assert.equal(g.context.sources.length,17);
});

test('suspended or invalid clocks cannot start notes',async()=>{
 const g=await enabled();g.context.state='suspended';g.sync(0);assert.equal(g.context.sources.length,0);
 g.context.state='running';
 for(const [time,rate] of [[NaN,1],[Infinity,1],[0,-1],[0,0],[0,Infinity]])g.sync(time,rate);
 assert.equal(g.context.sources.length,0);
});

test('volume changes smoothly and output uses a bounded soft ceiling',async()=>{
 const g=await enabled();assert.equal(g.master.gain.value,.7);
 g.setVolume(2);assert.equal(g.volume,1);assert.deepEqual(g.master.gain.events.at(-1),['target',1,0]);
 g.setVolume(-1);assert.equal(g.volume,0);
 assert(g.limiter.ratio.value>1);assert(g.ceiling.curve.every(v=>Math.abs(v)<1));
 assert(g.ceiling.curve[2048]===0);
});

test('resume is invoked during enable, and turning off while it is pending prevents later playback',async()=>{
 const original=global.AudioContext,gate=deferred();
 global.AudioContext=class extends Context{resume(){this.resumeCalls++;return gate.promise;}};
 try{
  const g=new GuitarAudio();g.setSong(events,shapes,0);const enabling=g.enable();
  assert.equal(g.context.resumeCalls,1,'resume happens before enable returns to the click handler');
  g.sync(0);assert.equal(g.context.sources.length,0,'no notes before resume finishes');
  g.disable();gate.resolve();assert.equal(await enabling,false);
  assert.equal(g.enabled,false);assert.equal(g.ready,false);g.sync(0);assert.equal(g.context.sources.length,0);
 }finally{global.AudioContext=original;}
});

test('a stale resume completion or failure cannot change a newer enable',async()=>{
 const original=global.AudioContext,first=deferred(),second=deferred();let call=0;
 global.AudioContext=class extends Context{resume(){return (++call===1?first:second).promise;}};
 try{
  const g=new GuitarAudio(),old=g.enable();g.disable();const current=g.enable();
  first.resolve();assert.equal(await old,false);assert.equal(g.ready,false);
  second.resolve();assert.equal(await current,true);assert.equal(g.ready,true);
  const stale=deferred();g.context.resume=()=>stale.promise;const rejected=g.enable();
  g.disable();g.context.resume=()=>Promise.resolve();assert.equal(await g.enable(),true);
  stale.reject(new Error('Old resume failed'));await assert.rejects(rejected,/Old resume failed/);
  assert.equal(g.enabled,true);assert.equal(g.ready,true);
 }finally{global.AudioContext=original;}
});

test('resume failure leaves sound off and a user retry succeeds without rebuilding the context',async()=>{
 const original=global.AudioContext;let attempts=0;
 global.AudioContext=class extends Context{resume(){return ++attempts===1?Promise.reject(new Error('Resume blocked')):Promise.resolve();}};
 try{
  const g=new GuitarAudio();await assert.rejects(g.enable(),/Resume blocked/);const context=g.context;
  assert.equal(g.enabled,false);assert.equal(g.ready,false);assert.equal(await g.enable(),true);
  assert.equal(g.context,context);assert.equal(g.context.sources.length,0);
 }finally{global.AudioContext=original;}
});

test('ended oscillators release their nodes and voice bookkeeping',async()=>{
 const g=await enabled();g.sync(0);const sources=g.context.sources.slice();
 for(const source of sources)source.onended();
 assert.equal(g.voices.size,0);assert(sources.every(source=>source.disconnected));
});
