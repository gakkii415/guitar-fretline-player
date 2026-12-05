"""Import chord/timestamp pairs from a saved U-FRET video score. No lyric text is imported."""
import argparse
import json
import re
from html.parser import HTMLParser
from pathlib import Path


class ChordReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.row = self.ruby_text = False
        self.chords = []

    def handle_starttag(self, tag, attrs):
        if tag == 'p':
            self.row = any(key.startswith('data-') for key, _ in attrs)
        if tag == 'rt' and self.row:
            self.ruby_text = True

    def handle_endtag(self, tag):
        if tag == 'p':
            self.row = False
        if tag == 'rt':
            self.ruby_text = False

    def handle_data(self, data):
        if self.ruby_text and data.strip():
            self.chords.append(data.strip())


def extract(path, video):
    source = path.read_text()
    def field(pattern):
        return re.search(pattern, source)[1]
    if field(r"var ytID = '([^']+)'") != video:
        raise ValueError('Video ID mismatch')
    grid = field(r"var chord_change = '([09]+)'")
    reader = ChordReader()
    reader.feed(source)
    bpm = float(field(r"var song_bpm = Number\('([\d.]+)'"))
    changes = {}
    for pair in json.loads(field(r"var tempo_change = JSON.parse\('(.*?)'\)")):
        if pair:
            beat, value = pair.split(',')
            changes[int(beat)] = float(value)
    sec = float(field(r"var start_chord = Number\('([\d.]+)'")) / 1000
    points = []
    for beat, action in enumerate(grid):
        bpm = changes.get(beat, bpm)
        if action == '0':
            points.append([beat, round(sec, 3)])
        sec += 60 / bpm
    for point, chord in zip(points, reader.chords, strict=True):
        point.append(chord)
    return dict(video=video, points=points, end=[len(grid), round(sec, 3)])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html', type=Path)
    parser.add_argument('video')
    args = parser.parse_args()
    print(json.dumps(extract(args.html, args.video), ensure_ascii=False))
