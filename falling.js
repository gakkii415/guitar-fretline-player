/* A practice arrangement derived from the recording-specific chord timeline. */
(() => {
  const el = id => document.getElementById(id);
  const board = el('fall-board'), ctx = board.getContext('2d');
  const speed = 178;
  const thumb = {name:'親', color:'#a44500'};
  const fingers = [null, {name:'小', color:'#993469'}, {name:'薬', color:'#6746ac'},
    {name:'人', color:'#00699e'}, thumb, thumb, thumb];
  const target = string => 157 + 23 * (string - 1);
  const tuning = [0, 64, 59, 55, 50, 45, 40];
  const intro = [[6,5,4,5],[5,4,3,4],[4,3,2,3],[5,4,3,4]];
  const descriptions = {down:'↓ ダウンストローク', up:'↑ アップストローク'};
  const previewAudio = new GuitarAudio();
  let selected, forms, score = [], time = 0, columns = 3, preview = false, origin, counter = 0;

  function makeScore(song, shapes, mixed) {
    const rows = [];
    for (let i = 0; i < song.events.length - 1; i++) {
      const e = song.events[i], shape = shapes[e.c]?.[0];
      if (!shape) continue;
      const notes = [...shape].flatMap((f,k) => f === 'x' ? [] : [{string:6-k,fret:Number(f)}]);
      if (!notes.length) continue;
      const duration = song.events[i+1].t - e.t;
      const grid = Number(e.n);
      const stepSize = grid > 0 && duration / grid < .48 ? 2 : 1;
      const beats = grid > 0 ? grid : Math.max(1, Math.round(duration / .75));
      const steps = Math.max(1, Math.ceil(beats / stepSize));
      const introIndex = song.video === '7HgJIAUtICU' ? [6.844,9.901,12.959,16.016].indexOf(e.t) : -1;
      const count = introIndex >= 0 ? 4 : steps;
      const pattern = [notes[0],notes[Math.min(1,notes.length-1)],notes[Math.min(2,notes.length-1)],notes[Math.min(1,notes.length-1)]];
      for (let beat = 0; beat < count; beat++) {
        let kind = 'single', group = [pattern[beat % 4]];
        if (mixed) {
          kind = ['single','together','down','up'][beat % 4];
          group = kind === 'single' ? [notes[0]] : kind === 'together' ? [notes[0],notes.at(-1)] : notes;
        } else if (introIndex >= 0) {
          group = [notes.find(n => n.string === intro[introIndex][beat]) || group[0]];
        }
        const fraction = introIndex >= 0 ? beat / count : beat * stepSize / beats;
        const at = e.t + duration * fraction;
        const first = group[0], y = mixed ? 245 : target(first.string);
        rows.push({at,entry:at-(y+10)/speed,y,first,group,kind,shape,chord:e.c,lane:0});
      }
    }
    // Allocate each fret's entire overlapping cluster before laying out any part of it.
    const clusters = new Map();
    for (const row of rows.slice().sort((a,b) => a.entry-b.entry)) {
      const key = mixed ? 0 : row.first.fret;
      let cluster = clusters.get(key);
      if (!cluster || row.entry >= cluster.end) {
        cluster = {ends:[],end:-Infinity}; clusters.set(key,cluster);
      }
      let lane = cluster.ends.findIndex(end => end <= row.entry);
      if (lane < 0) lane = cluster.ends.length;
      cluster.ends[lane] = row.at;
      cluster.end = Math.max(cluster.end,row.at);
      row.lane = lane; row.cluster = cluster;
    }
    return rows;
  }

  function line(x,y,u,v,color,width=1) {
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v); ctx.strokeStyle=color; ctx.lineWidth=width; ctx.stroke();
  }
  function label(value,x,y,color='#565962',size=13) {
    ctx.font='600 '+size+'px -apple-system, sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle=color; ctx.fillText(value,x,y);
  }
  function ball(x,y,r,open,color,mark='') {
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=open?'#fff':color; ctx.fill();
    if(open){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();}
    if(mark)label(mark,x,y+.4,open?color:'#fff',r*1.48);
  }
  function draw(t) {
    time=t;
    const mixed=el('arrangement').value==='mixed', end=mixed?316:430;
    const scale=Math.max(1,(board.clientWidth||440)/440*(window.devicePixelRatio||1));
    const w=Math.round(440*scale),h=Math.round(310*scale);
    if(board.width!==w||board.height!==h){board.width=w;board.height=h;}
    ctx.setTransform(w/440,0,0,h/310,0,0);ctx.clearRect(0,0,440,310);
    const width=(end-90)/columns, xpos=f=>f===0?62:90+(f-.5)*width;
    for(let s=1;s<=6;s++){
      const finger=fingers[s];
      label(s+'弦 '+finger.name,22,target(s),finger.color,12);
      line(46,target(s),end,target(s),finger.color,1+s*.12);
    }
    for(let f=0;f<=columns;f++){
      const x=90+f*width;line(x,mixed?146:0,x,281,f===0?'#80858c':'#d8dce1',f===0?2:1);
      if(f<columns)label(f+1,xpos(f+1),297);
    }
    label('開放',62,297);
    let lo=0,hi=score.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(score[mid].at<=t)lo=mid+1;else hi=mid;}
    const next=score[lo];
    let cue='演奏終了';
    if(next){
      const n=next.first;
      cue=descriptions[next.kind] || (next.kind==='together'?next.group.map(g=>g.string+'弦').join('＋')+' 同時':n.string+'弦 · '+(n.fret?n.fret+'フレット':'○ 開放'));
      if(mixed){
        label(next.chord,180,112,'#1d1d1f',26);
        [...next.shape].forEach((f,k)=>{
          const y=target(6-k);
          if(f==='x')label('×',62,y);else ball(xpos(Number(f)),y,6,f==='0',fingers[6-k].color);
        });
      }
    }
    el('fall-cue').textContent=cue;
    if(mixed){line(332,0,332,281,'#d8dce1');label('弾く',380,269);}
    for(let i=lo;i<score.length && score[i].at-t<1.65;i++){
      const n=score[i],y=n.y-(n.at-t)*speed;
      if(y < -10)continue;
      const lanes=n.cluster.ends.length,space=Math.min(mixed?80:27,(mixed?92:n.first.fret?width-4:44)/lanes);
      const x=(mixed?379:xpos(n.first.fret))+(n.lane-(lanes-1)/2)*space;
      const stroke = n.kind==='down'||n.kind==='up';
      const group = n.kind==='together'?n.group:[n.first];
      const slot = space / group.length;
      for(const [j,note] of group.entries()){
        const finger=fingers[note.string];
        const color=stroke?'#374151':finger.color;
        const cx=x+(j-(group.length-1)/2)*Math.min(22,slot);
        line(cx,y,cx,n.y,color+'55',1.25);
        const half=Math.min(12,Math.max(2,slot/2-1));
        line(cx-half,n.y,cx+half,n.y,color,3);
        const radius=Math.min(10,Math.max(1.5,slot/2-1));
        ball(cx,y,radius,!stroke&&note.fret===0,color,stroke?(n.kind==='down'?'↓':'↑'):finger.name);
      }
    }
  }
  function rebuild(){
    const mixed=el('arrangement').value==='mixed';
    score=makeScore(selected,forms,mixed);
    columns=Math.max(3,...score.map(n=>Math.max(...[...n.shape].filter(f=>f!=='x').map(Number))));
    const timeline=score.map(n=>({time:n.at,notes:n.group.map(g=>tuning[g.string]+g.fret+selected.capo)}));
    for(const audio of [guitar,previewAudio]){audio.stop();audio.timeline=timeline;}
    el('fall-help').textContent=mixed?'左でコードを準備。右の玉が横棒に届いたら、上に表示された弾き方で弾く。':'玉の中心が弦の横棒に届いたら弾く。○ は開放弦。';
    draw(time);
  }
  function stopPreview(){
    if(!preview)return;
    preview=false;counter++;previewAudio.disable();el('preview').textContent='動画なしで練習';
  }
  el('preview').onclick=async()=>{
    if(preview){stopPreview();return;}
    player?.pauseVideo?.();
    const start=time>0 && time<score.at(-1)?.at ? time : Math.max(0,(score[0]?.at||0)-2);
    preview=true;const current=++counter;el('preview').textContent='練習を一時停止';
    try{await previewAudio.enable();}catch{}
    if(current!==counter)return;
    origin=performance.now()/1000-start;
    function frame(){
      if(current!==counter)return;
      const t=performance.now()/1000-origin;
      draw(t);previewAudio.sync(t);
      if(t>=(score.at(-1)?.at||0)){stopPreview();return;}
      requestAnimationFrame(frame);
    }
    frame();
  };
  el('arrangement').onchange=()=>{stopPreview();rebuild();};
  window.Falling={select(song,shapes){
    stopPreview();selected=song;forms=shapes;time=0;
    el('capo-label').textContent=(song.capo?'カポ '+song.capo+'・カポから数えたフレット':'カポなし')+'　／　練習用アレンジ';
    rebuild();
  },draw,stopPreview,previewing:()=>preview};
  window.addEventListener('resize',()=>{if(selected)draw(time);});
})();
