// Browser counterpart of tools/arrange-score.py for a capo at fret 4.
// Inputs are isolated concert-pitch chords. No timing or recording data is inferred.
(() => {
  'use strict';
  const names = 'C C# D Eb E F F# G Ab A Bb B'.split(' ');
  const tuning = [40,45,50,55,59,64];
  const aliases = new Map([['M7','maj7'],['M9','maj9'],['m7-5','m7b5']]);
  const intervals = {
    '':[0,4,7], m:[0,3,7], '7':[0,4,7,10], m7:[0,3,7,10], maj7:[0,4,7,11],
    mM7:[0,3,7,11], dim:[0,3,6], dim7:[0,3,6,9], m7b5:[0,3,6,10],
    aug:[0,4,8], sus4:[0,5,7], sus2:[0,2,7], '7sus4':[0,5,7,10],
    add9:[0,2,4,7], madd9:[0,2,3,7], '6':[0,4,7,9], m6:[0,3,7,9],
    '9':[0,2,4,7,10], m9:[0,2,3,7,10], maj9:[0,2,4,7,11]
  };
  // Familiar voicings from KNOWN that fit the 5 relative frets in the diagram.
  const known = {
    'C':'x32010 032010', 'D':'xx0232 000132', 'E':'022100 023100', 'F':'xxx211 000211',
    'G':'320003 320004', 'A':'x02220 001230', 'B':'xxx442 000231', 'C#':'xxx121 000132',
    'Eb':'xxx343 000132', 'Ab':'xxx544 000321', 'Bb':'xxx331 000231', 'Am':'x02210 002310',
    'Bm':'xxx432 000321', 'Cm':'xxx543 000321', 'Dm':'xx0231 000231', 'Em':'022000 023000',
    'F#m':'xxx222 000111', 'Gm':'xxx333 000111', 'Fm':'xxx111 000111', 'Abm':'xxx444 000111',
    'F#':'xx4322 003211', 'A7':'x02020 002030', 'B7':'x21202 021304', 'C7':'xx2313 002314',
    'D7':'xx0212 000213', 'G7':'320001 320001', 'Eb7':'xx1323 001324', 'F7':'xx3545 001324',
    'Bb7':'xx3334 001112', 'Ab7':'xx1112 001112', 'F#7':'xx4320 003210', 'E7':'020100 020100',
    'Am7':'x02010 002010', 'Bm7':'x20202 020304', 'Dm7':'xx0211 000211', 'Em7':'020000 020000',
    'F#m7':'xx2222 001111', 'Bbm7':'x13121 013121', 'Abm7':'xx1102 001203', 'Gm7':'xx3333 001111',
    'Fm7':'xx1111 001111', 'C#m7':'x42100 032100', 'Dm7b5':'xx0111 000111', 'Am7b5':'x0101x 001020',
    'Cmaj7':'x32000 032000', 'Gmaj7':'320002 320001', 'Fmaj7':'xx3210 003210', 'Asus4':'x02230 001230',
    'A7sus4':'x02030 002030', 'Dsus4':'xx0233 000134', 'Dsus2':'xx0230 000120', 'D6':'xx0202 000102',
    'Cadd9':'x32030 032040', 'G/B':'x20003 020003', 'D/F#':'2x0232 200134', 'A/C#':'x42220 041230',
    'Bb/D':'xx0331 000231', 'E/G#':'4x2100 403100'
  };
  function relative(note) {
    const offset = {'#':1,'♯':1,'b':-1,'♭':-1}[note[1]] || 0;
    return (names.indexOf(note[0]) + offset + 12 - 4) % 12;
  }
  function parse(harmony) {
    const m = typeof harmony === 'string' && harmony.length <= 12 &&
      /^([A-G][#b♯♭]?)([a-zA-Z0-9-]*)(?:\/([A-G][#b♯♭]?))?$/.exec(harmony);
    if (!m) throw new Error('未対応のコードです。');
    const quality = aliases.get(m[2]) ?? m[2];
    if (!Object.hasOwn(intervals, quality)) throw new Error('未対応のコードです。');
    const root = relative(m[1]), bass = m[3] ? relative(m[3]) : null;
    const name = names[root] + quality + (bass === null ? '' : '/' + names[bass]);
    const pitches = new Set(intervals[quality].map(n => (root + n) % 12));
    if (bass !== null) pitches.add(bass);
    return {root,bass,name,pitches};
  }

  function findShape({root,bass,name,pitches}) {
    if (Object.hasOwn(known,name)) return known[name].split(' ');
    const options = tuning.map(open => [0,1,2,3,4,5].filter(f => pitches.has((open+f)%12)));
    const frets = Array(6).fill(-1);
    let best, bestCost = Infinity;
    function evaluate(start,end) {
      const notes = frets.slice(start,end).map((f,i) => f+tuning[start+i]);
      if (new Set(notes.map(n=>n%12)).size !== pitches.size) return;
      const pressed = frets.map((f,i)=>i).filter(i=>frets[i]>0).sort((i,j)=>frets[i]-frets[j]);
      const low = frets[pressed[0]] || 0, high = frets[pressed.at(-1)] || 0;
      if (high - low > 3) return;
      const fingers = Array(6).fill(0);
      let used = 0;
      // Only barre the lowest fret if independent fingers do not suffice.
      if (pressed.length > 4) {
        const group = pressed.filter(i=>frets[i]===low);
        if (group.at(-1)-group[0] >= 4 || frets.slice(group[0],group.at(-1)+1).some(f=>f<low)) return;
        used = 1;
        for (const i of group) fingers[i] = 1;
      }
      for (const i of pressed) if (!fingers[i]) fingers[i] = ++used;
      if (used > 4) return;
      const inverted = bass === null && notes[0]%12 !== root;
      const cost = used*1.1 + (high-low)*.65 + high*.3 + (pressed.length-used)*.45 +
        Math.max(0,5-notes.length)*.6 + (inverted ? 1.2 : 0);
      const shape = frets.map(f=>f<0?'x':f).join('');
      if (cost < bestCost || (cost === bestCost && shape < best[0])) {
        best = [shape,fingers.join('')];
        bestCost = cost;
      }
    }
    // Enumerate contiguous strings in ascending pitch order. Never drop a chord tone.
    function extend(start,i,previous) {
      if (i-start >= Math.max(3,pitches.size)) evaluate(start,i);
      if (i === 6) return;
      for (const f of options[i]) {
        const note = tuning[i]+f;
        if (note < previous || (start===i && bass!==null && note%12!==bass)) continue;
        frets[i] = f;
        extend(start,i+1,note);
        frets[i] = -1;
      }
    }
    for (let start=0; start<=3; start++) extend(start,start,0);
    if (!best) throw new Error(name+' はカポ4で表示範囲内に収まりません。');
    return best;
  }

  globalThis.localVoicings = harmonies => {
    if (!Array.isArray(harmonies)) throw new Error('コードの一覧が必要です。');
    const forms = Object.create(null), shapes = Object.create(null);
    for (const harmony of new Set(harmonies)) {
      const chord = parse(harmony);
      forms[harmony] = chord.name;
      shapes[chord.name] ??= findShape(chord);
    }
    return {forms,shapes};
  };
})();
