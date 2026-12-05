"""Reconcile longitudinal questionnaires, allocation and dated usage records."""

import argparse
import collections
import csv
import datetime
import hashlib
import json
import statistics
from pathlib import Path

import openpyxl


GROUPS = ("Ambas", "Tracker", "Challenge", "Controlo")
GROUP_NAMES = {name.casefold(): name for name in GROUPS}
ALIAS_DOMAINS = {
    "alunos.ciencias.ulisboa.pt",
    "ciencias.ulisboa.pt",
    "alunos.fc.ul.pt",
}
CANONICAL_DOMAIN = "alunos.ciencias.ulisboa.pt"
PRE_APPROVED_TYPO = {44: "alunos.ciencia.ulisboa.pt"}
POST_APPROVED_TYPO = {20: "ciencias.alunos.ulisboa.pt"}
PRE_APPROVED_DUPLICATE = {22, 47}
POST_APPROVED_DUPLICATE = {40, 42}
CUTOFF = datetime.date(2026, 6, 5)
ENDPOINTS = {
    "1 -> De modo nenhum \u00e9 verdade": 1,
    "4 -> Exactamente verdade": 4,
    "1 - Nunca": 1,
    "7 - Sempre": 7,
}


def clean(value):
    return str(value or "").strip().casefold()


def identity(value, row_number=None, approved_typos=None):
    address = clean(value)
    if "@" not in address:
        raise ValueError(f"Missing email address at row {row_number}")
    local, domain = address.rsplit("@", 1)
    if not local or not domain:
        raise ValueError(f"Invalid email address at row {row_number}")
    typo = (approved_typos or {}).get(row_number)
    if typo and domain != typo:
        raise ValueError(f"Approved typo changed at row {row_number}; review required")
    if domain in ALIAS_DOMAINS or domain == typo:
        return f"{local}@{CANONICAL_DOMAIN}"
    return address


def localpart(address):
    return address.rsplit("@", 1)[0]


def scores(values, location):
    if len(values) != 46:
        raise ValueError(f"{location}: expected 46 scale items")
    result = []
    for index, value in enumerate(values):
        text = str(value).strip()
        try:
            number = float(ENDPOINTS[text]) if text in ENDPOINTS else float(text)
        except ValueError:
            raise ValueError(f"{location}: non-numeric item {index + 1}") from None
        upper = 4 if index < 10 else 7
        if not number.is_integer() or not 1 <= number <= upper:
            raise ValueError(f"{location}: invalid score at item {index + 1}")
        result.append(int(number))
    return tuple(result)


def timestamp(value, epoch, location):
    if isinstance(value, datetime.datetime):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        value = openpyxl.utils.datetime.from_excel(value, epoch)
        if isinstance(value, datetime.datetime):
            return value
    if isinstance(value, str):
        try:
            return datetime.datetime.fromisoformat(value)
        except ValueError:
            for pattern in ("%d/%m/%Y %H:%M:%S", "%d-%m-%Y %H:%M:%S"):
                try:
                    return datetime.datetime.strptime(value, pattern)
                except ValueError:
                    continue
    raise ValueError(f"{location}: unrecognised submission time")


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.reader(stream))


