/* Electronic chord guide. No AudioContext until enabled; no audio downloads. */
(function(root){
 const tuning=[40,45,50,55,59,64];
 const attack=.008,settle=.055,sustain=.66,duration=.84,sustainLevel=.9;
 function chordNotes(shape,capo=0){
  if(!shape||!/^([0-9x]){6}$/.test(shape[0]))return[];
  return [...shape[0]].flatMap((fret,string)=>fret==='x'?[]:[tuning[string]+Number(fret)+capo]);
 }
 function makeTimeline(events,shapes,capo){
  // Match the displayed chord runs, including silent rest/end boundaries. Beat
  // counts and metadata-only events must not create additional attacks.
  return events.flatMap((event,index)=>index&&event.c===events[index-1].c?[]:
   [{time:event.t,notes:chordNotes(shapes[event.c],capo)}]);
 }
 function envelope(voice,time){
  const age=time-voice.start;
  if(age<=0||age>=duration)return 0;
  if(age<attack)return voice.level*age/attack;
  if(age<settle)return voice.level*(1-(1-sustainLevel)*(age-attack)/(settle-attack));
  if(age<sustain)return voice.level*sustainLevel;
  return voice.level*sustainLevel*(duration-age)/(duration-sustain);
 }
 class GuitarAudio{
  constructor(){
   this.enabled=false;this.ready=false;this.context=null;this.volume=.7;
   this.voices=new Set();this.group=[];this.timeline=[];this.anchor=null;this.cursor=0;this.generation=0;
  }
  async enable(){
   const generation=++this.generation;this.enabled=true;this.ready=false;
   try{
    if(!this.context){
     const AudioContext=root.AudioContext||root.webkitAudioContext;
     if(!AudioContext)throw new Error('AudioContext unavailable');
     this.context=new AudioContext({latencyHint:'interactive'});
     this.master=this.context.createGain();this.master.gain.value=this.volume;
     this.limiter=this.context.createDynamicsCompressor();
     this.limiter.threshold.value=-5;this.limiter.knee.value=3;this.limiter.ratio.value=12;
     this.limiter.attack.value=.002;this.limiter.release.value=.075;
     // The sustained organ harmonics remain audible over a recording. Normalize
     // chord energy by sqrt(note count), then compress peaks. A smooth final
     // ceiling catches compressor attack overshoot without hard PCM clipping.
     this.ceiling=this.context.createWaveShaper();
     const curve=new Float32Array(4097);
     for(let i=0;i<curve.length;i++){
      const x=2*i/(curve.length-1)-1,magnitude=Math.abs(x);
      curve[i]=Math.sign(x)*(magnitude<=.75?magnitude:.75+.2*Math.tanh((magnitude-.75)/.2));
     }
     this.ceiling.curve=curve;this.ceiling.oversample='4x';
     this.master.connect(this.limiter);this.limiter.connect(this.ceiling);this.ceiling.connect(this.context.destination);
     this.wave=this.context.createPeriodicWave(new Float32Array(6),new Float32Array([0,1,.5,.25,.12,.06]));
    }
    // Invoke resume in the click gesture, before the first await (iOS).
    await this.context.resume();
    if(!this.enabled||generation!==this.generation)return false;
    this.ready=true;return true;
   }catch(error){if(generation===this.generation)this.disable();throw error;}
  }
  disable(){this.enabled=false;this.ready=false;this.generation++;this.stop();}
  setVolume(value){
   this.volume=Math.max(0,Math.min(1,value));
   if(this.context)this.master.gain.setTargetAtTime(this.volume,this.context.currentTime,.015);
  }
  setSong(events,shapes,capo){this.stop();this.timeline=makeTimeline(events,shapes,capo);}
  release(voice,when){
   const t=Math.max(this.context.currentTime,when);
   if((voice.releaseAt!==undefined&&voice.releaseAt<=t)||t>=voice.start+duration)return;
   voice.releaseAt=t;
   const gain=voice.gain.gain;
   if(t<=voice.start){
    gain.cancelScheduledValues(t);gain.setValueAtTime(0,t);
    try{voice.source.stop(t);}catch{}
    return;
   }
   if(gain.cancelAndHoldAtTime)gain.cancelAndHoldAtTime(t);
   else{gain.cancelScheduledValues(t);gain.linearRampToValueAtTime(envelope(voice,t),t);}
   gain.linearRampToValueAtTime(0,t+.025);
   try{voice.source.stop(t+.03);}catch{}
  }
  stop(){
   if(this.context)for(const voice of this.voices)this.release(voice,this.context.currentTime);
   this.group=[];this.anchor=null;this.cursor=0;
  }
  playChord(notes,when){
   for(const voice of this.group)this.release(voice,when);
   this.group=[];
   notes.forEach(midi=>{
    const source=this.context.createOscillator(),gain=this.context.createGain();
    const start=when,level=.78/Math.sqrt(notes.length);
    source.setPeriodicWave(this.wave);source.frequency.value=440*2**((midi-69)/12);
    gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(level,start+attack);
    gain.gain.linearRampToValueAtTime(level*sustainLevel,start+settle);
    gain.gain.setValueAtTime(level*sustainLevel,start+sustain);
    gain.gain.linearRampToValueAtTime(0,start+duration);
    source.connect(gain);gain.connect(this.master);
    const voice={source,gain,level,start};this.voices.add(voice);this.group.push(voice);
    source.onended=()=>{this.voices.delete(voice);source.disconnect();gain.disconnect();};
    source.start(start);source.stop(start+duration+.005);
   });
  }
  sync(time,rate=1){
   if(!this.enabled||!this.ready||this.context?.state!=='running'||!Number.isFinite(time)||!Number.isFinite(rate)||rate<=0)return;
   const now=this.context.currentTime;
   const expected=this.anchor?this.anchor.time+(now-this.anchor.audioTime)*this.anchor.rate:time;
   const missed=this.timeline[this.cursor]?.time<time-.18*rate;
   if(this.anchor&&(this.anchor.rate!==rate||Math.abs(time-expected)>.35*rate||missed))this.stop();
   if(!this.anchor){
    // Enable/resume at the current chord once, never replay missed changes.
    let lo=0,hi=this.timeline.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(this.timeline[mid].time<=time)lo=mid+1;else hi=mid;}
    this.cursor=lo;
    const current=this.timeline[lo-1],next=this.timeline[lo];
    if(current&&(!next||(next.time-time)/rate>.08))this.playChord(current.notes,now);
   }
   while(this.cursor<this.timeline.length&&this.timeline[this.cursor].time<=time+.16*rate){
    const event=this.timeline[this.cursor++];
    this.playChord(event.notes,now+Math.max(0,(event.time-time)/rate));
   }
   this.anchor={time,audioTime:now,rate};
  }
 }
 root.GuitarAudio=GuitarAudio;
 if(typeof module!=='undefined')module.exports={GuitarAudio,chordNotes,makeTimeline};
})(typeof window!=='undefined'?window:globalThis);
