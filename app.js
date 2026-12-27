function fingerings(){return song?.shapes || shapes;}
const $=id=>document.getElementById(id);
const read=key=>{try{return localStorage.getItem(key)}catch{return null}};
function save(key,value){try{localStorage.setItem(key,value)}catch{}}
const fingerColor='#0066cc';
const timingMarkup='<div class="timing"><span>切り替えまで</span><div id="count-track" class="track" role="progressbar" aria-label="次のコードまで" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="progress"></div></div><span id="countdown" aria-hidden="true"></span></div>';
const fmt=t=>Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');
let song,events,player,ready=false,last=-1,shift=0,lastRaw=null,diagramId=0;
let contentTime=0,syncing=false;
const guitar=new GuitarAudio();
let requestedRate=1,soundRequest=0;
// Pixel coordinates measured on the original brown fretboard photograph.
// Crop around the capo, then scale both axes equally to preserve the real neck.
const neckPhoto={width:2172,height:724,left:8,top:134,heightCrop:466,
 frets:[66,333,592,834,1063,1280,1496,1694,1887,2065],
 strings:[182,251,322,399,473,548]};
function diagram(chord){
 const fingering=fingerings()[chord],frets=song.displayFrets,id='neck-'+(++diagramId);
 const [shape,fingers]=fingering||['xxxxxx','000000'];
 const first=song.displayStart;
 const cropLeft=first===1?neckPhoto.left:neckPhoto.frets[first-1]-8;
 const cropWidth=neckPhoto.frets[frets]+9-cropLeft;
 const scale=252/cropWidth,boardHeight=neckPhoto.heightCrop*scale;
 const stringGap=Math.min(...neckPhoto.strings.slice(1).map((value,index)=>value-neckPhoto.strings[index]))*scale;
 const fingerRadius=Math.min(7,stringGap*.44);
 const x=f=>22+((neckPhoto.frets[f-1]+neckPhoto.frets[f])/2-cropLeft)*scale;
 const y=j=>4+(neckPhoto.strings[j]-neckPhoto.top)*scale;
 let marks='';
 for(let j=0;j<6;j++){
  if(!fingering)continue;
  const k=5-j,v=shape[k],finger=Number(fingers[k]);
  if(!finger){
   marks+=v==='x'?'<text x="10" y="'+y(j)+'" font-size="'+Math.min(13,stringGap*.85)+'">×</text>':'<circle class="open-string" cx="10" cy="'+y(j)+'" r="'+fingerRadius+'" fill="none" stroke="currentColor" stroke-width=".8"/>';
   continue;
  }
  const cx=x(song.capo+Number(v));
  marks+='<circle class="finger-marker" cx="'+cx+'" cy="'+y(j)+'" r="'+fingerRadius+'" fill="'+fingerColor+'" stroke="white" stroke-width=".8"/>';
 }
 for(let f=first;f<=frets;f++)marks+='<text x="'+x(f)+'" y="'+(boardHeight+18)+'" font-size="15">'+f+'</text>';
 const bar=song.capo?`<defs><linearGradient id="${id}-capo"><stop stop-color="#242629"/><stop offset=".35" stop-color="#777c80"/><stop offset=".7" stop-color="#33373a"/><stop offset="1" stop-color="#181a1c"/></linearGradient></defs><rect x="${x(song.capo)-3}" y="2" width="6" height="${boardHeight+4}" rx="2" fill="url(#${id}-capo)" stroke="#bfc4c8" stroke-width=".5"/>`:'';
 const board=`<svg class="fretboard-image" x="22" y="4" width="252" height="${boardHeight}" viewBox="${cropLeft} ${neckPhoto.top} ${cropWidth} ${neckPhoto.heightCrop}" aria-hidden="true"><image href="assets/guitar-fretboard.jpg" width="${neckPhoto.width}" height="${neckPhoto.height}"/></svg>`;
 return '<svg role="img" aria-label="'+(fingering?chord+'の指板図':'指板（押さえるコードなし）')+'（'+first+'〜'+frets+'フレット）" viewBox="0 0 282 '+(boardHeight+30)+'">'+board+bar+marks+'</svg>';
}
function card(index,label,active){
 const e=events[index];
 if(!e||(!active&&e.c==='終了'))return '';
 if(e.c==='終了')return '<article class="chord active chord-ended" aria-current="step"><div class="name"><h2 class="long-name">演奏終了</h2></div></article>';
 const state=active?' aria-current="step"':'';
 return '<article class="chord'+(active?' active':'')+'"'+state+'><div class="name"><small>'+label+'</small><h2'+((e?.c?.length>2||!fingerings()[e?.c])?' class="long-name'+(e?.c?.length>5?' extended-name':'')+'"':'')+'>'+(e?.c||'—')+'</h2></div><div class="diagram">'+diagram(e?.c)+'<div class="cue">'+(e?.cue?(fingerings()[e.c]?'<span class="cue-label">歌い出し</span>':'')+e.cue.replace(/(\d+拍)/g,'<span class="beat-cue">$1</span>'):'')+'</div></div></article>';
}
function position(t){let lo=0,hi=events.length;while(lo+1<hi){const m=(lo+hi)>>1;if(events[m].t<=t)lo=m;else hi=m;}return lo;}
function clearCardMotion(){
 const cards=$('cards');
 for(const animation of cards.getAnimations({subtree:true}))animation.cancel();
 cards.querySelector('.chord-exit')?.remove();
}
function render(raw,animate=false){
 const motionAllowed=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(!motionAllowed)clearCardMotion();
 const t=Math.max(0,raw+shift),i=position(t),e=events[i];
 window.Falling?.draw(t);
 if(i!==last){
  clearCardMotion();
  let j=i+1;while(j<events.length&&events[j].c===e.c)j++;
  let k=j+1;while(k<events.length&&events[k].c===events[j].c)k++;
  let previousNext=last+1;
  if(last>=0)while(previousNext<events.length&&events[previousNext].c===events[last].c)previousNext++;
  const advance=motionAllowed&&last>=0&&i===previousNext&&lastRaw!==null&&raw>=lastRaw&&raw-lastRaw<=.35;
  const oldRows=advance?[...$('cards').querySelectorAll(':scope > .chord')]:[];
  const oldTops=oldRows.map(row=>row.getBoundingClientRect().top);
  const oldNext=oldRows[1],oldNextTop=oldTops[1];
  const oldNextSurface=oldNext?getComputedStyle(oldNext).backgroundColor:null;
  const outgoing=oldRows[0];
  const outgoingWidth=outgoing?.getBoundingClientRect().width;
  // Commit the new chord immediately. Motion never queues or delays playback/rendering.
  $('cards').innerHTML=card(i,'現在のコード',true)+timingMarkup+card(j,'次',false)+card(k,'その次',false);
  last=i;
  if(advance&&oldNextTop!=null){
   const rows=[...$('cards').querySelectorAll(':scope > .chord')];
   const distance=oldNextTop-rows[0].getBoundingClientRect().top;
   const timing={duration:120,easing:'ease-in-out'};
   // The meter stays at the current/next boundary. Only whole cards move.
   // Measure each old slot: the meter makes the first interval longer than the others.
   // Keep the departing card only as an inaccessible visual until it exits.
   outgoing.classList.add('chord-exit');outgoing.removeAttribute('aria-current');
   outgoing.setAttribute('aria-hidden','true');outgoing.style.width=outgoingWidth+'px';
   $('cards').append(outgoing);
   const departure=outgoing.animate([{transform:'translateY(0)'},{transform:`translateY(${-distance}px)`}],timing);
   departure.onfinish=()=>outgoing.remove();
   rows.forEach((row,index)=>{
    const rect=row.getBoundingClientRect();
    const offset=oldTops[index+1]!=null?oldTops[index+1]-rect.top:rect.height+parseFloat(getComputedStyle($('cards')).rowGap);
    const start={transform:`translateY(${offset}px)`},end={transform:'translateY(0)'};
    if(index===0){start.backgroundColor=oldNextSurface;end.backgroundColor=getComputedStyle(row).backgroundColor;}
    row.animate([start,end],timing);
   });
  }
 }
 lastRaw=raw;
 let first=i,end=i+1;while(first>0&&events[first-1].c===e.c)first--;while(end<events.length&&events[end].c===e.c)end++;
 const from=events[first].t,next=events[end],remaining=next?Math.max(0,next.t-t):0;
 const percent=next?100*Math.max(0,Math.min(1,(t-from)/(next.t-from))):100;
 $('progress').style.width=percent+'%';
 $('countdown').textContent=next?remaining.toFixed(1)+'秒':'—';
 $('count-track').setAttribute('aria-valuenow',Math.round(percent));
 $('count-track').setAttribute('aria-valuetext',next?'切り替えまで'+remaining.toFixed(1)+'秒':'次のコードはありません');
}
function practiceStart(){
 const first=events.find(e=>fingerings()[e.c]&&/[0-9]/.test(fingerings()[e.c][0]));
 return first?Math.max(0,first.t-shift-3):0;
}
function updateStartOption(){
 const start=practiceStart(),option=$('jump').children[0];
 if(option){option.value=String(start);option.text=start>0?'最初のコードの3秒前':'0:00　最初から';}
 // An unplayed, cued video should also follow a pre-play timing adjustment.
 if(ready&&player.getPlayerState()===5&&contentTime===0){
  player.cueVideoById?.({videoId:song.video,startSeconds:start});
  player.setPlaybackRate?.(requestedRate);
 }
}
function holdSync(){
 guitar.stop();
 if(syncing){clearCardMotion();lastRaw=null;}
 syncing=false;
}
function playbackMessage(message){if($('msg').textContent!==message)$('msg').textContent=message;}
function tick(animate=true){
 if(window.Falling?.previewing() && (!ready || player?.getPlayerState()!==1))return;
 if(!ready||!player)return;
 const state=player.getPlayerState(),sameVideo=player.getVideoData()?.video_id===song.video;
 // A loaded video's ID can remain unchanged while an ad clock is exposed.
 // Never consume that clock unless the selected video reports PLAYING.
 if(state!==1||!sameVideo){
  holdSync();
  playbackMessage(!sameVideo?'本編の再生を待っています。':state===2?'一時停止中':state===0?'再生が終了しました。':state===3?'本編の再開を待っています。':'本編の再生を待っています。');
  return;
 }
 window.Falling?.stopPreview();
 const raw=player.getCurrentTime();
 if(!Number.isFinite(raw)||raw<0){holdSync();return;}
 const motion=animate&&syncing;
 contentTime=raw;syncing=true;
 render(raw,motion);playbackMessage('再生位置に同期中');
 const rate=player.getPlaybackRate?.()||1;
 guitar.sync(raw+shift,rate);
}
function adjust(delta){shift=Math.max(-10,Math.min(10,Math.round((shift+delta)*10)/10));save('sync:'+song.id,shift);$('offset').textContent=shift===0?'標準':Math.abs(shift).toFixed(1)+'秒'+(shift>0?'早':'遅');updateStartOption();guitar.stop();render(contentTime);}
function choose(id){
 song=localSong && id===localSong.id ? localSong : songs.find(s=>s.id===id)||songs[0];
 events=song.events;
 const evidence=$('score-evidence'),ref=timedScores[song.id];
 if(song===localSong){
  const edit=document.createElement('button');
  edit.type='button';edit.className='edit-score';edit.onclick=openScore;
  edit.textContent='カポ4 · '+(temporary?'今回のみ':'保存済み')+' · 同期譜を管理';
  evidence.replaceChildren(edit);
 }else if(ref){const link=document.createElement('a');link.href=ref.source;link.target='_blank';link.rel='noopener';link.textContent='同じ動画の同期譜';evidence.replaceChildren(link);}
 else evidence.textContent='従来の譜面データ';
 song.displayFrets=Math.max(5,...events.flatMap(e=>fingerings()[e.c]?[...fingerings()[e.c][0]].filter(v=>v!=='x').map(v=>song.capo+Number(v)):[]));
 song.displayStart=song.capo?Math.max(1,Math.min(song.capo,song.displayFrets-4)):1;
last=-1;lastRaw=null;contentTime=0;syncing=false;save('practice-song',song.id);$('song').value=song.id;
 guitar.setSong(events,fingerings(),song.capo);
 window.Falling?.select(song, fingerings());
 $('song-title').textContent=song.title;$('artist').textContent=song.artist+(song===localSong?' · カポ4':'');document.title=song.title+'｜Fretline';
 shift=Number(read('sync:'+song.id)??(song.id==='odoriko'?read('odoriko-sync'):0))||0;
 const start=practiceStart();
 $('watch').href='https://www.youtube.com/watch?v='+song.video;$('jump').replaceChildren(new Option(start>0?'最初のコードの3秒前':'0:00　最初から',String(start)));
 let prev='';for(const e of events){if(e.part!==prev&&e.c!=='終了'&&e.c!=='待機')$('jump').add(new Option(fmt(e.t)+'　'+e.part,e.t));prev=e.part;}
 mountPlayer();
 adjust(0);render(0);$('msg').textContent='動画の再生ボタンを押してください。';}
