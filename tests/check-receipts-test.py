"""Run the offline checker against synthetic CSVs in isolated temporary directories."""
import csv
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check-receipts.py"
GROUPS = ("counter_attitudinal", "objective_description_control", "irrelevant_control")
PHASES = ["pre_sd"] * 20 + ["pre_matching"] * 20 + ["writing"] + ["post_matching"] * 20 + ["post_sd"] * 10
SIGNATURE = '架空署名, "ダミー"'
ESSAY = '架空記述, "空"\r\n海\n山'


def write(path, rows, bom=False):
    with path.open("w", encoding="utf-8-sig" if bom else "utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0], lineterminator="\r\n" if bom else "\n")
        writer.writeheader()
        writer.writerows(rows)


def person(n, test=False, status="active", group=None):
    index = n % 3 if group is None else group
    return dict(participant_id=("test_" if test else "bm_") + f"{n:024x}", status=status,
                condition_id=GROUPS[index], condition_index=index, notes="非公開メモ")


def pair(folder, entry, serial=0, code=None, bom=False):
    pid = entry["participant_id"]
    attempt = f"22222222-3333-4444-8888-{serial:012x}"
    base = dict(participant_id=pid, attempt_id=attempt, trial_type="html-keyboard-response")
    consent = [dict(base, consent_date="2026-12-24", consent_complete="true",
                    consent_agreed_count=6, consent_signature=SIGNATURE)]
    answers = [dict(base, phase=phase, condition_index=entry["condition_index"],
                    condition_id=entry["condition_id"], completion_code=code or chr(65 + serial) * 10,
                    essay=ESSAY if phase == "writing" else "") for phase in PHASES]
    cpath = folder / f"consent_{pid}_{attempt}.csv"
    rpath = folder / f"responses_{pid}_{attempt}.csv"
    write(cpath, consent, bom)
    write(rpath, answers, bom)
    return cpath, consent, rpath, answers


class Receipts(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / "received"
        self.folder.mkdir()
        self.registry = Path(tmp.name) / "invitations.csv"
        self.reference = Path(tmp.name) / "reference"
        self.reference.mkdir()

    def check(self, expected, *args):
        result = subprocess.run([sys.executable, "-X", "utf8", SCRIPT, self.folder, *args],
                                capture_output=True, encoding="utf-8")
        self.assertEqual(result.stderr, "")
        for secret in ("架空署名", "架空記述", "非公開メモ"):
            self.assertNotIn(secret, result.stdout)
        self.assertEqual(result.returncode, expected, result.stdout)
        return result.stdout

    def test_live_and_test_are_separate(self):
        for n in range(3):
            pair(self.folder, person(n, test=n == 2), n)
        report = self.check(0)
        self.assertIn("本番 照合済 2 人", report)
        self.assertIn("テスト 照合済 1 人", report)
        self.assertIn("台帳未指定", report)
        self.assertIn("AAAAAAAAAA", report)

    def test_registry_and_missing_files(self):
        entries = [person(0, status="withdrawn")] + [person(n) for n in range(1, 6)]
        write(self.registry, entries, bom=True)
        pair(self.folder, entries[0])
        pair(self.folder, entries[1], 1)[0].unlink()
        pair(self.folder, entries[2], 2)[2].unlink()
        pair(self.folder, person(3, group=1), 3)
        pair(self.folder, entries[4], 4)
        pair(self.folder, person(6), 6)
        report = self.check(1, "--registry", self.registry)
        for warning in ("補充前の無効ID", "同意未着", "回答未着", "台帳と群が不一致",
                        "台帳未登録", "同意・回答とも未着", "本番 照合済 1 人"):
            self.assertIn(warning, report)

    def test_duplicates_are_held(self):
        pair(self.folder, person(0))
        pair(self.folder, person(0), 1)
        pair(self.folder, person(1), 2)
        pair(self.folder, person(2), 3, code="CCCCCCCCCC")
        cpath = pair(self.folder, person(3), 4)[0]
        cpath.with_name(cpath.stem + " (1).csv").write_bytes(cpath.read_bytes())
        report = self.check(1)
        for warning in ("複数試行", "完了コード重複", "ファイル重複", "本番 照合済 0 人"):
            self.assertIn(warning, report)

    def test_invalid_csv_contents(self):
        for field, value, warning in [
            ("participant_id", "wrong", "参加者ID"),
            ("attempt_id", "wrong", "実施ID"),
            ("completion_code", "AAAAAAAAAB", "完了コード"),
            ("condition_index", 1, "群番号"),
            ("phase", "writing", "回答件数"),
            ("consent_signature", "  ", "同意未成立"),
            ("consent_complete", "false", "同意未成立"),
            ("consent_agreed_count", 5, "同意未成立"),
            ("consent_date", "架空署名", "同意日"),
        ]:
            with self.subTest(field=field):
                cpath, consent, rpath, answers = pair(self.folder, person(0))
                path, rows = (cpath, consent) if field.startswith("consent_") else (rpath, answers)
                rows[-1][field] = value
                write(path, rows)
                self.assertIn(warning, self.check(1))
        _, _, path, rows = pair(self.folder, person(0))
        rows[0]["consent_signature"] = SIGNATURE
        write(path, rows)
        self.assertIn("署名・同意列が混入", self.check(1))
        path.write_bytes(b"\xff")
        self.assertIn("CSV読込失敗", self.check(1))

    def test_fixtures_compare_every_cell(self):
        entries = [person(n, test=True) for n in range(3)]
        write(self.registry, entries, bom=True)
        for n, entry in enumerate(entries):
            pair(self.reference, entry, n)
            _, _, path, rows = pair(self.folder, entry, n, bom=True)
        args = ("--registry", self.registry, "--fixtures", self.reference)
        self.assertIn("参考CSV一致", self.check(0, *args))
        rows[40]["essay"] += "差異"
        write(path, rows)
        self.assertIn("参考CSVと内容が不一致", self.check(1, *args))
        path.unlink()
        self.assertIn("各6件必要", self.check(1, *args))

    def test_fixtures_require_three_groups(self):
        for n in range(3):
            for directory in (self.folder, self.reference):
                pair(directory, person(n, test=True, group=1), n)
        self.assertIn("参考照合失敗", self.check(1, "--fixtures", self.reference))
        self.assertIn("別フォルダ", self.check(2, "--fixtures", self.folder))


if __name__ == "__main__":
    unittest.main()
