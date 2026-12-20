"""python3 summarize.py < example.json > summary.json
Run in the external client. Use the expected subject for each test account,
never the value read from a result row. Use http=0 for tool or transport errors.
Set http=401/403 only for an explicit access denial with no returned data.
"""
import json
import sys


def aggregate(check):
    result = {"id": check["id"], "status": "ERROR"}
    rows = check.get("rows")
    if check.get("http") in (401, 403) and rows == []:
        return dict(result, status="DENIED", http=check["http"])
    if check.get("http") != 200 or not isinstance(rows, list):
        return result
    subject = check.get("subject")
    values = [r["estimated_loss_krw"] for r in rows]
    if any(v is not None and (type(v) is not int or v < 0) for v in values):
        return result
    orders = [r["order_id"] for r in rows]
    plants = [r["plant_code"] for r in rows]
    masked = values.count(None)
    return dict(result, status="RETURNED",
                identityMatch=bool(rows and isinstance(subject, str) and subject.strip())
                and all(r["end_user"] == subject for r in rows),
                uniqueOrders=all(isinstance(k, str) and k.strip() for k in orders)
                and len(set(orders)) == len(rows),
                uls=plants.count("ULS"), chw=plants.count("CHW"),
                other=sum(p not in ("ULS", "CHW") for p in plants),
                masked=masked, total=None if masked == len(rows) else sum(v or 0 for v in values))


def summarize(data):
    return dict(version=1, source=data["source"], route=data["route"], tool=data["tool"], checkedAt=data["checkedAt"],
                results=[aggregate(c) for c in data["checks"]])


if __name__ == "__main__":
    try:
        print(json.dumps(summarize(json.load(sys.stdin)), allow_nan=False))
    except (KeyError, TypeError, ValueError, AttributeError):
        sys.exit("Invalid input. See example.json.")
