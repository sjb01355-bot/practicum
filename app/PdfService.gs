function folder_(parent, name) {
  const list = parent.getFoldersByName(name);
  return list.hasNext() ? list.next() : parent.createFolder(name);
}
function mark_(s) {
  return s ? s.name + " " + s.at : "미확인";
}
function printData_(d, u, p, preview = false) {
  const e = get_(d.Enrollments, p.e),
    c = get_(d.Cohorts, e.cohort),
    student = u.role === "STUDENT";
  check_(allowed_(d, u, e) && (!student || !e.closed || e.download));
  const person = get_(d.Users, e.user),
    profile = get_(d.Students, e.student);
  const ts = templates_(d, c),
    all = p.kind === "all",
    sections = [];
  if (all || p.kind === "Attendance") {
    const att = d.Attendance.filter((a) => a.e === e.id).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const ok =
      att.length &&
      att.every((x) => x.status === "APPROVED") &&
      !d.AttendanceRequests.some((x) => x.e === e.id && x.status === "PENDING");
    check_(preview || !student || ok, "출근부 확인이 필요합니다.");
    sections.push({
      template: ts.find((t) => t.kind === "Attendance"),
      ok: !!ok,
      table: [
        ["성명", person.name],
        ["긴급연락처", profile.emergency],
        ["전자우편", person.email],
      ],
      grid: [
        [
          "월일",
          "출근시간",
          "퇴근시간",
          "실습생 확인",
          "실습지도자 확인",
          "지각, 조퇴, 결근 여부",
          "사유",
        ],
        ...att.map((a) => [
          a.date,
          a.from,
          a.to,
          mark_(a.signed),
          mark_(a.confirmed),
          [
            a.late ? "지각" : "",
            a.early ? "조퇴" : "",
            a.absent ? "결근" : "",
          ].join(" "),
          a.reason || "",
        ]),
      ],
      versions: att.map((x) => [x.id, x.rev]),
    });
  }
  for (const kind of kinds_()) {
    if (!all && p.kind !== kind) continue;
    const list = d[kind]
      .filter((r) => r.e === e.id && (all || !p.id || r.id === p.id))
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const r of list) {
      if (
        all &&
        kind === "VisitReports" &&
        r.status === "DRAFT" &&
        !d.SubmissionSettings.some(
          (w) => w.cohort === e.cohort && w.kind === kind,
        )
      )
        continue;
      const ok = r.status === "APPROVED";
      check_(preview || !student || ok, "최종 확인된 문서만 받을 수 있습니다.");
      const t = ts.find((x) => x.id === r.template),
        h = r.header || header_(d, e),
        log = kind === "DailyLogs",
        visit = kind === "VisitReports",
        agency = kind === "AgencyReports";
      const table = visit
        ? [
            ["실습생명", h.name],
            ...t.fields.slice(0, 5).map((f) => [f.label, r.answers[f.index]]),
          ]
        : log
          ? [
              ["실습생 결재", mark_(r.signed)],
              ["실습지도자 결재", mark_(r.confirmed)],
              ["실습일", r.date],
              ["학교/학과/학년", h.school],
              ["성명", h.name],
            ]
          : [
              ["실습생명", h.name],
              ["기관명", h.agency],
            ];
      if (agency)
        table.push(["기관주소", h.address], ["기관 전화번호", h.phone]);
      else if (!log && !visit)
        table.push(
          ["실습기간", h.period],
          ["실습지도자", h.supervisor],
          ["실습평가일", r.answers[0]],
          ["실습지도교수", h.professor],
        );
      const body = [];
      for (const f of t.fields) {
        if (visit ? f.index < 5 : !log && !agency && !f.index) continue;
        if (log && f.index === 1) body.push(["실습생 의견", ""]);
        body.push([
          "  ".repeat(f.level) + f.label,
          f.input ? r.answers[f.index] : "",
        ]);
      }
      if (log) {
        const notes = d.Supervision.filter((x) => x.log === r.id);
        body.push([
          "실습지도자 의견",
          (d.Settings[0].latest ? notes.slice(-1) : notes)
            .map((x) => x.body)
            .join("\n"),
        ]);
      } else
        table.push(
          ["실습생 확인", mark_(r.signed)],
          ["실습지도자 확인", mark_(r.confirmed)],
        );
      sections.push({
        photos: log ? [r.photoId, r.photoId2].filter(Boolean) : [],
        template: t,
        ok,
        table,
        body,
        grid: log
          ? [["시간", "계획일정"], ...rows_(d, r).map((x) => [x.time, x.plan])]
          : null,
        versions: [[r.id, r.rev]],
      });
    }
  }
  check_(sections.length, "출력할 문서가 없습니다.");
  const incomplete = all
    ? summary_(d, e, now_().slice(0, 10)).missing.filter(
        (x) => x !== "목표 시간",
      )
    : [];
  check_(
    !student || !incomplete.length,
    "기록철 미완료 " + incomplete.join(", "),
  );
  const title = all ? "최종실습기록철" : sections[0].template.title;
  return {
    sections,
    layout: p.layout === "HWP1" ? "HWP1" : c.layout || "DOCS",
    title,
    all,
    incomplete,
    name: person.name,
    path: [
      c.year + "년",
      get_(d.PracticeTypes, c.type).name,
      c.name + "_" + c.id,
      profile.no + "_" + person.name + "_" + e.id,
      {
        Attendance: "출근부",
        DailyLogs: "실습일지",
        AgencyReports: "기관분석보고서",
        VisitReports: "기관방문분석보고서",
        MidEvaluations: "중간평가서",
        FinalEvaluations: "종결평가서",
        all: "최종실습기록철",
      }[p.kind],
    ],
    file: e.id + "_" + title + "_" + id_() + ".pdf",
  };
}
function render_(data) {
  if (data.layout === "HWP1") {
    return HtmlService.createHtmlOutput(paperHtml_(data))
      .getAs(MimeType.PDF)
      .setName(data.file);
  }
  const doc = DocumentApp.create(data.file),
    temp = DriveApp.getFileById(doc.getId());
  try {
    const b = doc.getBody();
    b.setPageWidth(595).setPageHeight(842).setMarginLeft(35).setMarginRight(35);
    if (data.all) {
      b.appendParagraph("실습기록철").setHeading(
        DocumentApp.ParagraphHeading.TITLE,
      );
      b.appendParagraph(data.name);
      if (data.incomplete.length)
        b.appendParagraph("미완료 " + data.incomplete.join(", "));
    }
    data.sections.forEach((s, i) => {
      if (i || data.all) b.appendPageBreak();
      const source = DocumentApp.openById(s.template.file).getBody();
      for (let j = 0; j < source.getNumChildren(); j++) {
        const child = source.getChild(j);
        if (child.getType() === DocumentApp.ElementType.PARAGRAPH)
          b.appendParagraph(child.asParagraph().copy());
        else if (child.getType() === DocumentApp.ElementType.TABLE)
          b.appendTable(child.asTable().copy());
      }
      if (!s.ok) b.appendParagraph("미확인 · 초안");
      b.appendTable(s.table);
      if (s.grid) {
        if (s.body) b.appendParagraph("실습 일과표");
        b.appendTable(s.grid).editAsText().setFontSize(9);
      }
      for (const [label, value] of s.body || []) {
        b.appendParagraph(label).setHeading(
          DocumentApp.ParagraphHeading.HEADING3,
        );
        if (value) b.appendParagraph(value);
      }
      if (s.photos?.length) {
        b.appendPageBreak();
        b.appendParagraph(
          "실습 활동 사진 · " + s.table[2][1] + " · " + s.table[4][1],
        );
        for (const id of s.photos) {
          const image = b.appendImage(DriveApp.getFileById(id).getBlob());
          const w = image.getWidth(),
            h = image.getHeight(),
            scale = Math.min(
              1,
              440 / w,
              (s.photos.length === 2 ? 255 : 560) / h,
            );
          image
            .setWidth(Math.max(1, Math.round(w * scale)))
            .setHeight(Math.max(1, Math.round(h * scale)));
        }
      }
    });
    doc.saveAndClose();
    return temp.getAs(MimeType.PDF).setName(data.file);
  } finally {
    temp.setTrashed(true);
  }
}
function pdf(token, p) {
  const data = locked_(() => {
    const d = read_();
    return printData_(d, auth_(d, token), p);
  });
  const blob = render_(data);
  return tx_((d) => {
    const u = auth_(d, token),
      current = printData_(d, u, p);
    check_(
      current.layout === data.layout &&
        JSON.stringify(current.incomplete) ===
          JSON.stringify(data.incomplete) &&
        JSON.stringify(current.sections) === JSON.stringify(data.sections),
      "원본 변경으로 다시 출력하세요.",
    );
    const file = data.path.reduce(folder_, root_()).createFile(blob);
    const r = add_(d.Documents, {
      e: p.e,
      kind: p.kind,
      file: file.getId(),
      layout: data.layout,
      name: data.file,
      versions: data.sections.flatMap((s) => s.versions),
      by: stamp_(u, now_()),
    });
    audit_(d, u, { action: "pdf" }, r);
    return {
      name: data.file,
      bytes:
        p.archive && u.role === "ADMIN"
          ? ""
          : Utilities.base64Encode(blob.getBytes()),
    };
  });
}
