"""Calculate paired GSE and SRLI-R descriptive statistics for the confirmed cohort."""

import argparse
import csv
import statistics
from pathlib import Path


GROUPS = ("Ambas", "Tracker", "Challenge", "Controlo")
ALIAS_DOMAINS = {
    "alunos.ciencias.ulisboa.pt",
    "ciencias.ulisboa.pt",
    "alunos.fc.ul.pt",
}
CANONICAL_DOMAIN = "alunos.ciencias.ulisboa.pt"
SRLI_SUBSCALES = {
    "Antecipacao": (1, 2, 5, 6, 11, 12, 15, 16, 18, 19, 21, 22, 25, 26, 31, 32),
    "Execucao": (3, 4, 7, 8, 13, 14, 20, 23, 24, 27, 28, 33, 34, 35, 36),
    "Autojulgamento": (9, 10, 17, 29, 30),
}


def normalize_email(value):
    address = str(value or "").strip().casefold()
    if "@" not in address:
        raise ValueError("A questionnaire row has no email address")
    local, domain = address.rsplit("@", 1)
    if not local or not domain:
        raise ValueError("A questionnaire row has an invalid email address")
    if domain in ALIAS_DOMAINS:
        domain = CANONICAL_DOMAIN
    return f"{local}@{domain}"


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.reader(stream))


def read_items(values, location):
    items = []
    if len(values) != 46:
        raise ValueError(f"{location}: expected 46 scale items")
    for column, raw in enumerate(values, 1):
        try:
            value = float(raw)
        except (TypeError, ValueError):
            raise ValueError(f"{location}: invalid or missing item {column}") from None
        upper = 4 if column <= 10 else 7
        if not value.is_integer() or not 1 <= value <= upper:
            raise ValueError(f"{location}: item {column} is outside 1..{upper}")
        items.append(int(value))
    return items


def scores(items):
    gse = items[:10]
    srli = items[10:]
    srli[14] = 8 - srli[14]
    subscales = {
        name: sum(srli[index - 1] for index in item_numbers)
        for name, item_numbers in SRLI_SUBSCALES.items()
    }
    return {
        "GSE": sum(gse),
        "SRLI-R Antecipacao": subscales["Antecipacao"],
        "SRLI-R Execucao": subscales["Execucao"],
        "SRLI-R Autojulgamento": subscales["Autojulgamento"],
        "SRLI-R Total": sum(subscales.values()),
    }


def descriptive(values):
    return {
        "mean": statistics.mean(values),
        "sd": statistics.stdev(values) if len(values) > 1 else "",
        "median": statistics.median(values),
        "min": min(values),
        "max": max(values),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()

    covered_items = [
        item for items in SRLI_SUBSCALES.values() for item in items
    ]
    if sorted(covered_items) != list(range(1, 37)):
        raise ValueError("SRLI-R subscales must cover each item exactly once")

    pre_rows = read_csv(args.output_dir / "pre_teste_analise.csv")
    post_rows = read_csv(args.output_dir / "pos_teste_analise.csv")
    group_rows = read_csv(args.data_dir / "grupos_alunos.csv")

    def index(rows, name):
        result = {}
        for number, row in enumerate(rows[1:], 2):
            if len(row) < 47:
                raise ValueError(f"{name} row {number}: missing scale items")
            address = normalize_email(row[0])
            if address in result:
                raise ValueError(f"{name}: repeated participant identity at row {number}")
            result[address] = scores(read_items(row[1:47], f"{name} row {number}"))
        return result

    pre = index(pre_rows, "Pre-test")
    post = index(post_rows, "Post-test")
    paired = pre.keys() & post.keys()
    if not paired:
        raise ValueError("No exact pre/post pairs found")

    groups = {}
    for number, row in enumerate(group_rows, 1):
        if len(row) != 2:
            raise ValueError(f"Groups row {number}: expected group and email")
        address = normalize_email(row[1])
        group = str(row[0]).strip()
        if group not in GROUPS:
            raise ValueError(f"Groups row {number}: invalid group")
        if address in groups and groups[address] != group:
            raise ValueError(f"Conflicting assignments for row {number}")
        groups[address] = group
    if any(address not in groups for address in paired):
        raise ValueError("A paired participant has no confirmed assigned group")

    outcomes = tuple(next(iter(pre.values())).keys())
    report = []
    for group in (*GROUPS, "Todos os grupos"):
        participants = sorted(
            address
            for address in paired
            if group == "Todos os grupos" or groups[address] == group
        )
        if not participants:
            continue
        for outcome in outcomes:
            pre_values = [pre[address][outcome] for address in participants]
            post_values = [post[address][outcome] for address in participants]
            change_values = [
                post[address][outcome] - pre[address][outcome]
                for address in participants
            ]
            pre_stats = descriptive(pre_values)
            post_stats = descriptive(post_values)
            change_stats = descriptive(change_values)
            report.append(
                {
                    "grupo": group,
                    "medida": outcome,
                    "n_pares": len(participants),
                    "pre_media": round(pre_stats["mean"], 3),
                    "pre_dp": round(pre_stats["sd"], 3) if pre_stats["sd"] != "" else "",
                    "pre_mediana": round(pre_stats["median"], 3),
                    "pre_min": pre_stats["min"],
                    "pre_max": pre_stats["max"],
                    "pos_media": round(post_stats["mean"], 3),
                    "pos_dp": round(post_stats["sd"], 3) if post_stats["sd"] != "" else "",
                    "pos_mediana": round(post_stats["median"], 3),
                    "pos_min": post_stats["min"],
                    "pos_max": post_stats["max"],
                    "variacao_media_pos_menos_pre": round(change_stats["mean"], 3),
                    "variacao_dp": (
                        round(change_stats["sd"], 3) if change_stats["sd"] != "" else ""
                    ),
                    "variacao_mediana": round(change_stats["median"], 3),
                    "variacao_min": change_stats["min"],
                    "variacao_max": change_stats["max"],
                }
            )

    args.output_dir.mkdir(parents=True, exist_ok=True)
    target = args.output_dir / "descritivas_escalas_pares.csv"
    with target.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(report[0]))
        writer.writeheader()
        writer.writerows(report)

    print("Confirmed exact pre/post pairs:", len(paired))
    for group in GROUPS:
        print(group, ":", sum(groups[address] == group for address in paired))
    print("Saved aggregate-only descriptive results:", target)


if __name__ == "__main__":
    main()
