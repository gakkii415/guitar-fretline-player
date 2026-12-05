import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / '.github/mandatory.py'
spec = importlib.util.spec_from_file_location('mandatory', SCRIPT)
mandatory = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mandatory)


class VersionPolicyTest(unittest.TestCase):
    def git(self, *args):
        return subprocess.check_output(['git', *args], stderr=subprocess.PIPE).decode().strip()

    def version(self, number):
        Path('index.html').write_text(mandatory.region(number))

    def commit(self):
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')
        return self.git('rev-parse', 'HEAD')

    def setUp(self):
        self.cwd = os.getcwd()
        self.directory = tempfile.TemporaryDirectory()
        os.chdir(self.directory.name)
        self.git('init', '-q', '-b', 'main')
        self.git('config', 'user.name', 'Test')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('remote', 'add', 'origin', 'https://example.invalid/repo.git')
        self.git('config', 'branch.main.remote', 'origin')
        self.git('config', 'branch.main.merge', 'refs/heads/main')
        self.version(13)
        self.base = self.commit()
        self.git('update-ref', 'refs/remotes/origin/main', self.base)

    def tearDown(self):
        os.chdir(self.cwd)
        self.directory.cleanup()

    def publish_concurrent(self):
        for number in [14, 15, 16]:
            self.version(number)
            Path('charts.js').write_text(str(number))
            published = self.commit()
        self.git('update-ref', 'refs/remotes/origin/main', published)
        return published

    def test_ordinary_change_requires_exactly_one_increment(self):
        Path('app.js').write_text('feature')
        self.version(14)
        mandatory.version_task(self.base, False)
        self.version(15)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, False)

    def test_no_change_and_version_only_bump(self):
        mandatory.version_task(self.base, False)
        self.version(14)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, False)

    def test_concurrent_releases_require_17_not_14_or_18(self):
        self.publish_concurrent()
        Path('audio.js').write_text('feature')
        for invalid in [14, 16, 18]:
            self.version(invalid)
            with self.assertRaises(ValueError):
                mandatory.version_task(self.base, False)
        self.version(17)
        mandatory.version_task(self.base, False)

    def test_retries_and_post_push_readback_keep_same_version(self):
        self.publish_concurrent()
        Path('audio.js').write_text('feature')
        for _ in range(3):
            mandatory.version_task(self.base, True)
            self.assertEqual(mandatory.read_version(Path('index.html').read_text()), 17)
        published = self.commit()
        self.git('update-ref', 'refs/remotes/origin/main', published)
        mandatory.version_task(self.base, False)

    def test_no_extra_version_after_only_integrating_published_work(self):
        self.publish_concurrent()
        mandatory.version_task(self.base, False)
        self.version(17)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, False)

    def test_unintegrated_remote_work_is_rejected_even_with_fix(self):
        self.publish_concurrent()
        self.git('reset', '--hard', self.base)
        Path('audio.js').write_text('feature')
        self.version(14)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, True)
        self.assertEqual(mandatory.read_version(Path('index.html').read_text()), 14)

    def test_published_version_cannot_regress_below_original_base(self):
        self.version(12)
        Path('charts.js').write_text('feature')
        published = self.commit()
        self.git('update-ref', 'refs/remotes/origin/main', published)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, True)

    def test_unrelated_upstream_is_rejected(self):
        self.git('checkout', '--orphan', 'other')
        self.version(20)
        unrelated = self.commit()
        self.git('update-ref', 'refs/remotes/origin/main', unrelated)
        self.git('checkout', 'main')
        Path('audio.js').write_text('feature')
        self.version(14)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, False)

    def test_without_upstream_original_rule_is_unchanged(self):
        self.git('config', '--unset', 'branch.main.remote')
        self.git('config', '--unset', 'branch.main.merge')
        Path('audio.js').write_text('feature')
        self.version(14)
        mandatory.version_task(self.base, False)

    def test_local_upstream_cannot_count_as_published_work(self):
        self.version(99)
        self.commit()
        self.git('branch', 'local-release')
        self.git('config', 'branch.main.remote', '.')
        self.git('config', 'branch.main.merge', 'refs/heads/local-release')
        Path('audio.js').write_text('feature')
        self.version(100)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, True)
        self.assertEqual(mandatory.read_version(Path('index.html').read_text()), 100)

    def test_missing_configured_upstream_is_rejected(self):
        self.git('update-ref', '-d', 'refs/remotes/origin/main')
        Path('audio.js').write_text('feature')
        self.version(14)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, True)

    def test_incomplete_upstream_configuration_is_rejected(self):
        self.git('config', '--unset', 'branch.main.remote')
        Path('audio.js').write_text('feature')
        self.version(14)
        with self.assertRaises(ValueError):
            mandatory.version_task(self.base, True)


if __name__ == '__main__':
    unittest.main()
