function kinds_() {
  return [
    "DailyLogs",
    "AgencyReports",
    "VisitReports",
    "MidEvaluations",
    "FinalEvaluations",
  ];
}
function templates_(d, c) {
  return d.FormTemplates.filter(
    (t) => t.type === c.type && t.version === c.version,
  ).map((t) => ({
    ...t,
    fields: d.FormFields.filter((f) => f.template === t.id).sort(
      (a, b) => a.index - b.index,
    ),
  }));
}
function form_(d, u, e, c, p, at, storePhoto) {
  check_(kinds_().includes(p.kind));
  const t = templates_(d, c).find((x) => x.kind === p.kind);
  const date = p.kind === "DailyLogs" ? date_(p.date) : "";
  if (date) check_(date >= e.start && date <= e.end, "실습일을 확인하세요.");
  const list = d[p.kind];
  let r = list.find((x) => x.e === e.id && x.date === date);
  const student = u.role === "STUDENT",
    status = r?.status || "NOT_STARTED";
  check_(p.rev === (r?.rev || 0), "변경 충돌입니다. 새로고침하세요.");
  if (!student) {
    check_(r);
    return review_(d, u, r, p, at);
  }
  check_(
    ["draft", "submit"].includes(p.action) &&
      ["NOT_STARTED", "DRAFT", "REVISION_REQUESTED"].includes(status),
  );
  const w = d.SubmissionSettings.find(
    (x) => x.cohort === c.id && x.kind === p.kind,
  );
  if (w)
    check_(
      at.slice(0, 10) >= w.start && at.slice(0, 10) <= w.end,
      "작성 기간이 아닙니다.",
    );
  const answers = {};
  for (const f of t.fields.filter((x) => x.input)) {
    const v = text_(
      p.answers[f.index] || "",
      p.kind === "VisitReports" && f.index < 5 ? 200 : 20000,
      true,
    );
    if (f.label === "실습평가일" && v) date_(v);
    if (p.action === "submit" && !["건의 등", "의문사항"].includes(f.label))
      check_(v, f.label + " 항목을 입력하세요.");
    answers[f.index] = v;
  }
  if (!r) r = add_(list, { e: e.id, date, kind: p.kind, template: t.id });
  else update_(r, p, {});
  r.answers = answers;
  r.updated = at;
  const revision = status === "REVISION_REQUESTED";
  r.status = revision ? status : "DRAFT";
  if (date) saveRows_(d, r, p);
  if (date)
    for (const suffix of ["", "2"]) {
      const value = p["photo" + suffix],
        key = "photoId" + suffix;
      if (value === undefined) continue;
      const blob = value === "" ? null : photoBlob_(value);
      r[key] = storePhoto ? storePhoto(r[key], blob) : value;
    }
  if (p.action === "submit") {
    r.status = revision ? "RESUBMITTED" : "SUBMITTED";
    r.signed = stamp_(u, at);
    r.header = header_(d, e);
    history_(d, r, u, at, status, "");
  }
  return r;
}
function header_(d, e) {
  const s = get_(d.Students, e.student),
    u = get_(d.Users, e.user),
    a = d.Settings[0];
  return {
    name: u.name,
    school: [s.school, s.department, s.grade].join(" / "),
    professor: s.professor,
    agency: a.name,
    address: a.address,
    phone: a.phone,
    supervisor: e.team
      ? d.Users.find(
          (x) =>
            x.id ===
            get_(d.Cohorts, e.cohort).teams?.find((t) => t.name === e.team)
              ?.user,
        )?.name || "미배정"
      : e.supervisor,
    period: e.start + " ~ " + e.end,
  };
}
