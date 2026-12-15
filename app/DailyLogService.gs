function saveRows_(d, r, p) {
  check_(
    Array.isArray(p.rows) && p.rows.length <= 100,
    "일과표는 최대 100행입니다.",
  );
  const rows = p.rows.map((x) => ({
    time: text_(x.time, 80, true),
    plan: text_(x.plan, 500, true),
  }));
  if (p.action === "submit")
    check_(
      rows.length && rows.every((x) => x.time && x.plan),
      "일과표를 완성하세요.",
    );
  add_(d.DailyLogSchedules, { log: r.id, version: r.rev, rows });
}
function rows_(d, r) {
  return d.DailyLogSchedules.filter((x) => x.log === r.id).pop()?.rows || [];
}
