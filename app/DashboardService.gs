function dashboard_(d, u, selected) {
  const admin = u.role === "ADMIN",
    today = now_().slice(0, 10);
  const visible = d.Enrollments.filter((e) => allowed_(d, u, e));
  const e = selected ? get_(visible, selected) : visible[0];
  const cohorts = d.Cohorts.filter(
    (c) =>
      admin ||
      visible.some((v) => v.cohort === c.id) ||
      (u.role === "STAFF" && allowed_(d, u, { cohort: c.id })),
  );
  const ids = cohorts.map((x) => x.id);
  const result = {
    me: u,
    today,
    cohorts: admin ? cohorts : cohorts.map(({ teams, ...c }) => c),
    types: d.PracticeTypes.filter(
      (t) => admin || cohorts.some((c) => c.type === t.id),
    ),
    students: visible.map((x) => summary_(d, x, today)),
    settings: d.Settings[0],
    windows: d.SubmissionSettings.filter((x) => ids.includes(x.cohort)),
    schedules: d.Schedules.filter(
      (x) => ids.includes(x.cohort) && (admin || !x.cancelled),
    ),
  };
  if (admin)
    Object.assign(result, {
      teamNames: teamNames_(),
      applications: d.Users.filter((x) =>
        ["PENDING", "REJECTED"].includes(x.approval),
      ).map((x) => ({
        ...x,
        profile: d.Students.find((s) => s.user === x.id),
      })),
      users: d.Users.filter(
        (x) => !x.approval || x.approval === "APPROVED",
      ).map((x) => ({
        ...x,
        canIssuePin:
          x.active &&
          x.email !== prop_("OWNER_EMAIL") &&
          (x.role === "STAFF" ||
            (x.role === "ADMIN" && u.email === prop_("OWNER_EMAIL"))),
      })),
      scopes: d.UserScopes,
      documents: d.Documents.slice(-100),
    });
  if (!e) return result;
  const c = get_(cohorts, e.cohort);
  const own = (r) => r.e === e.id;
  const documents = kinds_().flatMap((k) =>
    d[k].filter(own).map((r) => ({
      ...r,
      rows: rows_(d, r),
      comments: d.Supervision.filter((x) => x.log === r.id),
    })),
  );
  return {
    ...result,
    e,
    header: header_(d, e),
    profile: get_(d.Students, e.student),
    templates: templates_(d, c).map(({ file, ...t }) =>
      c.layout === "HWP1" ? hwpTemplate_(t) : t,
    ),
    attendance: d.Attendance.filter(own),
    requests: d.AttendanceRequests.filter(own),
    forms: documents,
  };
}
