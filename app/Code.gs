function doGet() {
  return HtmlService.createTemplateFromFile("Index")
    .evaluate()
    .setTitle("실습 통합관리")
    .addMetaTag("viewport", "width=device-width,initial-scale=1");
}
function include_(file) {
  return HtmlService.createHtmlOutputFromFile(file).getContent();
}
function load(token, selected) {
  return locked_(() => {
    const d = read_();
    return dashboard_(d, auth_(d, token), selected);
  });
}
function change(token, p) {
  const oldIds = [],
    created = [];
  const storePhoto = (previous, blob) => {
    if (previous) oldIds.push(previous);
    if (!blob) return "";
    const id = folder_(DriveApp.getFolderById(prop_("ROOT")), "실습일지 사진")
      .createFile(blob)
      .getId();
    created.push(id);
    return id;
  };
  try {
    const result = tx_((d) => {
      const u = auth_(d, token),
        r = dispatch_(d, u, p, now_(), storePhoto);
      audit_(d, u, p, r);
      return {
        ...(r.kind === "DailyLogs"
          ? { photoId: r.photoId || "", photoId2: r.photoId2 || "" }
          : {}),
        id: r.id,
        rev: r.rev || 0,
        status: r.status || "",
      };
    });
    oldIds.forEach(trashPhoto_);
    return result;
  } catch (err) {
    created.forEach(trashPhoto_);
    throw err;
  }
}
function dispatch_(d, u, p, at, storePhoto) {
  if (!p.e) return admin_(d, u, p);
  const e = get_(d.Enrollments, p.e);
  check_(allowed_(d, u, e));
  check_(!e.movedTo, "기수 이동 전 기록은 읽기 전용입니다.");
  if (p.action === "close") return close_(d, u, e, p, at);
  const c = get_(d.Cohorts, e.cohort);
  check_(
    !e.closed && (c.active || u.role !== "STUDENT"),
    "종결되었거나 운영 중이 아닙니다.",
  );
  if (p.action === "profile") {
    check_(
      u.role === "ADMIN" && date_(p.start) >= c.start && date_(p.end) <= c.end,
    );
    check_(
      [...d.Attendance, ...d.DailyLogs]
        .filter((r) => r.e === e.id)
        .every((r) => r.date >= p.start && r.date <= p.end),
      "기존 기록이 기간을 벗어납니다.",
    );
    const fields = {};
    for (const k of [
      "school",
      "department",
      "grade",
      "phone",
      "emergency",
      "professor",
    ])
      fields[k] = text_(p[k]);
    update_(get_(d.Students, e.student), { rev: +p.studentRev }, fields);
    return update_(e, p, {
      ...period_(p),
      supervisor: text_(p.supervisor),
      target: target_(p.target),
    });
  }
  if (
    [
      "resetAttendance",
      "in",
      "out",
      "absent",
      "correct",
      "confirm",
      "accept",
      "reject",
    ].includes(p.action)
  )
    return attendance_(d, u, e, c, p, at);
  return form_(d, u, e, c, p, at, storePhoto);
}
