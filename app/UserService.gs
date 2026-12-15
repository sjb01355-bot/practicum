function register_(d, p) {
  const email = p.role !== "STUDENT" && !p.email ? "" : email_(p.email),
    name = text_(p.name);
  check_(["ADMIN", "STAFF", "STUDENT"].includes(p.role));
  let u = email && d.Users.find((x) => x.email === email);
  if (u)
    check_(
      (!u.approval || u.approval === "APPROVED") &&
        u.role === "STUDENT" &&
        p.role === u.role &&
        name === u.name,
      "이미 등록된 계정입니다.",
    );
  else u = add_(d.Users, { name, email, role: p.role, active: true });
  if (u.role !== "STUDENT") return u;
  const c = get_(d.Cohorts, p.cohort);
  check_(
    !d.Enrollments.some((x) => x.user === u.id && x.cohort === c.id),
    "이미 등록된 기수입니다.",
  );
  let s = d.Students.find((x) => x.user === u.id);
  if (!s) {
    check_(
      !d.Students.some((x) => x.no === p.no.trim()),
      "중복 실습생 번호입니다.",
    );
    s = add_(d.Students, {
      user: u.id,
      no: text_(p.no),
      school: text_(p.school),
      department: text_(p.department),
      grade: text_(p.grade),
      phone: text_(p.phone),
      emergency: text_(p.emergency),
      professor: text_(p.professor),
    });
  }
  const range = period_({ start: p.start || c.start, end: p.end || c.end });
  check_(
    range.start >= c.start && range.end <= c.end,
    "기수 기간을 확인하세요.",
  );
  return add_(d.Enrollments, {
    ...range,
    student: s.id,
    user: u.id,
    cohort: c.id,
    target: p.target ? target_(p.target) : c.target,
    supervisor: p.supervisor ? text_(p.supervisor) : c.supervisor,
    closed: false,
  });
}
