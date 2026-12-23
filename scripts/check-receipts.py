"""Driveから取得した同意・回答CSVを読み取り専用で照合する。"""
import argparse
import csv
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path


GROUPS = ("counter_attitudinal", "objective_description_control", "irrelevant_control")
PHASES = {"pre_sd": 20, "pre_matching": 20, "writing": 1, "post_matching": 20, "post_sd": 10}
PID = r"(?:bm|test)_[a-f0-9]{24}"
ATTEMPT = r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}"
FILENAME = re.compile(rf"(consent|responses)_({PID})_({ATTEMPT})( ?\(\d+\))?\.csv")
COMMON = {"participant_id", "attempt_id", "trial_type"}
CONSENT = {"consent_date", "consent_signature", "consent_agreed_count", "consent_complete"}


class Invalid(Exception):
    """この例外にはCSVの生値・ファイル名を含めない。"""


def require(valid, message):
    if not valid:
        raise Invalid(message)


def read_csv(path):
    try:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            header, *data = csv.reader(stream, strict=True)
    except (OSError, ValueError, csv.Error):
        raise Invalid("CSV読込失敗（空・文字コード・形式を確認）") from None
    require(header and data and len(set(header)) == len(header) and
            all(len(row) == len(header) for row in data), "CSVの列数・ヘッダー・行数が不正")
    return header, [dict(zip(header, row)) for row in data]


def group_of(row):
    group = row.get("condition_id")
    require(group in GROUPS and row.get("condition_index") == str(GROUPS.index(group)),
            "群IDと群番号が不一致")
    return group


def load_registry(path):
    registry = {}
    for row in read_csv(path)[1]:
        pid = row.get("participant_id", "")
        status = row.get("status")
        require(re.fullmatch(PID, pid) and pid not in registry and status in ("active", "withdrawn"),
                "台帳のID・重複・状態を確認")
        registry[pid] = (status, group_of(row))
    return registry


def validate(table, kind, pid, attempt):
    header, rows = table
    columns = set(header)
    require(COMMON <= columns and all(
        row["participant_id"] == pid and row["attempt_id"] == attempt and row["trial_type"].strip()
        for row in rows
    ), "ファイル名・参加者ID・実施ID・trial_typeを確認")
    first = rows[0]
    if kind == "consent":
        require(columns == COMMON | CONSENT and len(rows) == 1, "同意の列または件数が不正")
        try:
            date.fromisoformat(first["consent_date"])
        except ValueError:
            raise Invalid("同意日が不正") from None
        require(first["consent_complete"] == "true" and first["consent_agreed_count"] == "6"
                and first["consent_signature"].strip(), "同意未成立（署名・6項目を確認）")
        return
    require(not {key.strip().lower() for key in columns} & CONSENT, "回答に署名・同意列が混入")
    require(Counter(row.get("phase") for row in rows) == PHASES, "回答件数が不正（5課題計71行）")
    group = group_of(first)
    code = first.get("completion_code", "")
    require(re.fullmatch("[A-HJ-NP-Z2-9]{10}", code) and all(
        group_of(row) == group and row.get("completion_code") == code for row in rows
    ), "群・完了コードが不正または行間で不一致")
    return group, code


def csv_files(directory):
    return sorted(path for path in directory.iterdir() if path.is_file() and path.suffix.lower() == ".csv")


def audit(directory, registry_path, fixtures):
    registry = load_registry(registry_path) if registry_path else {}
    paths = [p for p in csv_files(directory) if not registry_path or p.resolve() != registry_path.resolve()]
    require(paths or registry, "対象のCSVがありません")
    pairs = defaultdict(set)
    attempts = defaultdict(set)
    codes = defaultdict(set)
    responses = {}
    errors = []
    rejected = set()
    if fixtures:
        require(directory.resolve() != fixtures.resolve(), "受信先と参考CSVは別フォルダを指定")
        if len(paths) != 6 or [p.name for p in paths] != [p.name for p in csv_files(fixtures)]:
            errors.append("受信先と参考CSVのファイル名・件数が不一致（各6件必要）")

    def reject(key, message):
        rejected.add(key)
        errors.append(f"{key[0]} {key[1]} {message}")

    for number, path in enumerate(paths, 1):
        match = FILENAME.fullmatch(path.name)
        if not match:
            errors.append(f"CSV {number}件目 ファイル名が規定外")
            continue
        kind, pid, attempt, copy_suffix = match.groups()
        key = (pid, attempt)
        attempts[pid].add(attempt)
        if kind in pairs[key] or copy_suffix:
            reject(key, f"{kind} ファイル重複または連番あり")
        pairs[key].add(kind)
        try:
            table = read_csv(path)
            result = validate(table, kind, pid, attempt)
            if result:
                responses[key] = result
                group, code = result
                codes[code].add(key)
                if pid in registry:
                    require(group == registry[pid][1], "台帳と群が不一致")
            if fixtures:
                require(table == read_csv(fixtures / path.name), "参考CSVと内容が不一致")
        except Invalid as exc:
            reject(key, f"{kind} {exc}")

    for pid, (status, group) in registry.items():
        if status == "active" and pid not in attempts:
            errors.append(f"{pid} {group} 同意・回答とも未着")

    totals = {"本番": Counter(), "テスト": Counter()}
    for key, kinds in sorted(pairs.items()):
        pid, attempt = key
        if registry and pid not in registry:
            reject(key, "台帳未登録")
        elif registry and registry[pid][0] == "withdrawn":
            reject(key, "補充前の無効ID")
        if len(attempts[pid]) > 1:
            reject(key, "同一参加者の複数試行")
        if "responses" not in kinds:
            reject(key, "回答未着")
        if "consent" not in kinds:
            reject(key, "同意未着")
        if key not in responses:
            continue
        group, code = responses[key]
        if len(codes[code]) > 1:
            reject(key, "完了コード重複")
        label = "テスト" if pid.startswith("test_") else "本番"
        if key not in rejected:
            totals[label][group] += 1
        print(label, "保留" if key in rejected else "照合済", pid, attempt, group, code)

    for label, counts in totals.items():
        print(label, "照合済", sum(counts.values()), "人", *(f"{g}={counts[g]}" for g in GROUPS))
    if not registry:
        print("台帳未指定のため、無効ID・未登録・両方未着・割付との一致は未確認です。")
    if fixtures:
        if errors or totals["テスト"] != Counter(GROUPS):
            errors.append("参考照合失敗（テスト3人・各群1人・6ファイルが必要）")
        else:
            print("参考CSV一致（テスト3人・各群1人・6ファイル）")
    for message in errors:
        print("要確認", message)
    return int(bool(errors))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="同意・回答CSVを置いたフォルダ（直下のみ）")
    parser.add_argument("--registry", type=Path, help="最新の非公開台帳 invitations.csv")
    parser.add_argument("--fixtures", type=Path, help="同名のテスト用参考CSV 6件がある別フォルダ")
    args = parser.parse_args()
    try:
        return audit(args.directory, args.registry, args.fixtures)
    except Invalid as exc:
        print("要確認", exc)
    except OSError:
        print("要確認 フォルダ・ファイルにアクセスできません")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
