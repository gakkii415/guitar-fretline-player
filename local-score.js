// Only files explicitly selected on this device are parsed. Never render, run
// or request anything from the HTML. Keep the recording and its times together.
const LocalScore = (() => {
  const limit = 5 * 1024 * 1024;
  function requireValue(ok, message = '動画IDと切り替え時刻を含む同期譜を選んでください。') {
    if (!ok) throw new Error(message);
  }

  function parseSavedHTML(text, title) {
    // Same data fields as tools/import-sync.py. Treat markup solely as text.
    function field(pattern) {
      const match = text.match(pattern);
      requireValue(match);
      return match[1];
    }
    const heading = text.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1];
    if (heading) requireValue(heading.includes(title), '曲名が一致しません。同期譜を確認してください。');
    const video = field(/\bytID\s*=\s*['"]([\w-]{11})['"]/);
    const grid = field(/\bchord_change\s*=\s*['"]([09]+)['"]/);
    requireValue(grid.length <= 16000);
    let bpm = Number(field(/\bsong_bpm\s*=\s*Number\(\s*['"]([\d.]+)['"]/));
    let seconds = Number(field(/\bstart_chord\s*=\s*Number\(\s*['"]([\d.]+)['"]/)) / 1000;
    const tempo = JSON.parse(field(/\btempo_change\s*=\s*JSON.parse\(\s*'([^']*)'/));
    requireValue(Array.isArray(tempo));
    const changes = new Map();
    for (const item of tempo) {
      if (!item) continue;
      requireValue(typeof item === 'string' && /^\d+,[\d.]+$/.test(item));
      const [beat, value] = item.split(',').map(Number);
      requireValue(value > 0 && Number.isFinite(value));
      changes.set(beat, value);
    }
    const chords = [];
    let row = false, rt = false;
    for (const [token] of text.matchAll(/<[^>]*>|[^<]+/g)) {
      if (/^<p\b/i.test(token)) row = /\sdata-/i.test(token);
      if (/^<\/p\b/i.test(token)) row = rt = false;
      if (/^<rt\b/i.test(token)) rt = row;
      if (/^<\/rt\b/i.test(token)) rt = false;
      if (rt && token[0] !== '<' && token.trim()) chords.push(token.trim());
    }
    const points = [];
    for (let beat = 0; beat < grid.length; beat++) {
      bpm = changes.get(beat) ?? bpm;
      requireValue(bpm > 0 && Number.isFinite(bpm));
      if (grid[beat] === '0') points.push([beat, +seconds.toFixed(3), chords[points.length]]);
      seconds += 60 / bpm;
    }
    requireValue(chords.length === points.length, 'コード数と切り替え時刻の数が合いません。');
    return {video, points, end: [grid.length, +seconds.toFixed(3)]};
  }

  function parse(text, target) {
    requireValue(typeof text === 'string' && text.length <= limit);
    text = text.trim();
    const raw = text.startsWith('<') ? parseSavedHTML(text, target.title) : JSON.parse(text);
    const data = raw?.score ?? raw;
    requireValue(typeof data?.video === 'string' && /^[\w-]{11}$/.test(data.video));
    for (const meta of [raw, raw.song, data]) {
      if (!meta) continue;
      if (meta.video != null) requireValue(meta.video === data.video, '動画IDが一致しません。');
      if (meta.title) requireValue(meta.title === target.title, '曲名が一致しません。');
      if (meta.artist) requireValue(String(meta.artist).toLowerCase().replace(/\s/g,'') === target.artist.toLowerCase().replace(/\s/g,''), 'アーティストが一致しません。');
    }
    requireValue(Array.isArray(data.points) && data.points.length > 0 && data.points.length <= 4096);
    requireValue(Array.isArray(data.end) && data.end.length === 2);
    const harmonies = new Set();
    let beat = -1, time = -1;
    function advance(b, t) {
      requireValue(Number.isFinite(b) && b >= 0 && b <= 16000 && b > beat &&
        Number.isFinite(t) && t >= 0 && t <= 7200 && t > time,
        '譜面の拍または切り替え時刻が正しくありません。');
      beat = b;
      time = t;
    }
    const points = data.points.map(point => {
      requireValue(Array.isArray(point) && point.length === 3);
      const [b, t, name] = point;
      advance(b, t);
      requireValue(typeof name === 'string' && name.length <= 28);
      if (/^N\.?C\.?$/i.test(name)) return [b, t, 'N.C.'];
      harmonies.add(name);
      return [b, t, name];
    });
    advance(...data.end);
    requireValue(harmonies.size > 0 && harmonies.size <= 128);
    // Never trust supplied URLs, labels, HTML, fingerings or event objects.
    const {forms, shapes} = localVoicings([...harmonies]);
    const clean = {video: data.video, points, end: data.end};
    const song = {...target, video: data.video, capo: 4, shapes};
    song.events = eventsFromReference(song, {...clean, forms, sections: [[0,'演奏']], cues: {}});
    return {song, saved: JSON.stringify(clean)};
  }
  return {parse, limit};
})();
