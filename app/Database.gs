function tables_() {
  return "Settings Users UserScopes PracticeTypes Cohorts Students Enrollments Schedules Attendance AttendanceRequests DailyLogs DailyLogSchedules Supervision AgencyReports MidEvaluations FinalEvaluations VisitReports FormTemplates FormFields SubmissionSettings Approvals Documents AuditLogs".split(
    " ",
  );
}
function check_(ok, msg) {
  if (!ok) throw Error(msg || "접근 권한이 없습니다.");
}
function id_() {
  return Utilities.getUuid();
}
function now_() {
  return Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm:ss");
}
function props_() {
  return PropertiesService.getScriptProperties();
}
function prop_(key) {
  return props_().getProperty(key);
}
function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function read_() {
  const names = tables_(),
    db = {};
  const result = Sheets.Spreadsheets.Values.batchGet(prop_("DB"), {
    ranges: names.map((n) => "'" + n + "'!A2:Z"),
  });
  result.valueRanges.forEach(
    (r, i) =>
      (db[names[i]] = (r.values || []).map((row) =>
        JSON.parse(row.slice(2).join("")),
      )),
  );
  return db;
}
function save_(db, before) {
  const requests = [],
    ids = JSON.parse(prop_("SHEETS"));
  for (const n of tables_())
    db[n].forEach((r, i) => {
      let json = JSON.stringify(r);
      if (json === before[n][i]) return;
      check_(json.length <= 900000, "문서가 너무 깁니다.");
      const v = [r.id, String(r.rev)];
      while (json) {
        const end = /[\uD800-\uDBFF]/.test(json.charAt(39999)) ? 39999 : 40000;
        v.push(json.slice(0, end));
        json = json.slice(end);
      }
      const row = {
        values: v.map((stringValue) => ({ userEnteredValue: { stringValue } })),
      };
      if (before[n][i] === undefined)
        requests.push({
          appendCells: {
            sheetId: ids[n],
            rows: [row],
            fields: "userEnteredValue",
          },
        });
      else
        requests.push({
          updateCells: {
            range: {
              sheetId: ids[n],
              startRowIndex: i + 1,
              endRowIndex: i + 2,
              startColumnIndex: 0,
              endColumnIndex: 26,
            },
            rows: [row],
            fields: "userEnteredValue",
          },
        });
    });
  if (requests.length)
    Sheets.Spreadsheets.batchUpdate({ requests }, prop_("DB"));
}
function tx_(fn) {
  return locked_(() => {
    const db = read_(),
      before = {};
    for (const n of tables_()) before[n] = db[n].map((r) => JSON.stringify(r));
    const result = fn(db);
    save_(db, before);
    return result;
  });
}
function add_(rows, data) {
  const r = { ...data, id: id_(), rev: 1 };
  rows.push(r);
  return r;
}
function get_(rows, id) {
  const r = rows.find((x) => x.id === id);
  check_(r, "대상을 찾을 수 없습니다.");
  return r;
}
function update_(r, p, data) {
  check_(p.rev === r.rev, "다른 변경이 있습니다. 새로고침하세요.");
  Object.assign(r, data);
  r.rev++;
  return r;
}
function text_(v, max = 120, optional = false) {
  check_(
    typeof v === "string" && v.length <= max && (optional || v.trim()),
    "필수 항목과 길이를 확인하세요 (최대 " + max + "자).",
  );
  return v.trim();
}
function date_(s) {
  check_(
    typeof s === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(s) &&
      isFinite(Date.parse(s)) &&
      new Date(s).toISOString().startsWith(s),
    "날짜를 확인하세요.",
  );
  return s;
}
