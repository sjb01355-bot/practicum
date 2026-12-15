function schedule_(d, p) {
  const c = get_(d.Cohorts, p.cohort);
  check_(
    date_(p.date) >= c.start &&
      p.date <= c.end &&
      minutes_(p.to) > minutes_(p.from),
    "일정 범위를 확인하세요.",
  );
  const data = {
    cohort: c.id,
    date: p.date,
    from: p.from,
    to: p.to,
    cancelled: !!p.cancelled,
  };
  for (const k of ["activity", "team", "staff", "place", "note"])
    data[k] = text_(p[k], 500, k !== "activity");
  if (!p.id) return add_(d.Schedules, data);
  const s = get_(d.Schedules, p.id);
  check_(s.cohort === c.id);
  return update_(s, p, data);
}
function plan_(d, e) {
  return d.Schedules.filter(
    (x) =>
      x.cohort === e.cohort &&
      !x.cancelled &&
      x.date >= e.start &&
      x.date <= e.end,
  ).sort((a, b) => (a.date + a.from).localeCompare(b.date + b.from));
}
