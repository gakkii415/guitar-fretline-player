// Reference times belong to one recording. Fingering/capo choices are applied afterwards.
function eventsFromReference(song, score) {
  if (song.video !== score.video) throw new Error('Video mismatch: ' + song.id);
  const events = [];
  if (score.points[0][1] > 0) {
    events.push({ t: 0, c: '待機', part: '映像イントロ', cue: '' });
  }
  let section = 0;
  for (const [i, [beat, t, harmony]] of score.points.entries()) {
    const [nextBeat, nextTime] = score.points[i + 1] || score.end;
    if (!Number.isFinite(t) || t < 0 || !(nextTime > t && nextBeat > beat)) {
      throw new Error('Invalid score position: ' + song.id + ' / ' + beat);
    }
    while (section + 1 < score.sections.length && score.sections[section + 1][0] <= beat) section++;
    const c = harmony === 'N.C.' ? '休み' : (score.forms[harmony] || harmony);
    if (c !== '休み' && !(song.shapes || shapes)[c]) throw new Error('Missing fingering: ' + c);
    events.push({t, c, n: nextBeat - beat, part: score.sections[section][1], cue: score.cues[beat] || ''});
  }
  events.push({t: score.end[1], c: '終了', part: '演奏終了', cue: ''});
  return events;
}

for (const song of songs) {
  const score = timedScores[song.id];
  if (score) song.events = eventsFromReference(song, score);
}
