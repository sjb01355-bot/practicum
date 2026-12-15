function minutes_(v) {
  check_(
    typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
    "시간을 확인하세요.",
  );
  return +v.slice(0, 2) * 60 + Number(v.slice(3));
}
function hours_(p) {
  const duration = minutes_(p.to) - minutes_(p.from);
  check_(
    p.rest !== "" &&
      Number.isInteger(+p.rest) &&
      +p.rest >= 0 &&
      +p.rest < duration,
    "출퇴근 순서 또는 휴게시간을 확인하세요.",
  );
  return duration - p.rest;
}
function times_(c, p) {
  if (p.absent)
    return {
      from: "",
      to: "",
      rest: 0,
      absent: true,
      early: false,
      late: false,
      minutes: 0,
    };
  return {
    minutes: hours_(p),
    from: p.from,
    to: p.to,
    rest: +p.rest,
    absent: false,
    early: p.to < c.to,
    late: p.from > c.from,
  };
}
function attendance_(d, u, e, c, p, at) {
  const student = u.role === "STUDENT",
    today = at.slice(0, 10),
    time = at.slice(11, 16);
  const date = ["in", "out"].includes(p.action) ? today : date_(p.date);
  check_(
    date >= e.start && date <= e.end && date <= today,
    "실습일을 확인하세요.",
  );
  const row = d.Attendance.find((x) => x.e === e.id && x.date === date);
  const pending = d.AttendanceRequests.find(
    (x) => x.att === row?.id && x.status === "PENDING",
  );
  if (p.action === "in") {
    check_(student && !row, "이미 출근했거나 권한이 없습니다.");
    return add_(d.Attendance, {
      e: e.id,
      date,
      originalIn: at,
      from: time,
      to: "",
      late: time > c.from,
      minutes: 0,
      rest: c.rest,
      status: "OPEN",
    });
  }
  if (p.action === "absent" && !row) {
    check_(!student);
    return add_(d.Attendance, {
      e: e.id,
      date,
      ...times_(c, { absent: true }),
      reason: text_(p.reason, 500),
      status: "WAIT",
    });
  }
  check_(row && row.rev === p.rev, "기록을 새로고침하세요.");
  if (p.action === "out") {
    check_(student && row.status === "OPEN" && !pending);
    return update_(row, p, {
      ...times_(c, { ...row, to: time }),
      originalOut: at,
      status: "WAIT",
      signed: stamp_(u, at),
    });
  }
  if (p.action === "correct") {
    check_(!pending && (student || u.role === "ADMIN"));
    const proposed = times_(c, p);
    add_(d.AttendanceRequests, {
      att: row.id,
      e: e.id,
      before: { ...row },
      proposed,
      reason: text_(p.reason, 500),
      requested: stamp_(u, at),
      status: "PENDING",
    });
    return update_(row, p, {});
  }
  check_(!student);
  if (p.action === "resetAttendance") {
    check_(u.role === "ADMIN" && !pending && row.status === "APPROVED");
    history_(
      d,
      { ...row, status: "WAIT" },
      u,
      at,
      row.status,
      text_(p.reason, 500),
    );
    return update_(row, p, { status: "WAIT", confirmed: null });
  }
  if (p.action === "confirm") {
    check_(!pending && row.status === "WAIT");
    update_(row, p, { status: "APPROVED", confirmed: stamp_(u, at) });
    history_(d, row, u, at, "WAIT", "");
    return row;
  }
  check_(
    pending &&
      pending.id === p.request &&
      ["accept", "reject"].includes(p.action),
  );
  const ok = p.action === "accept";
  Object.assign(pending, {
    status: ok ? "APPROVED" : "REJECTED",
    by: stamp_(u, at),
    note: ok ? "" : text_(p.reason, 500),
  });
  return update_(
    row,
    p,
    ok
      ? {
          ...pending.proposed,
          reason: pending.reason,
          status: "WAIT",
          signed: pending.requested.id === e.user ? pending.requested : null,
          confirmed: null,
        }
      : {},
  );
}
