from collections import defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo


def weekly_seconds(intervals: list[list[float]], time_zone: str) -> dict[tuple[int, int], float]:
    """Split UTC active intervals at local ISO-week boundaries, including DST."""
    zone = ZoneInfo(time_zone)
    totals = defaultdict(float)
    for start, end in intervals:
        cursor = datetime.fromtimestamp(start, timezone.utc)
        stop = datetime.fromtimestamp(end, timezone.utc)
        while cursor < stop:
            local = cursor.astimezone(zone)
            year, week, _ = local.isocalendar()
            monday = local.date() - timedelta(days=local.weekday())
            boundary = datetime.combine(
                monday + timedelta(days=7), datetime.min.time(), zone
            ).astimezone(timezone.utc)
            segment_end = min(stop, boundary)
            totals[year, week] += (segment_end - cursor).total_seconds()
            cursor = segment_end
    return dict(totals)
