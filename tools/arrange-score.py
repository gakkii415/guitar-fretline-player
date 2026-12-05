"""Choose pitch-exact, compact guitar voicings for an imported timed score.

This is a deterministic candidate generator, not a claim of performance review.
It never changes timestamps, chord qualities, inversions, or modulation. Unknown
qualities and chords without a supported fingering fail instead of being guessed.
"""
import argparse
from collections import Counter
from functools import lru_cache
from itertools import product
import json
from pathlib import Path
import re

TUNING = (40, 45, 50, 55, 59, 64)
NAMES = ('C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B')
INTERVALS = {
    '': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10),
    'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11), 'M7': (0, 4, 7, 11),
    'mM7': (0, 3, 7, 11), 'dim': (0, 3, 6), 'dim7': (0, 3, 6, 9),
    'm7-5': (0, 3, 6, 10), 'm7b5': (0, 3, 6, 10),
    'aug': (0, 4, 8), 'sus4': (0, 5, 7), 'sus2': (0, 2, 7),
    '7sus4': (0, 5, 7, 10), 'add9': (0, 2, 4, 7),
    'madd9': (0, 2, 3, 7), '6': (0, 4, 7, 9), 'm6': (0, 3, 7, 9),
    '9': (0, 2, 4, 7, 10), 'm9': (0, 2, 3, 7, 10),
    'maj9': (0, 2, 4, 7, 11), 'M9': (0, 2, 4, 7, 11),
}
KNOWN = {
    'C': ('x32010', '032010'), 'D': ('xx0232', '000132'),
    'E': ('022100', '023100'), 'F': ('xxx211', '000211'),
    'G': ('320003', '320004'), 'A': ('x02220', '001230'),
    'B': ('xxx442', '000231'), 'C#': ('xxx121', '000132'),
    'Eb': ('xxx343', '000132'), 'Ab': ('xxx544', '000321'),
    'Bb': ('xxx331', '000231'), 'Am': ('x02210', '002310'),
    'Bm': ('xxx432', '000321'), 'Cm': ('xxx543', '000321'),
    'Dm': ('xx0231', '000231'), 'Em': ('022000', '023000'),
    'F#m': ('xxx222', '000111'), 'Gm': ('xxx333', '000111'),
    'Fm': ('xxx111', '000111'), 'Abm': ('xxx444', '000111'),
    'C#m': ('xxx654', '000321'), 'F#': ('xx4322', '003211'),
    'A7': ('x02020', '002030'), 'B7': ('x21202', '021304'),
    # The usual x32310 C7 omits G. This tool retains every chord tone.
    'C7': ('xx2313', '002314'), 'D7': ('xx0212', '000213'),
    'G7': ('320001', '320001'), 'C#7': ('x4646x', '013140'),
    'Eb7': ('xx1323', '001324'), 'F7': ('xx3545', '001324'),
    'Bb7': ('xx3334', '001112'), 'Ab7': ('xx1112', '001112'),
    'F#7': ('xx4320', '003210'),
    'E7': ('020100', '020100'), 'Am7': ('x02010', '002010'),
    'Bm7': ('x20202', '020304'), 'Dm7': ('xx0211', '000211'),
    'Em7': ('020000', '020000'), 'F#m7': ('xx2222', '001111'),
    'Bbm7': ('x13121', '013121'), 'Abm7': ('xx1102', '001203'),
    'Gm7': ('xx3333', '001111'), 'Fm7': ('xx1111', '001111'),
    'C#m7': ('x42100', '032100'), 'Dm7b5': ('xx0111', '000111'),
    'Am7b5': ('x0101x', '001020'),
    'Cmaj7': ('x32000', '032000'), 'Gmaj7': ('320002', '320001'),
    'Fmaj7': ('xx3210', '003210'), 'Asus4': ('x02230', '001230'),
    'A7sus4': ('x02030', '002030'), 'Dsus4': ('xx0233', '000134'),
    'Dsus2': ('xx0230', '000120'), 'D6': ('xx0202', '000102'),
    'Cadd9': ('x32030', '032040'), 'G/B': ('x20003', '020003'),
    'D/F#': ('2x0232', '200134'), 'A/C#': ('x42220', '041230'),
    'Bb/D': ('xx0331', '000231'), 'E/G#': ('4x2100', '403100'),
}


