function summary_(d, e, today) {
  const plan = plan_(d, e),
    days = [...new Set(plan.map((x) => x.date))];
  const att = d.Attendance.filter((x) => x.e === e.id);
  const logs = d.DailyLogs.filter((x) => x.e === e.id);
  const sum = (ok) =>
    att
      .filter((x) => (x.status === "APPROVED") === ok)
      .reduce((n, x) => n + x.minutes, 0);
  const done = sum(true),
    missing = [];
  if (done < e.target) missing.push("목표 시간");
  if (!days.length) missing.push("등록 일정");
  const approved = (x) => x.status === "APPROVED";
  if (
    days.some((date) => !att.some((x) => x.date === date && approved(x))) ||
    att.some((x) => !approved(x)) ||
    d.AttendanceRequests.some((x) => x.e === e.id && x.status === "PENDING")
  )
    missing.push("출근부 확인");
  const submitted = (x) =>
    ["SUBMITTED", "RESUBMITTED", "APPROVED"].includes(x.status);
  const outstanding = days.filter(
    (date) => !logs.some((x) => x.date === date && submitted(x)),
  );
  if (outstanding.length) missing.push("일지 제출");
  if (
    days.some((date) => !logs.some((x) => x.date === date && approved(x))) ||
    logs.some((x) => !approved(x))
  )
    missing.push("일지 확인");
  const tasks = {};
  for (const k of kinds_().slice(1)) {
    const r = d[k].find((x) => x.e === e.id);
    const window = d.SubmissionSettings.find(
      (x) => x.kind === k && x.cohort === e.cohort,
    );
    tasks[k] =
      r?.status || (window && today < window.start ? "BEFORE" : "NOT_STARTED");
    if (k === "VisitReports" && (!r || r.status === "DRAFT") && !window)
      continue;
    if (!r || !approved(r))
      missing.push(
        forms_()[k][0] + (r && submitted(r) ? " 확인" : " 제출·확인"),
      );
  }
  const w = d.SubmissionSettings.find(
    (x) => x.kind === "DailyLogs" && x.cohort === e.cohort,
  );
  return {
    ...e,
    name: get_(d.Users, e.user).name,
    done,
    pending: sum(false),
    left: Math.max(0, e.target - done),
    missing,
    tasks,
    scheduled: days.includes(today),
    today: att.find((x) => x.date === today) || null,
    unsubmitted: outstanding.filter(
      (date) => date <= today && (!w || today >= w.start),
    ).length,
    waiting: logs.filter((x) => submitted(x) && !approved(x)).length,
    requests: d.AttendanceRequests.filter(
      (x) => x.e === e.id && x.status === "PENDING",
    ).length,
  };
}
function close_(d, u, e, p, at) {
  check_(u.role === "ADMIN");
  const change = { view: !!p.view, download: !!p.download && !!p.view };
  if (!e.closed) {
    const missing = summary_(d, e, at.slice(0, 10)).missing;
    Object.assign(change, {
      closed: true,
      by: stamp_(u, at),
      exception: missing.length ? text_(p.reason, 500) : "",
      incomplete: missing,
    });
  }
  return update_(e, p, change);
}
