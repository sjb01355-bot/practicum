function owner_() {
  const email = Session.getActiveUser().getEmail().toLowerCase();
  check_(
    email &&
      email === prop_("OWNER_EMAIL") &&
      email === Session.getEffectiveUser().getEmail().toLowerCase(),
  );
  return email;
}
function setupDriveFolders() {
  owner_();
  return locked_(() => {
    if (!prop_("ROOT"))
      props_().setProperty(
        "ROOT",
        DriveApp.createFolder("실습 통합관리 시스템").getId(),
      );
  });
}
function setupSystem() {
  owner_();
  setupDriveFolders();
  locked_(() => {
    if (!prop_("DB")) {
      const book = SpreadsheetApp.create("실습 통합관리 DB");
      book.setSpreadsheetTimeZone("Asia/Seoul");
      book.getSheets()[0].setName("Settings");
      props_().setProperty("DB", book.getId());
    }
    schema_();
  });
  createInitialAdmin();
  setupDefaultForms();
  return verifySystem();
}
function previewSchemaChanges() {
  owner_();
  const b = SpreadsheetApp.openById(prop_("DB"));
  return tables_().filter((n) => !b.getSheetByName(n));
}
function schema_() {
  const b = SpreadsheetApp.openById(prop_("DB")),
    ids = {};
  for (const n of tables_()) {
    const s = b.getSheetByName(n) || b.insertSheet(n);
    if (!s.getLastRow()) s.appendRow(["id", "revision", "json"]);
    check_(s.getRange("A1").getValue() === "id", "시트 헤더 오류 " + n);
    ids[n] = s.getSheetId();
  }
  SpreadsheetApp.flush();
  props_().setProperty("SHEETS", JSON.stringify(ids));
}
function applySchemaChanges() {
  owner_();
  check_(
    prop_("APPROVE_SCHEMA") === JSON.stringify(previewSchemaChanges()),
    "변경 목록 승인 필요",
  );
  locked_(() => {
    backup_();
    schema_();
    props_().deleteProperty("APPROVE_SCHEMA");
  });
}
function createInitialAdmin() {
  const email = owner_();
  tx_((d) => {
    if (!d.Users.length)
      add_(d.Users, { email, name: "관리자", role: "ADMIN", active: true });
  });
}
function setupDefaultForms() {
  owner_();
  tx_((d) => {
    if (!d.Settings.length)
      add_(d.Settings, {
        name: "양주시장애인종합복지관",
        address: "",
        phone: "",
        latest: false,
      });
    if (!d.PracticeTypes.length)
      add_(d.PracticeTypes, { name: "사회복지현장실습", version: 1 });
    for (const t of d.PracticeTypes) seed_(d, t);
  });
}
function seed_(d, t) {
  for (const [kind, [title, fields]] of Object.entries(forms_())) {
    if (
      d.FormTemplates.some(
        (x) => x.type === t.id && x.version === t.version && x.kind === kind,
      )
    )
      continue;
    const doc = DocumentApp.create(title + " v" + t.version);
    doc
      .getBody()
      .appendParagraph(title)
      .setHeading(DocumentApp.ParagraphHeading.HEADING1);
    doc.saveAndClose();
    DriveApp.getFileById(doc.getId()).moveTo(root_());
    const f = add_(d.FormTemplates, {
      kind,
      title,
      type: t.id,
      version: t.version,
      file: doc.getId(),
    });
    fields.forEach(([level, label, input], index) =>
      add_(d.FormFields, { template: f.id, index, level, label, input }),
    );
  }
}
function verifySystem() {
  owner_();
  const d = read_();
  check_(d.Users.some((x) => x.active && x.role === "ADMIN"));
  for (const e of d.Enrollments) {
    get_(d.Cohorts, e.cohort);
    get_(d.Students, e.student);
    get_(d.Users, e.user);
  }
  for (const t of d.FormTemplates) DriveApp.getFileById(t.file).getName();
  const result = {
    sheets: tables_().length,
    templates: d.FormTemplates.length,
    db: prop_("DB"),
  };
  console.log(result);
  return result;
}
function root_() {
  return DriveApp.getFolderById(prop_("ROOT"));
}
function backup_() {
  return DriveApp.getFileById(prop_("DB"))
    .makeCopy("DB 백업 " + now_(), root_())
    .getId();
}
function backupDatabase() {
  owner_();
  return locked_(backup_);
}