for(const s of songs)$('song').add(new Option(s.title,s.id));
const practiceTrack={id:'back-number-christmas',title:'クリスマスソング',artist:'back number'};
const practiceKey='guitar:timed-score:v1:'+practiceTrack.id;
const localOption=new Option('',practiceTrack.id);
$('song').add(localOption);
const dialog=$('christmas-score'),input=$('score-file'),feedback=$('score-feedback');
let localSong=null,stored=null,temporary=false;

function optionLabel(){
 localOption.text=practiceTrack.title+' / '+practiceTrack.artist+(localSong?'':'（同期譜を選択）');
}
function restoreScore(){
 const data=read(practiceKey);
 if(temporary || (localSong && data===stored))return;
 localSong=null; stored=null;
 if(data){
  try{
   localSong=LocalScore.parse(data,practiceTrack).song;
   stored=data;
  }catch{/* Keep the existing catalog usable if a stored score is corrupt. */}
 }
 optionLabel();
}
function openScore(){
 player?.pauseVideo?.();
 window.Falling?.stopPreview();
 guitar.stop();
 feedback.textContent='';
 $('forget-score').hidden=!localSong;
 $('select-score').textContent=localSong?'別の同期譜を選ぶ':'同期譜を選ぶ';
 dialog.showModal();
}
$('song').onchange=()=>{
 const picker=$('song');
 if(picker.value===practiceTrack.id){
  restoreScore();
  if(!localSong){picker.value=song.id;openScore();return;}
 }
 choose(picker.value);
};
$('select-score').onclick=()=>input.click();
input.onchange=async()=>{
 const file=input.files[0];
 if(!file)return;
 input.value='';
 feedback.textContent='同期譜を確認しています…';
 $('select-score').disabled=true;
 try{
  if(file.size>LocalScore.limit)throw new Error('5MB以下の同期譜を選んでください。');
  const text=await file.text();
  if(!dialog.open)return;
  const parsed=LocalScore.parse(text,practiceTrack);
  localSong=parsed.song;
  stored=parsed.saved;
  save(practiceKey,stored);
  temporary=read(practiceKey)!==stored;
  optionLabel();
  dialog.close();
  choose(localSong.id);
 }catch(error){
  feedback.textContent=error instanceof SyntaxError?'同期譜の形式を確認してください。':error.message;
 }finally{
  $('select-score').disabled=false;
 }
};
$('forget-score').onclick=()=>{
 if(!window.confirm('このブラウザの両方の練習画面から、読み込んだ同期譜を削除しますか？'))return;
 try{localStorage.removeItem(practiceKey);}
 catch{if(!temporary){feedback.textContent='保存した同期譜を削除できませんでした。';return;}}
 localSong=null;stored=null;temporary=false;
 optionLabel();
 dialog.close();
 if(song.id===practiceTrack.id)choose(songs[0].id);
};
window.addEventListener?.('storage',event=>{
 if(event.key!==practiceKey || temporary)return;
 const active=song===localSong;
 restoreScore();
 if(dialog.open)dialog.close();
 if(active)choose(localSong?.id || songs[0].id);
});
restoreScore();
choose(read('practice-song'));
$('early').onclick=()=>adjust(.1);$('late').onclick=()=>adjust(-.1);
$('go').onclick=()=>{if(!ready)return;guitar.stop();const t=Number($('jump').value);player.seekTo(t,true);player.playVideo();tick(false);};
function refreshRates(){
 const rates=ready?(player.getAvailablePlaybackRates?.()||[]):[];
 const actual=ready?(player.getPlaybackRate?.()||1):1;
 document.querySelectorAll('[data-rate]').forEach(button=>{
  const rate=Number(button.dataset.rate);
  button.disabled=!ready||(rates.length>0&&!rates.includes(rate));
  button.setAttribute('aria-pressed',String(rate===actual));
 });
}
document.querySelectorAll('[data-rate]').forEach(button=>button.onclick=()=>{
 if(!ready)return;
 requestedRate=Number(button.dataset.rate);guitar.stop();player.setPlaybackRate(requestedRate);refreshRates();
});
function soundControls(message){
 $('guitar-toggle').setAttribute('aria-checked',String(guitar.enabled));
 $('guitar-toggle').textContent=guitar.enabled?'オン':'オフ';
 $('guitar-volume').disabled=!guitar.enabled;
 $('guitar-status').textContent=message;
}
$('guitar-toggle').onclick=async()=>{
 const request=++soundRequest;
 if(guitar.enabled){guitar.disable();soundControls('玉が横棒に届くタイミングで鳴らします。');return;}
 // Resume audio directly in this user gesture (including iOS).
 const enabling=guitar.enable();soundControls('ガイド音を準備しています…');
 try{
  const enabled=await enabling;if(request!==soundRequest)return;
  if(enabled){soundControls('玉が横棒に届くタイミングで鳴らします。');tick(false);}
 }catch{if(request===soundRequest)soundControls('音を準備できませんでした。もう一度オンにしてください。');}
};
$('guitar-volume').oninput=()=>{
 const value=Number($('guitar-volume').value);guitar.setVolume(value/100);$('guitar-volume-value').textContent=value+'%';
};
function mountPlayer(){
 const chosen=song.video;
 ready=false;holdSync();$('go').disabled=true;refreshRates();
 if(player){player.destroy();player=null;}
 const frame=document.createElement('iframe');frame.id='player';
 frame.title=song.title+'｜YouTube';frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';frame.allowFullscreen=true;
 frame.src='https://www.youtube.com/embed/'+chosen+'?enablejsapi=1&playsinline=1&rel=0&start='+Math.floor(practiceStart())+'&origin='+encodeURIComponent(location.origin);
 document.querySelector('.video').replaceChildren(frame);
 if(!window.YT?.Player)return;
 player=new YT.Player(frame,{events:{
  onReady:e=>{if(song.video!==chosen||e.target!==player)return;ready=true;$('go').disabled=false;
   // Cue once, without autoplay; the first user play starts three seconds before the chart.
   if(player.getPlayerState()!==1)player.cueVideoById?.({videoId:chosen,startSeconds:practiceStart()});
   player.setPlaybackRate?.(requestedRate);refreshRates();tick(false);},
  onStateChange:e=>{if(e.target!==player)return;refreshRates();tick(false);},
  onPlaybackRateChange:e=>{if(e.target!==player)return;requestedRate=e.data;guitar.stop();refreshRates();tick(false);},
  onError:e=>{if(e.target!==player)return;ready=false;holdSync();$('go').disabled=true;refreshRates();$('msg').textContent='YouTubeの再生エラー（'+e.data+'）。YouTubeで開くこともできます。';}
 }});
}
window.onYouTubeIframeAPIReady=mountPlayer;
const api=document.createElement('script');api.src='https://www.youtube.com/iframe_api';api.onerror=()=>{$('msg').textContent='YouTubeに接続できません。通信環境を確認して再読み込みしてください。';};document.head.append(api);setInterval(tick,50);