def pitch(note):
    match = re.fullmatch(r'([A-G])([#b♯♭]?)', note)
    if not match:
        raise ValueError('Invalid note: ' + note)
    return ({'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[match[1]]
            + {'': 0, '#': 1, '♯': 1, 'b': -1, '♭': -1}[match[2]]) % 12


def parse(chord):
    match = re.fullmatch(r'([A-G][#b♯♭]?)([^/]*)(?:/([A-G][#b♯♭]?))?', chord)
    if not match or match[2] not in INTERVALS:
        raise ValueError('Unsupported chord: ' + chord)
    root, quality, bass = pitch(match[1]), match[2], match[3]
    return root, quality, pitch(bass) if bass else None


def chord_pitches(chord):
    root, quality, bass = parse(chord)
    notes = {(root + interval) % 12 for interval in INTERVALS[quality]}
    if bass is not None:
        notes.add(bass)
    return notes


def transpose(chord, semitones):
    root, quality, bass = parse(chord)
    quality = {'M7': 'maj7', 'M9': 'maj9', 'm7-5': 'm7b5'}.get(quality, quality)
    return NAMES[(root + semitones) % 12] + quality + (
        '/' + NAMES[(bass + semitones) % 12] if bass is not None else '')


def sounding(shape):
    return [TUNING[i] + int(fret) for i, fret in enumerate(shape) if fret != 'x']


def validate_shape(chord, shape, fingers, max_fret=9):
    if not re.fullmatch(r'[x0-9]{6}', shape) or not re.fullmatch(r'[0-4]{6}', fingers):
        return False
    fretted = [int(f) for f in shape if f not in 'x0']
    if fretted and (max(fretted) > max_fret or max(fretted) - min(fretted) > 3):
        return False
    for fret, finger in zip(shape, fingers):
        if (fret not in 'x0') != (finger != '0'):
            return False
    # One finger may barre a single fret; it cannot fret two different frets.
    for finger in '1234':
        positions = [i for i, n in enumerate(fingers) if n == finger]
        if len({shape[i] for i in positions}) > 1:
            return False
        if len(positions) > 1:
            fret = int(shape[positions[0]])
            # A barre cannot pass under an open/lower string and leave it sounding.
            if any(shape[i] == 'x' or int(shape[i]) < fret
                   for i in range(min(positions), max(positions) + 1)):
                return False
    notes = sounding(shape)
    if notes != sorted(notes):
        return False
    if {n % 12 for n in notes} != chord_pitches(chord):
        return False
    bass = parse(chord)[2]
    return bass is None or min(notes) % 12 == bass


def assign_fingers(values):
    """Independent fingers, optionally a small contiguous lowest-fret barre."""
    pressed = [(fret, string) for string, fret in enumerate(values) if fret > 0]
    if not pressed:
        return '000000'
    possibilities = [None]
    lowest = min(f for f, _ in pressed)
    at_lowest = [s for f, s in pressed if f == lowest]
    # At most a four-string barre. No open or muted strings may lie underneath.
    if len(at_lowest) > 1 and max(at_lowest) - min(at_lowest) < 4:
        lo, hi = min(at_lowest), max(at_lowest)
        if all(values[s] >= lowest for s in range(lo, hi + 1)):
            possibilities.append((lo, hi))
    for barre in possibilities:
        groups = []
        if barre:
            groups.append([(lowest, s) for s in at_lowest])
        groups.extend([[(f, s)] for f, s in sorted(pressed)
                       if not barre or f != lowest])
        if len(groups) > 4:
            continue
        fingers = [0] * 6
        for finger, group in enumerate(groups, 1):
            for _, string in group:
                fingers[string] = finger
        return ''.join(map(str, fingers))
    return None


def shape_cost(chord, shape, fingers, known=False):
    notes = sounding(shape)
    fretted = [int(f) for f in shape if f not in 'x0'] or [0]
    used = len(set(fingers) - {'0'})
    span = max(fretted) - min(fretted)
    barre = len([n for n in fingers if n != '0']) - used
    inversion = min(notes) % 12 != parse(chord)[0] and parse(chord)[2] is None
    return (used * 1.1 + span * .65 + max(fretted) * .3 + barre * .45
            + max(0, 5 - len(notes)) * .6 + inversion * 1.2 - known * 4)


@lru_cache(maxsize=None)
def candidates(chord, max_fret):
    found = {}
    if chord in KNOWN:
        shape, fingers = KNOWN[chord]
        if validate_shape(chord, shape, fingers, max_fret):
            found[shape] = (shape_cost(chord, shape, fingers, True), fingers, True)
    expected = chord_pitches(chord)
    for size in range(max(3, len(expected)), 7):
        for first in range(7 - size):
            options = [[f for f in range(max_fret + 1) if (TUNING[s] + f) % 12 in expected]
                       for s in range(first, first + size)]
            for frets in product(*options):
                positive = [f for f in frets if f]
                if positive and max(positive) - min(positive) > 3:
                    continue
                values = [-1] * first + list(frets) + [-1] * (6 - first - size)
                shape = ''.join('x' if f < 0 else str(f) for f in values)
                if shape in found:
                    continue
                fingers = assign_fingers(values)
                if fingers and validate_shape(chord, shape, fingers, max_fret):
                    found[shape] = (shape_cost(chord, shape, fingers), fingers, False)
    return sorted((cost, shape, fingers, known) for shape, (cost, fingers, known) in found.items())


def arrange(raw, forced_capo=None):
    counts = Counter(point[2] for point in raw['points'] if point[2] not in ('N.C.', 'N.C', 'NC'))
    trials = []
    errors = []
    for capo in range(7) if forced_capo is None else [forced_capo]:
        if not 0 <= capo <= 8:
            raise ValueError('Capo outside the fretboard photograph: ' + str(capo))
        forms, voicings, audit, costs = {}, {}, [], []
        for harmony, count in counts.items():
            form = transpose(harmony, -capo)
            options = candidates(form, min(7, 9 - capo))
            if not options:
                errors.append(f'capo {capo}: no pitch-exact compact shape for {harmony} ({form})')
                break
            # Reviewed familiar shapes win over a lower heuristic cost.
            cost, shape, fingers, known = next((o for o in options if o[3]), options[0])
            forms[harmony] = form
            voicings[form] = [shape, fingers]
            audit.append({'harmony': harmony, 'form': form, 'shape': shape,
                          'fingers': fingers, 'knownShape': known, 'cost': round(cost, 3)})
            costs.extend([cost] * count)
        else:
            # Penalize a hard outlier as well as the frequency-weighted average.
            # A small high-capo penalty preserves more of the neck's bass range.
            total = sum(costs) / len(costs) + .35 * max(costs) + .08 * capo
            trials.append((total, capo, forms, voicings, audit))
    if not trials:
        raise ValueError('No supported arrangement:\n' + '\n'.join(errors))
    total, capo, forms, voicings, audit = min(trials, key=lambda t: t[:2])
    song = {key: raw[key] for key in ('id', 'title', 'artist', 'video')}
    song.update(capo=capo, shapes=voicings)
    score = {key: raw[key] for key in ('video', 'points', 'end', 'source')}
    score['points'] = [[b, t, 'N.C.' if c in ('N.C', 'NC') else c] for b, t, c in score['points']]
    score.update(forms=forms, sections=[[0, '演奏']], cues={})
    return {'song': song, 'score': score, 'audit': {
        'method': 'pitch-exact constrained voicing search; not performance-reviewed',
        'cost': round(total, 3), 'shapes': audit,
        'capoCandidates': [{'capo': t[1], 'cost': round(t[0], 3)} for t in sorted(trials)],
    }}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('score', type=Path)
    parser.add_argument('--capo', type=int, help='Use a reviewed fixed capo instead of choosing one')
    args = parser.parse_args()
    print(json.dumps(arrange(json.loads(args.score.read_text()), args.capo), ensure_ascii=False, indent=2))
