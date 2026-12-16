// HWP 5.0 forms supplied by the center. Keep stored answer indices unchanged.
function hwpTemplate_(template) {
  const kind = template.kind;
  const counters = [0, 0, 0];
  const fields = template.fields.map((f) => {
    let level = f.level,
      label = f.label;
    if (
      kind === "FinalEvaluations" &&
      [18, 19, 28, 29, 31, 32].includes(f.index)
    )
      level = 2;
    counters[level]++;
    counters.fill(0, level + 1);
    if (level && kind !== "MidEvaluations") {
      const n = counters[level];
      label =
        (kind === "AgencyReports" || level === 2 ? "(" + n + ") " : n + ") ") +
        label.replace("장·단점", "장․단점");
    }
    return { ...f, level, label };
  });
  const note =
    kind === "FinalEvaluations"
      ? "* 본 평가서는 사회복지현장실습 지침서를 참고하여 종결평가 내용을 실습생 본인이 작성하며, 서술양식으로 작성한 뒤 실습지도자와 평가회를 갖는 것을 추천함."
      : kind === "MidEvaluations"
        ? "* 본 평가서는 사회복지현장실습 지침서를 참고하여 실습생 본인이 작성하며, 서술양식으로 작성한 뒤 실습지도자와 평가회를 갖는 것을 추천함."
        : "";
  return { ...template, fields, note };
}

