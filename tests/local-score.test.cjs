const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const scope=vm.createContext({songs:[]});
for (const file of ['score-timing.js','local-voicings.js','local-score.js']) {
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),scope);
}
const local=vm.runInContext('LocalScore',scope);
const target={id:'exercise',title:'練習',artist:'Test'};
const raw={video:'testFile123',points:[[0,1,'E'],[2,2,'N.C.']],end:[4,4]};
const parse=value=>local.parse(JSON.stringify(value),target);
test('saved score HTML keeps video, tempo changes and rests but not markup or lyrics',()=>{
 const text=`<title>練習</title><script>
 var ytID = 'testFile123'; var chord_change = '0909'; var song_bpm = Number('120');
 var tempo_change = JSON.parse('["2,60"]');var start_chord = Number('1000');
 throw new Error('must never run');</script>
 <p data-row="1"><ruby>unrelated<rt>E</rt></ruby><rt>N.C.</rt></p>`;
 const {song,saved}=local.parse(text,target);
 assert.deepEqual(JSON.parse(saved),raw);
 assert.equal(song.capo,4);
 assert.equal(song.events.map(e=>e.c).join(','),'待機,C,休み,終了');
 assert.equal(song.events.map(e=>e.t).join(','),'0,1,2,4');
 assert.throws(()=>local.parse(text.replace('<rt>E</rt>',''),target));
 assert.throws(()=>local.parse(text.replace('練習','別曲'),target));
});
test('only the verified fields survive an import round trip',()=>{
 const result=parse({song:{...target,video:raw.video},score:{...raw,source:'bad',forms:{E:'<svg>'},cues:{0:'bad'}}});
 assert.deepEqual(JSON.parse(result.saved),raw);
 assert.equal(local.parse(result.saved,target).saved,result.saved);
});
test('invalid or mismatched recordings and malformed positions are rejected',()=>{
 for(const value of [{video:'bad'}, {points:[]}, {points:[[1,2,'E'],[2,2,'E']]},
  {end:[4,1.9]}, {end:[1,5]}, {points:[[0,1,'<svg>']]}, {points:[[0,1,'N.C.']]},
  {points:[[0,1,'__proto__']]}, {title:'別曲'}, {artist:'別人'}]) assert.throws(()=>parse({...raw,...value}));
 assert.throws(()=>parse({song:{video:'otherVid123'},score:raw}));
});