def write_rows(path, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        csv.writer(stream).writerows(rows)


def write_dicts(path, rows):
    if not rows:
        raise ValueError(f"{path.name}: refusing to write an empty report")
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def join(values):
    return ";".join(str(value) for value in values)


def source_addresses(sheet, column):
    result = collections.defaultdict(list)
    for row_number, row in enumerate(sheet.iter_rows(min_row=2, values_only=True), 2):
        if len(row) <= column or not isinstance(row[column], str) or "@" not in row[column]:
            continue
        result[identity(row[column], row_number)].append(row_number)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--allocation", type=Path, required=True)
    parser.add_argument("--recruitment", type=Path, required=True)
    parser.add_argument("--pre-source", type=Path, required=True)
    parser.add_argument("--post-source", type=Path, required=True)
    args = parser.parse_args()

    raw_pre = read_csv(args.data_dir / "pre_teste_limpo.csv")
    raw_post = read_csv(args.data_dir / "pos_teste_limpo.csv")
    raw_groups = read_csv(args.data_dir / "grupos_alunos.csv")
    if len(raw_pre[0]) != 47 or len(raw_post[0]) < 47:
        raise ValueError("Unexpected questionnaire CSV headers")

    groups = collections.defaultdict(set)
    group_rows = collections.defaultdict(list)
    for number, row in enumerate(raw_groups, 1):
        if len(row) != 2 or clean(row[0]) not in GROUP_NAMES:
            raise ValueError(f"Invalid group CSV row {number}")
        address = identity(row[1], number)
        groups[address].add(GROUP_NAMES[clean(row[0])])
        group_rows[address].append(number)
    if any(len(assigned) != 1 for assigned in groups.values()):
        raise ValueError("Conflicting group assignments after normalisation")

    with args.allocation.open("rb") as stream:
        workbook = openpyxl.load_workbook(stream, read_only=True, data_only=True)
        allocation = set()
        for number, row in enumerate(workbook.worksheets[1].iter_rows(values_only=True), 1):
            if not row[0] and not row[1]:
                continue
            if clean(row[0]) not in GROUP_NAMES:
                raise ValueError(f"Invalid allocation source row {number}")
            allocation.add((identity(row[1], number), GROUP_NAMES[clean(row[0])]))
        workbook.close()
    group_pairs = {(address, next(iter(assigned))) for address, assigned in groups.items()}
    if allocation != group_pairs:
        raise ValueError("Group CSV does not match the allocation spreadsheet")

    with args.recruitment.open("rb") as stream:
        workbook = openpyxl.load_workbook(stream, read_only=True, data_only=True)
        applicants = source_addresses(workbook.worksheets[0], 7)
        class_list = source_addresses(workbook.worksheets[1], 0)
        workbook.close()

    with args.pre_source.open("rb") as stream:
        workbook = openpyxl.load_workbook(stream, read_only=True, data_only=True)
        source_pre_all = list(workbook.worksheets[0].iter_rows(min_row=2, values_only=True))
        clean_pre_all = list(workbook.worksheets[1].iter_rows(min_row=2, values_only=True))
        count = len(raw_pre) - 1
        source_pre = source_pre_all[:count]
        clean_pre = clean_pre_all[:count]
        if (
            len(source_pre) != count
            or len(clean_pre) != count
            or any(
                (row[0] is not None and not isinstance(row[0], bool))
                or any(value is not None for value in row[1:])
                for row in source_pre_all[count:]
            )
            or any(any(value is not None for value in row) for row in clean_pre_all[count:])
        ):
            raise ValueError("Pre-test source row count does not match the CSV")
        pre = collections.defaultdict(list)
        for number, row in enumerate(raw_pre[1:], 2):
            source_row = source_pre[number - 2]
            clean_row = clean_pre[number - 2]
            points = scores(row[1:47], f"Pre CSV row {number}")
            address = identity(row[0], number, PRE_APPROVED_TYPO)
            if (
                address != identity(source_row[8], number, PRE_APPROVED_TYPO)
                or clean(row[0]) != clean(clean_row[0])
                or points != scores(source_row[21:67], f"Pre source row {number}")
                or points != scores(clean_row[1:47], f"Pre clean source row {number}")
            ):
                raise ValueError(f"Pre-test CSV does not match source row {number}")
            pre[address].append(
                {
                    "row": number,
                    "scores": points,
                    "submitted": timestamp(source_row[2], workbook.epoch, f"Pre row {number}"),
                    "demographics": source_row,
                }
            )
        workbook.close()
    pre_dupes = [rows for rows in pre.values() if len(rows) > 1]
    if len(pre_dupes) != 1 or {row["row"] for row in pre_dupes[0]} != PRE_APPROVED_DUPLICATE:
        raise ValueError("Pre-test duplicates differ from the approved case")
    latest_pre = max(pre_dupes[0], key=lambda row: row["submitted"])
    if latest_pre["row"] != 47 or pre_dupes[0][0]["submitted"] == pre_dupes[0][1]["submitted"]:
        raise ValueError("The approved latest pre-test submission changed")
    selected_pre = {
        address: latest_pre if len(rows) > 1 else rows[0] for address, rows in pre.items()
    }

    post_source = collections.defaultdict(list)
    with args.post_source.open("rb") as stream:
        workbook = openpyxl.load_workbook(stream, read_only=True, data_only=True)
        for group in GROUPS:
            sheet = workbook[group]
            for number, row in enumerate(
                sheet.iter_rows(min_row=2, min_col=2, max_col=54, values_only=True), 2
            ):
                if all(value is None for value in row):
                    continue
                key = (clean(row[6]), scores(row[7:], f"Post source {group} row {number}"))
                post_source[key].append(
                    (group, number, timestamp(row[0], workbook.epoch, f"Post {group} row {number}"))
                )
        workbook.close()
    post = collections.defaultdict(list)
    for number, row in enumerate(raw_post[1:], 2):
        points = scores(row[1:47], f"Post CSV row {number}")
        source = post_source.pop((clean(row[0]), points), [])
        if len(source) != 1:
            raise ValueError(f"Post CSV row {number}: non-unique source correspondence")
        form_group, form_row, submitted = source[0]
        address = identity(row[0], number, POST_APPROVED_TYPO)
        post[address].append(
            {
                "row": number,
                "scores": points,
                "form_group": form_group,
                "form_row": form_row,
                "submitted": submitted,
            }
        )
    if post_source:
        raise ValueError("Some post-test source responses are missing from the CSV")
    post_dupes = [rows for rows in post.values() if len(rows) > 1]
    if len(post_dupes) != 1 or {row["row"] for row in post_dupes[0]} != POST_APPROVED_DUPLICATE:
        raise ValueError("Post-test duplicates differ from the approved case")
    latest_post = max(post_dupes[0], key=lambda row: row["submitted"])
    if latest_post["row"] != 42 or post_dupes[0][0]["submitted"] == post_dupes[0][1]["submitted"]:
        raise ValueError("The approved latest post-test submission changed")
    selected_post = {
        address: latest_post if len(rows) > 1 else rows[0] for address, rows in post.items()
    }

    accounts = collections.defaultdict(list)
    with (args.data_dir / "user.csv").open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if clean(row.get("institutional_email")):
                accounts[identity(row["institutional_email"])].append(row)
    all_logs = []
    logs = collections.defaultdict(list)
    with (args.data_dir / "access_log.csv").open(encoding="utf-8-sig", newline="") as stream:
        for number, row in enumerate(csv.DictReader(stream), 2):
            try:
                when = datetime.datetime.fromisoformat(row["timestamp"].replace("Z", "+00:00"))
            except ValueError:
                raise ValueError(f"Invalid access log time at row {number}") from None
            event = (when.date(), clean(row["app_targeted"]), clean(row["action_type"]))
            all_logs.append(event)
            if when.date() <= CUTOFF:
                logs[row["user_id"]].append(event)

    functional = {
        "mood": collections.defaultdict(list),
        "completed_task": collections.defaultdict(list),
    }
    for filename, field, kind in (
        ("st_mood_log.csv", "date_log", "mood"),
        ("st_task.csv", "completed_at", "completed_task"),
    ):
        with (args.data_dir / filename).open(encoding="utf-8-sig", newline="") as stream:
            for number, row in enumerate(csv.DictReader(stream), 2):
                if not row[field]:
                    continue
                try:
                    date = datetime.datetime.fromisoformat(
                        row[field].replace("Z", "+00:00")
                    ).date()
                except ValueError:
                    raise ValueError(f"{filename}: invalid date at row {number}") from None
                if date <= CUTOFF:
                    functional[kind][row["user_id"]].append(date)

    def usage(address, since=None):
        account_rows = accounts.get(address, [])
        events = [
            event
            for account in account_rows
            for event in logs.get(account["id"], [])
            if since is None or event[0] >= since
        ]
        fenix_ids = {clean(account.get("fenix_id")) for account in account_rows}
        fenix_ids.discard("")
        functional_dates = {
            kind: [
                date
                for account in account_rows
                for date in by_account.get(account["id"], [])
                if since is None or date >= since
            ]
            for kind, by_account in functional.items()
        }
        tracker = any(event[1] == "tracker" for event in events)
        tracker_evidence = tracker or any(functional_dates.values())
        tracker_events = [event for event in events if event[1] == "tracker"]
        challenge_events = [event for event in events if event[1] == "challenge"]
        return {
            "accounts": len(account_rows),
            "distinct_fenix": len(fenix_ids),
            "accounts_with_events": sum(
                any(since is None or event[0] >= since for event in logs.get(account["id"], []))
                for account in account_rows
            ),
            "events": len(events),
            "days": len({event[0] for event in events}),
            "tracker": tracker,
            "challenge": any(event[1] == "challenge" for event in events),
            "tracker_action": any(event[1:] == ("tracker", "action") for event in events),
            "challenge_action": any(event[1:] == ("challenge", "action") for event in events),
            "tracker_page_views": sum(event[2] == "page_view" for event in tracker_events),
            "tracker_intents": sum(event[2] == "intent" for event in tracker_events),
            "tracker_actions": sum(event[2] == "action" for event in tracker_events),
            "challenge_page_views": sum(event[2] == "page_view" for event in challenge_events),
            "challenge_intents": sum(event[2] == "intent" for event in challenge_events),
            "challenge_actions": sum(event[2] == "action" for event in challenge_events),
            "mood_records": len(functional_dates["mood"]),
            "completed_task_records": len(functional_dates["completed_task"]),
            "tracker_evidence": tracker_evidence,
            "any_evidence": bool(events) or tracker_evidence,
        }

    pre_locals = collections.defaultdict(list)
    group_locals = collections.defaultdict(list)
    for address, row in selected_pre.items():
        pre_locals[localpart(address)].append(row["row"])
    for address, rows in group_rows.items():
        group_locals[localpart(address)].extend(rows)

    post_audit = []
    for address, response_list in post.items():
        assignment = next(iter(groups[address])) if address in groups else ""
        measurement = usage(address)
        baseline = selected_pre.get(address)
        within = usage(address, baseline["submitted"].date()) if baseline else None
        for response in response_list:
            post_audit.append(
                {
                    "linha_csv_pos": response["row"],
                    "folha_pos": response["form_group"],
                    "linha_folha_pos": response["form_row"],
                    "incluida_pos": response is selected_post[address],
                    "linha_csv_pre": baseline["row"] if baseline else "",
                    "candidatos_pre_mesmo_identificador": (
                        join(pre_locals[localpart(address)]) if not baseline else ""
                    ),
                    "grupo_atribuido_confirmado": assignment,
                    "linhas_csv_grupo": join(group_rows.get(address, [])),
                    "candidatos_grupo_mesmo_identificador": (
                        join(group_locals[localpart(address)]) if not assignment else ""
                    ),
                    "grupo_folha_pos_coincide": bool(assignment and assignment == response["form_group"]),
                    "linhas_candidatura": join(applicants.get(address, [])),
                    "linhas_turma": join(class_list.get(address, [])),
                    "contas_email_correspondente": measurement["accounts"],
                    "identificadores_fenix_distintos": measurement["distinct_fenix"],
                    "contas_com_registos_ate_corte": measurement["accounts_with_events"],
                    "registos_ate_corte": measurement["events"],
                    "dias_com_registos_ate_corte": measurement["days"],
                    "registo_tracker_ate_corte": measurement["tracker"],
                    "registo_challenge_ate_corte": measurement["challenge"],
                    "registos_mood_ate_corte": measurement["mood_records"],
                    "tarefas_com_conclusao_ate_corte": measurement["completed_task_records"],
                    "registo_tracker_desde_pre": within["tracker"] if within else "",
                    "registo_challenge_desde_pre": within["challenge"] if within else "",
                    "indicacao_tracker_ou_dados_funcionais_desde_pre": (
                        within["tracker_evidence"] if within else ""
                    ),
                }
            )
    post_audit.sort(key=lambda row: row["linha_csv_pos"])

    pre_audit = []
    for address, response_list in pre.items():
        for response in response_list:
            pre_audit.append(
                {
                    "linha_csv_pre": response["row"],
                    "incluida_pre": response is selected_pre[address],
                    "grupo_atribuido_confirmado": next(iter(groups[address])) if address in groups else "",
                    "linhas_csv_grupo": join(group_rows.get(address, [])),
                    "linha_csv_pos": selected_post[address]["row"] if address in selected_post else "",
                    "linhas_candidatura": join(applicants.get(address, [])),
                    "linhas_turma": join(class_list.get(address, [])),
                }
            )
    pre_audit.sort(key=lambda row: row["linha_csv_pre"])

    summaries = []
    for group in (*GROUPS, "Sem grupo confirmado"):
        assigned = {
            address for address in set(groups) | set(selected_pre) | set(selected_post)
            if (next(iter(groups[address])) if address in groups else "Sem grupo confirmado") == group
        }
        baseline = assigned & selected_pre.keys()
        final = assigned & selected_post.keys()
        paired = baseline & final
        baseline_usage = [
            usage(address, selected_pre[address]["submitted"].date()) for address in baseline
        ]
        final_usage = [usage(address) for address in final]
        paired_usage = [
            usage(address, selected_pre[address]["submitted"].date()) for address in paired
        ]
        summaries.append(
            {
                "grupo": group,
                "na_lista_de_grupos": len(assigned & groups.keys()),
                "com_pre": len(baseline),
                "com_pos": len(final),
                "com_pre_e_pos": len(paired),
                "pre_com_conta_email_correspondente": sum(
                    bool(item["accounts"]) for item in baseline_usage
                ),
                "pre_com_registo_tracker_desde_pre": sum(item["tracker"] for item in baseline_usage),
                "pre_com_registo_challenge_desde_pre": sum(
                    item["challenge"] for item in baseline_usage
                ),
                "pre_com_registos_ambas_desde_pre": sum(
                    item["tracker"] and item["challenge"] for item in baseline_usage
                ),
                "pre_com_algum_registo_desde_pre": sum(
                    bool(item["events"]) for item in baseline_usage
                ),
                "pre_com_dados_tracker_ou_funcionais_desde_pre": sum(
                    item["tracker_evidence"] for item in baseline_usage
                ),
                "pre_com_algum_indicio_desde_pre": sum(
                    item["any_evidence"] for item in baseline_usage
                ),
                "pos_com_conta_email_correspondente": sum(bool(item["accounts"]) for item in final_usage),
                "pos_com_registo_tracker_ate_corte": sum(item["tracker"] for item in final_usage),
                "pos_com_registo_challenge_ate_corte": sum(item["challenge"] for item in final_usage),
                "pos_com_registos_ambas_ate_corte": sum(
                    item["tracker"] and item["challenge"] for item in final_usage
                ),
                "pos_com_algum_registo_ate_corte": sum(bool(item["events"]) for item in final_usage),
                "pos_com_interacao_tracker_ate_corte": sum(item["tracker_action"] for item in final_usage),
                "pos_com_interacao_challenge_ate_corte": sum(item["challenge_action"] for item in final_usage),
                "pos_multiplas_contas_fenix_distintos": sum(
                    item["accounts"] > 1 and item["distinct_fenix"] > 1 for item in final_usage
                ),
                "pos_multiplas_contas_com_registos": sum(
                    item["accounts_with_events"] > 1 for item in final_usage
                ),
                "pares_registo_tracker_desde_pre": sum(item["tracker"] for item in paired_usage),
                "pares_registo_challenge_desde_pre": sum(item["challenge"] for item in paired_usage),
                "pares_registo_ambas_desde_pre": sum(
                    item["tracker"] and item["challenge"] for item in paired_usage
                ),
                "pares_com_acao_tracker_desde_pre": sum(
                    item["tracker_action"] for item in paired_usage
                ),
                "pares_com_acao_challenge_desde_pre": sum(
                    item["challenge_action"] for item in paired_usage
                ),
                "pares_algum_registo_desde_pre": sum(bool(item["events"]) for item in paired_usage),
                "pares_registos_page_view_tracker_desde_pre": sum(
                    item["tracker_page_views"] for item in paired_usage
                ),
                "pares_registos_intent_tracker_desde_pre": sum(
                    item["tracker_intents"] for item in paired_usage
                ),
                "pares_registos_action_tracker_desde_pre": sum(
                    item["tracker_actions"] for item in paired_usage
                ),
                "pares_registos_page_view_challenge_desde_pre": sum(
                    item["challenge_page_views"] for item in paired_usage
                ),
                "pares_registos_intent_challenge_desde_pre": sum(
                    item["challenge_intents"] for item in paired_usage
                ),
                "pares_registos_action_challenge_desde_pre": sum(
                    item["challenge_actions"] for item in paired_usage
                ),
                "pares_com_registo_mood_desde_pre": sum(
                    bool(item["mood_records"]) for item in paired_usage
                ),
                "pares_com_tarefa_concluida_desde_pre": sum(
                    bool(item["completed_task_records"]) for item in paired_usage
                ),
                "pares_dados_tracker_ou_funcionais_desde_pre": sum(
                    item["tracker_evidence"] for item in paired_usage
                ),
                "pares_algum_indicio_desde_pre": sum(
                    item["any_evidence"] for item in paired_usage
                ),
            }
        )

    demographics = [row["demographics"] for row in selected_pre.values()]
    age = [float(row[9]) for row in demographics if isinstance(row[9], (int, float))]
    paired_addresses = selected_pre.keys() & selected_post.keys()
    paired_intervals = [
        (selected_post[address]["submitted"].date() - selected_pre[address]["submitted"].date()).days
        for address in paired_addresses
    ]
    if any(days < 0 for days in paired_intervals):
        raise ValueError("A post-test was submitted before its matching pre-test")
    result = {
        "pre_submissions_original": len(raw_pre) - 1,
        "pre_distinct_after_approved_decisions": len(selected_pre),
        "post_submissions_original": len(raw_post) - 1,
        "post_distinct_after_approved_decisions": len(selected_post),
        "pre_and_post_matched": len(selected_pre.keys() & selected_post.keys()),
        "assigned_unique_addresses": len(groups),
        "applicant_address_rows": sum(map(len, applicants.values())),
        "applicant_distinct_addresses": len(applicants),
        "class_address_rows": sum(map(len, class_list.values())),
        "class_distinct_addresses": len(class_list),
        "baseline_matching_applicants": len(selected_pre.keys() & applicants.keys()),
        "baseline_matching_class": len(selected_pre.keys() & class_list.keys()),
        "baseline_matching_neither_source": len(
            selected_pre.keys() - (applicants.keys() | class_list.keys())
        ),
        "cutoff_inclusive": CUTOFF.isoformat(),
        "first_log_date": min(event[0] for event in all_logs).isoformat(),
        "last_log_date": max(event[0] for event in all_logs).isoformat(),
        "logs_after_cutoff": sum(event[0] > CUTOFF for event in all_logs),
        "post_submission_months": dict(collections.Counter(
            row["submitted"].strftime("%Y-%m") for row in selected_post.values()
        )),
        "first_post_submission_date": min(
            row["submitted"].date() for row in selected_post.values()
        ).isoformat(),
        "last_post_submission_date": max(
            row["submitted"].date() for row in selected_post.values()
        ).isoformat(),
        "paired_days_between_tests_min": min(paired_intervals),
        "paired_days_between_tests_median": statistics.median(paired_intervals),
        "paired_days_between_tests_max": max(paired_intervals),
        "age_count": len(age),
        "age_mean": round(statistics.mean(age), 2),
        "age_sample_sd": round(statistics.stdev(age), 2),
        "gender_counts": dict(collections.Counter(str(row[10]).strip() for row in demographics)),
        "ford_counts": dict(collections.Counter(str(row[12]).strip() for row in demographics)),
        "study_cycle_counts": dict(collections.Counter(str(row[14]).strip() for row in demographics)),
        "input_sha256": {
            "allocation_xlsx": sha256(args.allocation),
            "recruitment_xlsx": sha256(args.recruitment),
            "pre_source_xlsx": sha256(args.pre_source),
            "post_source_xlsx": sha256(args.post_source),
            "pre_csv": sha256(args.data_dir / "pre_teste_limpo.csv"),
            "post_csv": sha256(args.data_dir / "pos_teste_limpo.csv"),
            "groups_csv": sha256(args.data_dir / "grupos_alunos.csv"),
            "users_csv": sha256(args.data_dir / "user.csv"),
            "logs_csv": sha256(args.data_dir / "access_log.csv"),
            "mood_csv": sha256(args.data_dir / "st_mood_log.csv"),
            "tasks_csv": sha256(args.data_dir / "st_task.csv"),
        },
        "groups": summaries,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    write_rows(
        args.output_dir / "pre_teste_analise.csv",
        [raw_pre[0]]
        + [[address, *row["scores"]] for address, row in sorted(
            selected_pre.items(), key=lambda item: item[1]["row"]
        )],
    )
    write_rows(
        args.output_dir / "pos_teste_analise.csv",
        [["email", *raw_post[0][1:47]]]
        + [[address, *row["scores"]] for address, row in sorted(
            selected_post.items(), key=lambda item: item[1]["row"]
        )],
    )
    write_dicts(args.output_dir / "auditoria_pre_teste.csv", pre_audit)
    write_dicts(args.output_dir / "auditoria_correspondencias_participantes.csv", post_audit)
    write_dicts(args.output_dir / "auditoria_utilizacao_resumo.csv", summaries)
    write_dicts(
        args.output_dir / "auditoria_repeticoes_decisoes.csv",
        [
            {"questionario": "pre", "linha_excluida": 22, "linha_mantida": 47,
             "regra": "resposta_completa_mais_recente", "originais_inalterados": True},
            {"questionario": "pos", "linha_excluida": 40, "linha_mantida": 42,
             "regra": "resposta_completa_mais_recente", "originais_inalterados": True},
        ],
    )
    with (args.output_dir / "resumo_reconciliacao.json").open("w", encoding="utf-8") as stream:
        json.dump(result, stream, ensure_ascii=True, indent=2)
    print(json.dumps(result, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