function paperText_(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\r?\n/g, "<br>");
}
function paperStamp_(value) {
  return paperText_(value).replace(
    / (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/,
    "<br>$1 $2",
  );
}
function paperColumns_(widths) {
  const sum = widths.reduce((a, b) => a + b, 0);
  return (
    "<colgroup>" +
    widths.map((w) => '<col style="width:' + (100 * w) / sum + '%">').join("") +
    "</colgroup>"
  );
}
function paperStatus_(s) {
  return s.ok ? "" : '<div class="draft">미확인 · 초안</div>';
}
function attendancePaper_(s) {
  const rows = s.grid.slice(1),
    pages = [];
  const info = s.table
    .map(([k, v]) => paperText_(k) + " : " + paperText_(v))
    .join("　　");
  for (let offset = 0; offset < Math.max(1, rows.length); offset += 20) {
    const page = rows.slice(offset, offset + 20);
    const body = Array.from({ length: 20 }, (_, i) => {
      const row = page[i];
      if (!row) return "<tr>" + "<td></td>".repeat(7) + "</tr>";
      const values = [
        row[0].slice(5).replace("-", "/"),
        row[1],
        row[2],
        row[3],
        row[4],
        row[5].trim() || "-",
        row[6] || "-",
      ];
      return (
        "<tr>" +
        values
          .map(
            (x, j) =>
              "<td" +
              ([3, 4].includes(j) ? ' class="stamp"' : "") +
              ">" +
              (j === 3 || j === 4 ? paperStamp_(x) : paperText_(x)) +
              "</td>",
          )
          .join("") +
        "</tr>"
      );
    }).join("");
    pages.push(
      paperStatus_(s) +
        '<h1>실습생 출근부</h1><div class="info">□ ' +
        info +
        '</div><table class="attendance">' +
        paperColumns_([48, 54, 63, 59, 59, 79, 119]) +
        "<thead><tr><th>월 일</th><th>출근시간</th><th>퇴근시간</th><th>실습생확인</th><th>실습<br>지도자확인</th><th>지각, 조퇴,<br>결근여부</th><th>사유</th></tr></thead><tbody>" +
        body +
        "</tbody></table>",
    );
  }
  return pages;
}
function dailyPaper_(s) {
  const [signed, confirmed, date, school, name] = s.table.map((row, i) =>
    i < 2 ? paperStamp_(row[1]) : paperText_(row[1]),
  );
  const plans = s.grid.slice(1);
  const count = Math.max(7, plans.length);
  const rows = Array.from(
    { length: count },
    (_, i) =>
      '<tr class="slot"><td colspan="2">' +
      paperText_(plans[i]?.[0]) +
      '</td><td colspan="5">' +
      paperText_(plans[i]?.[1]) +
      "</td></tr>",
  ).join("");
  const opinions = s.body
    .slice(2, 5)
    .filter((x) => x[1])
    .map(([k, v]) => k + " : " + v)
    .join("\n");
  const narratives = [
    ["실습<br>세부내용", s.body[0][1], 149],
    [
      "실습생 의견<br>(배운 점,<br>의문사항,<br>건의 등<br>포함)",
      opinions,
      168,
    ],
    ["실습지도자<br>의견", s.body[5][1], 101],
  ];
  // Long answers flow outside a single oversized table cell on continuation sheets.
  const extra = [];
  const content = narratives
    .map(([label, value, height]) => {
      const long =
        value && (value.length > 950 || value.split("\n").length > 23);
      if (long)
        extra.push(
          "<h2>" +
            label.replace(/<br>/g, " ") +
            '</h2><div class="answer">' +
            paperText_(value) +
            "</div>",
        );
      return (
        "<tr><th>" +
        label +
        '</th><td colspan="7" class="written" style="height:' +
        height +
        'pt">' +
        (long ? "별지 참조" : paperText_(value)) +
        "</td></tr>"
      );
    })
    .join("");
  const page =
    paperStatus_(s) +
    '<table class="journal">' +
    paperColumns_([64, 76, 39, 107, 19, 46, 25, 71]) +
    '<tr><th colspan="4" rowspan="2" class="title">실습일지</th><th rowspan="3">결<br>재</th><th colspan="2">실습생</th><th>실습지도자</th></tr>' +
    '<tr><td colspan="2" rowspan="2" class="stamp">' +
    signed +
    '</td><td rowspan="2" class="stamp">' +
    confirmed +
    "</td></tr>" +
    '<tr><th>실습일</th><td colspan="3">' +
    date +
    "</td></tr>" +
    '<tr><th>실습생</th><th>학교/학과/학년</th><td colspan="2">' +
    school +
    '</td><th colspan="2">성명</th><td colspan="2">' +
    name +
    "</td></tr>" +
    '<tr><th rowspan="' +
    (count + 1) +
    '">실습<br>일과표</th><th colspan="2">시간</th><th colspan="5">계획일정</th></tr>' +
    rows +
    content +
    "</table>";
  return extra.length
    ? [
        page,
        paperStatus_(s) +
          "<h1>실습일지 별지</h1>" +
          date +
          "　" +
          name +
          extra.join(""),
      ]
    : [page];
}
function visitPaper_(s) {
  const fields = hwpTemplate_(s.template).fields;
  const value = (i) => paperText_(s.table[i][1]);
  const items = fields
    .slice(5)
    .map(
      (f, i) =>
        `<div class="item depth${f.level}"><div class="question">${paperText_(f.label)}</div>${f.input ? '<div class="answer">' + paperText_(s.body[i][1]) + "</div>" : ""}</div>`,
    )
    .join("");
  return (
    paperStatus_(s) +
    `<div class="visit"><h1>기관방문 분석 보고서</h1>
 <table>${paperColumns_([124, 59, 91, 2, 56, 54, 39, 59, 1, 94])}
 <tr><th>실습생명</th><td colspan="2">${value(0)}</td><th colspan="3">방문기관명</th><td colspan="4">${value(1)}</td></tr>
 <tr><th>기관주소</th><td colspan="9">${value(2)}</td></tr>
 <tr><th>기관소개자</th><th>소속</th><td colspan="2">${value(3)}</td><th>직책</th><td colspan="2">${value(4)}</td><th colspan="2">이름</th><td>${value(5)}</td></tr>
 </table>${items}</div>`
  );
}
function assessmentPaper_(s) {
  const t = hwpTemplate_(s.template),
    agency = t.kind === "AgencyReports";
  const pair = (i) =>
    "<th>" +
    paperText_(s.table[i][0]) +
    "</th><td>" +
    paperText_(s.table[i][1]) +
    "</td>";
  const head = "<tr>" + pair(0) + pair(1) + "</tr>";
  const other = agency
    ? '<tr><th>기관주소</th><td colspan="3">' +
      paperText_(s.table[2][1]) +
      "　(전화: " +
      paperText_(s.table[3][1]) +
      ")</td></tr>" +
      '<tr><th>기관소개자</th><td colspan="3">' +
      paperText_(s.body[0][1]) +
      "　(부서: " +
      paperText_(s.body[1][1]) +
      "　직책: " +
      paperText_(s.body[2][1]) +
      ")</td></tr>"
    : "<tr>" + pair(2) + pair(3) + "</tr><tr>" + pair(4) + pair(5) + "</tr>";
  const items = t.fields
    .slice(agency ? 3 : 1)
    .map((f) => {
      const answer = s.body[agency ? f.index : f.index - 1][1];
      return (
        '<div class="item depth' +
        f.level +
        '"><div class="question">' +
        paperText_(f.label) +
        "</div>" +
        (f.input
          ? '<div class="answer">' + paperText_(answer) + "</div>"
          : "") +
        "</div>"
      );
    })
    .join("");
  return (
    paperStatus_(s) +
    "<h1>" +
    paperText_(t.title) +
    "</h1>" +
    (t.note ? '<div class="note">' + paperText_(t.note) + "</div>" : "") +
    '<table class="meta ' +
    t.kind +
    '">' +
    paperColumns_(agency ? [86, 143, 96, 143] : [83, 135, 106, 141]) +
    head +
    other +
    "</table>" +
    '<div class="' +
    t.kind +
    '">' +
    items +
    "</div><footer>" +
    s.table
      .slice(-2)
      .map(([label, value]) => label + " · " + paperText_(value))
      .join("　") +
    "</footer>"
  );
}
function paperHtml_(data) {
  const pages = [];
  if (data.all)
    pages.push(
      "<h1>실습기록철</h1><center>" +
        paperText_(data.name) +
        (data.incomplete.length
          ? "<p>미완료 " + paperText_(data.incomplete.join(", ")) + "</p>"
          : "") +
        "</center>",
    );
  for (const s of data.sections) {
    switch (s.template.kind) {
      case "Attendance":
        pages.push(...attendancePaper_(s));
        break;
      case "DailyLogs":
        pages.push(...dailyPaper_(s));
        if (s.photos?.length)
          pages.push(
            paperStatus_(s) +
              "<h1>실습 활동 사진</h1><center>" +
              paperText_(s.table[2][1]) +
              " · " +
              paperText_(s.table[4][1]) +
              s.photos
                .map(
                  (id) =>
                    `<p><img alt="실습 활동 사진" style="max-width:100%;max-height:${s.photos.length === 2 ? 90 : 190}mm" src="${photoUrl_(id)}"></p>`,
                )
                .join("") +
              "</center>",
          );
        break;
      case "VisitReports":
        pages.push(visitPaper_(s));
        break;
      default:
        pages.push(assessmentPaper_(s));
    }
  }
  return (
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  @page{size:A4;margin:30mm 20mm 20mm}
  body{font:12pt/1.5 "한컴 고딕","Noto Sans CJK KR","Malgun Gothic",sans-serif;color:#111;margin:0}
  .paper{page-break-before:always;overflow-wrap:anywhere;word-wrap:break-word}
  .paper:first-child{page-break-before:auto}
  h1,.title{font-size:20pt;line-height:1.25;text-align:center;font-weight:bold}
  h1{margin:0 0 26pt} h2{font-size:12pt;page-break-after:avoid}
  table{width:100%;border-collapse:collapse;table-layout:fixed;margin:auto;text-align:center;font-size:10pt}
  th,td{border:.6pt solid #222;padding:1pt 2pt;word-break:break-all;vertical-align:middle}
  th{background:#fff4fb; font-weight:500;word-break:keep-all}
  tr{page-break-inside:avoid}thead{display:table-header-group}
  .stamp{font-size:6.6pt;line-height:1.05;word-break:normal;overflow-wrap:anywhere}
  .info,.note{font-size:10.5pt;margin-bottom:3pt}
  .attendance th{height:41pt;font-size:11pt;line-height:1.25}.attendance td{height:23pt}
  .journal{width:92.8%;margin:3pt auto 0 0}
  .journal th,.journal td{box-sizing:border-box;padding:1pt;line-height:1.22}
  .journal th{font-size:10pt;font-weight:500}
  .journal tr:first-child{height:18pt}
  .journal tr:nth-child(2){height:23pt}
  .journal tr:nth-child(3),.journal tr:nth-child(4){height:24pt}
  .journal tr:nth-child(5){height:21pt}
  .journal tr:nth-child(3) th,.journal tr:nth-child(4) th:first-child,.journal tr:nth-child(n+5) th{font-size:11pt}
  .journal tr:nth-child(n+5) th:first-child{line-height:1.9}
  .journal .title{font-size:20pt;height:41pt;font-weight:bold}
  .journal tr:nth-child(4) td{font-size:9pt;word-break:keep-all}
  .journal .slot td{height:21.25pt}
  .journal .written{text-align:left;vertical-align:top;padding:4pt;line-height:1.6;word-break:normal}
  .meta{width:97%;margin-bottom:18pt}.meta.MidEvaluations{width:84%}.meta td{height:17pt}.meta td,.meta th{line-height:1.22}
  .item{margin-top:9pt}.depth1,.depth2{margin:2pt 0 0 14pt;font-size:10.5pt}.depth2{margin-left:29pt}
  .question{page-break-after:avoid}.answer{white-space:pre-wrap;orphans:2;widows:2;line-height:1.6;overflow-wrap:anywhere}
  .MidEvaluations .answer{min-height:34pt}.FinalEvaluations .answer{min-height:35pt}.AgencyReports .item{line-height:1.25}.AgencyReports .answer{font-size:10pt;line-height:1.2}.AgencyReports .depth1{margin-top:1pt}
  footer,.draft{font-size:8pt;text-align:right;color:#555;margin:4pt 0}.draft{line-height:10pt}
  .visit{font-size:12pt;line-height:1.45}.visit h1{font-weight:500;letter-spacing:2pt;margin-bottom:12pt}
  .visit table{margin-bottom:28pt}.visit th{background:#d3d3d3;font-weight:bold}.visit td,.visit th{height:22pt;padding:1pt}
  .visit .item{margin-top:14pt}.visit .depth0 .question{font-weight:bold}.visit .depth1{font-size:12pt;margin-left:12pt}
  .visit .answer{min-height:34pt;overflow-wrap:anywhere}.visit .depth1 .answer{min-height:26pt}
  @media screen{body{background:#eef1f5}.paper{background:#fff;min-width:150mm;max-width:170mm;margin:12px auto;padding:22px}}
  @media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style></head><body>` +
    pages.map((x) => '<div class="paper">' + x + "</div>").join("") +
    "</body></html>"
  );
}

// Only the authenticated student's own unsent form can override the preview.
// The database snapshot is discarded, and nothing is sent to Drive.
function previewPaper(token, p) {
  return locked_(() => {
    let d = read_();
    const u = auth_(d, token),
      e = get_(d.Enrollments, p.e);
    check_(
      allowed_(d, u, e) && (!e.closed || u.role !== "STUDENT" || e.download),
    );
    const c = get_(d.Cohorts, e.cohort);

    if (p.kind === "Attendance") return paperHtml_(printData_(d, u, p, true));
    check_(kinds_().includes(p.kind));
    let r;
    if (p.answers) {
      check_(u.role === "STUDENT" && !e.closed && c.active);
      d = {
        ...d,
        [p.kind]: d[p.kind].map((x) => ({ ...x })),
        DailyLogSchedules: d.DailyLogSchedules.slice(),
      };
      r = form_(d, u, e, c, { ...p, action: "draft" }, now_());
      r.header = header_(d, e);
      r.signed = null;
    } else {
      r = get_(d[p.kind], p.id);
      check_(r.e === e.id);
    }
    return paperHtml_(
      printData_(d, u, { kind: p.kind, e: e.id, id: r.id }, true),
    );
  });
}
