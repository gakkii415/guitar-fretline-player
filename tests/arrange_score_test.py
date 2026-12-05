import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('arrange_score', Path(__file__).resolve().parents[1] / 'tools/arrange-score.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ArrangeScoreTest(unittest.TestCase):
    def test_transposition_retains_quality_and_bass(self):
        self.assertEqual(module.transpose('D♭/F', -1), 'C/E')
        self.assertEqual(module.transpose('Fm7-5', -3), 'Dm7b5')
        self.assertEqual(module.chord_pitches('Cmaj7'), {0, 4, 7, 11})
        self.assertEqual(module.chord_pitches('C/D'), {0, 2, 4, 7})
        with self.assertRaisesRegex(ValueError, 'Unsupported'):
            module.transpose('Cunknown', 2)

    def test_wrong_quality_or_bass_is_rejected(self):
        self.assertTrue(module.validate_shape('C', 'x32010', '032010'))
        self.assertFalse(module.validate_shape('Cm', 'x32010', '032010'))
        self.assertFalse(module.validate_shape('C/E', 'x32010', '032010'))
        self.assertFalse(module.validate_shape('C', 'x32010', '011010'))
        self.assertFalse(module.validate_shape('Bm7', 'x20202', '010101'))
        self.assertTrue(module.validate_shape('F', 'xxx211', '000211'))

    def test_known_shapes_match_all_chord_tones_and_barres(self):
        for chord, (shape, fingers) in module.KNOWN.items():
            self.assertTrue(module.validate_shape(chord, shape, fingers), (chord, shape, fingers))

    def test_every_generated_option_is_pitch_exact_and_physically_bounded(self):
        for chord in ('C', 'Abm', 'F#m7b5', 'Ebmaj7', 'Cadd9', 'D7sus4', 'C/E'):
            options = module.candidates(chord, 5)
            self.assertTrue(options, chord)
            for _, shape, fingers, _ in options:
                self.assertTrue(module.validate_shape(chord, shape, fingers, 5))
                sounded = module.sounding(shape)
                self.assertEqual({n % 12 for n in sounded}, module.chord_pitches(chord))

    def test_arrangement_keeps_times_modulation_rests_and_source(self):
        raw = {'id': 'sample', 'title': 'Sample', 'artist': 'Example', 'video': 'video-id',
               'source': 'https://example.org/score',
               'points': [[0, 1.2, 'C'], [4, 3.5, 'D♭'], [8, 5.1, 'N.C']], 'end': [12, 7.5]}
        out = module.arrange(raw)
        self.assertEqual(out['score']['points'], [[0, 1.2, 'C'], [4, 3.5, 'D♭'], [8, 5.1, 'N.C.']])
        self.assertEqual(out['score']['end'], raw['end'])
        self.assertEqual(out['score']['source'], raw['source'])
        self.assertEqual(raw['points'][-1][2], 'N.C')
        for harmony, form in out['score']['forms'].items():
            shape = out['song']['shapes'][form][0]
            self.assertEqual({(n + out['song']['capo']) % 12 for n in module.sounding(shape)},
                             module.chord_pitches(harmony))


if __name__ == '__main__':
    unittest.main()
