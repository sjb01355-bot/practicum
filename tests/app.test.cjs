const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  vm = require("node:vm");
const app = "app/",
  read = (f) => fs.readFileSync(app + f, "utf8");
const cache = new Map();
let mail;
const context = vm.createContext({
  Utilities: {
    getUuid: require("node:crypto").randomUUID,
    formatDate: () => at,
    base64Decode: (s) => Int8Array.from(Buffer.from(s, "base64")),
    base64Encode: (bytes) => Buffer.from(bytes).toString("base64"),
    newBlob: (bytes) => Buffer.from(bytes),
  },
  DriveApp: { getFileById: () => ({ moveTo() {} }), getFolderById: () => ({}) },
  DocumentApp: {
    ParagraphHeading: {},
    create: () => ({
      getBody: () => ({ appendParagraph: () => ({ setHeading() {} }) }),
      getId: () => 1,
      saveAndClose() {},
    }),
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => "" }) },
  CacheService: {
    getScriptCache: () => ({
      get: (k) => cache.get(k),
      put: (k, v) => cache.set(k, v),
      remove: (k) => cache.delete(k),
    }),
  },
  MailApp: { sendEmail: (to, subject, msg) => (mail = msg) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
});
vm.runInContext(
  fs
    .readdirSync(app)
    .filter((f) => f.endsWith(".gs"))
    .map(read)
    .join("\n"),
  context,
);
const { tables_, dispatch_, add_, seed_, dashboard_, printData_ } = context;
const originalRead = context.read_;
const at = "2027-07-01 09:00:00",
  date = at.slice(0, 10);
function fixture() {
  const d = Object.fromEntries(tables_().map((n) => [n, []]));
  const admin = add_(d.Users, {
    name: "관리",
    role: "ADMIN",
    active: true,
    email: "admin@example.org",
  });
  const run = (user, p, t = at) => dispatch_(d, user, p, t);
  add_(d.Settings, { name: "센터", address: "주소", phone: "번호" });
  const type = run(admin, { action: "type", name: "사회복지현장실습" });
  const cohort = run(admin, {
    action: "cohort",
    type: type.id,
    name: "여름",
    start: date,
    end: "2027-07-31",
    from: "09:00",
    to: "18:00",
    rest: 60,
    target: 8,
    active: true,
    supervisor: "선생님",
    manager: "담당자",
  });
  const user = (name, role) =>
    run(admin, {
      action: "account",
      role,
      name,
      email: name + "@example.org",
      cohort: cohort.id,
      no: name,
      phone: "번호",
      school: "대학교",
      grade: "학년",
      department: "복지",
      emergency: "긴급",
      professor: "교수",
    });
  const staff = user("staff", "STAFF"),
    staff2 = user("other", "STAFF");
  for (const s of [staff, staff2])
    run(admin, { action: "scope", user: s.id, cohort: cohort.id });
  const e = user("a", "STUDENT"),
    b = user("b", "STUDENT"),
    a = d.Users.find((x) => x.id === e.user);
  run(admin, {
    action: "schedule",
    cohort: cohort.id,
    date,
    from: "09:00",
    to: "18:00",
    activity: "교육",
    note: "",
    place: "",
    staff: "",
    team: "",
  });
  const send = (u, action, p = {}, t) =>
    run(u, { action, date, e: e.id, ...p }, t);
  const log = {
    kind: "DailyLogs",
    rev: 0,
    answers: { 0: "<img src=x>", 1: "=SUM(A1)" },
    rows: [{ time: "09:00–18:00", plan: "교육" }],
  };
  return { a, b, e, staff, staff2, d, admin, send, run, log, type, cohort };
}
test("23 sheets and idempotent field definitions, second type preserves old records", () => {
  const { d, type, run, admin, e } = fixture();
  assert.equal(tables_().length, 23);
  seed_(d, type);
  assert.equal(d.FormTemplates.length, 6);
  assert.deepEqual(
    Array.from(
      d.FormTemplates,
      (t) => d.FormFields.filter((f) => f.template === t.id && f.input).length,
    ),
    [0, 4, 19, 9, 30, 13],
  );
  run(admin, { action: "type", name: "평생교육사 실습" });
  assert.equal(d.FormTemplates.length, 12);
  assert.equal(d.Enrollments[0].id, e.id);
});
test("student isolation and revoked staff permissions", () => {
  const { d, a, b, admin, staff, run, send } = fixture();
  assert.throws(() => dashboard_(d, a, b.id));
  assert.throws(() => send(a, "in", { e: b.id }));
  assert.throws(() => printData_(d, a, { e: b.id, kind: "Attendance" }));
  assert.throws(() => run(a, { action: "backup" }));
  const scope = d.UserScopes[0];
  run(admin, { action: "scope", ...scope });
  assert.throws(() => send(staff, "absent", { reason: "결석" }));
  assert.equal(dashboard_(d, staff).students.length, 0);
});
test("server time, duplicates, 480 minutes, correction audit, confirmation", () => {
  const { a, d, staff, send, e } = fixture();
  const r = send(a, "in");
  assert.throws(() => send(a, "in"));
  assert.throws(() => send(a, "out", { rev: 1 }));
  send(a, "out", { rev: 1 }, date + " 18:00:00");
  assert.equal(r.minutes, 480);
  assert.throws(() => send(a, "out", { rev: 2 }));
  assert.equal(context.summary_(d, e, date).pending, 480);
  send(a, "correct", {
    rev: 2,
    from: "09:15",
    to: "18:00",
    rest: 60,
    reason: "정정",
  });
  const q = d.AttendanceRequests[0];
  assert.equal(r.from, "09:00");
  assert.throws(() => send(a, "accept", { rev: 3, request: q.id }));
  send(staff, "accept", { rev: 3, request: q.id });
  assert.equal(q.before.from, "09:00");
  assert.equal(r.originalIn, at);
  assert.equal(q.by.id, staff.id);
  send(staff, "confirm", { rev: 4 });
  assert.equal(context.summary_(d, e, date).done, 465);
});
test("draft restore, submission lock, revision and staff race", () => {
  const { a, d, e, staff, staff2, admin, send, log } = fixture();
  const r = send(a, "draft", log);
  assert.throws(() => send(a, "draft", log));
  assert.equal(d.DailyLogs.length, 1);
  d.Schedules[0].activity = "변경";
  assert.equal(dashboard_(d, a, e.id).forms[0].rows[0].plan, "교육");
  const act = (u, action, reason = "사유") =>
    send(u, action, { ...log, rev: r.rev, reason });
  act(a, "submit");
  assert.throws(() => act(a, "draft"));
  assert.throws(() => act(a, "comment"));
  act(staff, "revise");
  act(a, "draft");
  act(a, "submit");
  assert.equal(r.status, "RESUBMITTED");
  act(staff, "comment");
  act(staff2, "comment");
  const rev = r.rev;
  act(staff2, "approve");
  assert.throws(() => send(staff, "approve", { ...log, rev }));
  assert.equal(r.confirmed.id, staff2.id);
  assert.equal(r.confirmed.at, at);
  const pdf = printData_(d, a, { e: e.id, kind: "DailyLogs" });
  assert.equal(pdf.sections[0].grid[1][1], "교육");
  assert.throws(() => act(staff, "unlock"));
  act(admin, "unlock");
  assert.throws(() => printData_(d, a, { e: e.id, kind: "DailyLogs" }));
});
test("six print sections, narrative fields, completion and restricted closure", () => {
  const { a, d, e, staff, admin, send, log } = fixture();
  send(a, "in");
  send(a, "out", { rev: 1 }, date + " 18:00:00");
  send(staff, "confirm", { rev: 2 });
  for (const t of d.FormTemplates.slice(1)) {
    const answers = Object.fromEntries(
      d.FormFields.filter((f) => f.template === t.id && f.input).map((f) => [
        f.index,
        f.label === "실습평가일"
          ? date
          : t.kind === "VisitReports" && f.index < 5
            ? "방문기관 정보"
            : "문단".repeat(1000),
      ]),
    );
    const r = send(a, "submit", { ...log, kind: t.kind, answers });
    send(staff, "approve", { kind: t.kind, rev: r.rev });
  }
  const result = printData_(d, a, { kind: "all", e: e.id });
  assert.equal(result.sections.length, 6);
  for (const section of result.sections.slice(1)) {
    const json = JSON.stringify([section.body, section.table]);
    for (const f of section.template.fields)
      assert.ok(json.includes(f.label), f.label);
  }
  assert.equal(context.summary_(d, e, date).missing.length, 0);
  send(admin, "close", { rev: 1, view: false });
  assert.throws(() => dashboard_(d, a, e.id));
});
const html = read("Index.html").replace(
  /<\?!= include_\('(\w+)'\) \?>/g,
  (_, n) => read(n + ".html"),
);
test("client scripts parse as one page", () =>
  new vm.Script(
    [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((x) => x[1])
      .join("\n"),
  ));
if (process.env.DOM_TEST)
  test("student and admin DOM workflows", async () => {
    const { JSDOM } = require("jsdom");
    const { d, a, admin, staff, send, log } = fixture();
    send(a, "draft", log);
    const dom = new JSDOM(html, { runScripts: "dangerously" });
    const w = dom.window;
    w.mock = dashboard_(d, a);
    w.eval("rpc=async()=>window.mock; refresh()");
    await new Promise((r) => setImmediate(r));
    for (const page of [
      "홈",
      "일정",
      "출근부",
      "실습일지",
      "실습기관 분석 보고서",
      "기관방문 분석 보고서",
      "실습 중간평가서",
      "실습 종결평가서",
    ]) {
      w.eval(
        "page='" +
          page +
          "';kind=Object.keys(titles).find(k=>titles[k]===page)||kind;render()",
      );
      assert.equal(w.document.querySelector("h1#heading").textContent, page);
      assert.equal(
        w.document.querySelectorAll(
          "img:not(#journalImage):not(#journalImage2)",
        ).length,
        0,
      );
    }
    for (const u of [admin, staff]) {
      w.mock = dashboard_(d, u);
      await w.eval("refresh()");
      for (const name of u === admin
        ? ["현황", "관리", "홈", "일정"]
        : ["현황", "실습일지"])
        w.eval("page='" + name + "';render()");
    }
    dom.window.close();
  });
if (process.env.BROWSER_TEST)
  test("Chromium 375px and desktop: login, draft recovery, submission and approval", async (t) => {
    const browser = await require("playwright-core").chromium.launch({
      executablePath: process.env.CHROME || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const { d, a, staff, admin, e, send } = fixture();
    const page = await browser.newPage({
      viewport: { width: 375, height: 800 },
    });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("dialog", (dialog) => dialog.accept("검토 의견"));
    let actor = a,
      failDraft = false;
    let photo;
    const storePhoto = (_, blob) => {
      photo = blob;
      return blob ? "photo-file" : "";
    };
    await page.exposeFunction("mockRpc", (name, token, p) => {
      if (name === "journalPhoto")
        return "data:image/jpeg;base64," + photo.toString("base64");
      if (name === "studentLogin") return "token";
      if (name === "load") return dashboard_(d, actor, p);
      if (name === "previewPaper") {
        const snapshot = structuredClone(d);
        const r = context.form_(
          snapshot,
          actor,
          e,
          d.Cohorts[0],
          { ...p, action: "draft" },
          at,
        );
        return context.paperHtml_(
          printData_(
            snapshot,
            actor,
            { e: e.id, id: r.id, kind: p.kind },
            true,
          ),
        );
      }
      if (name === "change") {
        if (failDraft && p.action === "draft") throw new Error("저장 실패");
        const r = dispatch_(d, actor, p, at, storePhoto);
        return {
          id: r.id,
          rev: r.rev,
          status: r.status,
          photoId: r.photoId,
          photoId2: r.photoId2,
        };
      }
      return null;
    });
    await page.setContent(html);
    await page.evaluate(() => {
      rpc = window.mockRpc;
    });
    const click = async (s) => {
      await page.locator(s).first().click();
      await page.waitForFunction(() => !busy);
    };
    await page.fill("#sign [name=username]", "student");
    await page.fill("#sign [name=password]", "testing-password");
    await click("#sign button:not([type])");
    const checkWidth = async () =>
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        await page.evaluate(
          () => document.documentElement.scrollWidth + " " + innerWidth,
        ),
      );
    await checkWidth();
    await click("[data-a=in]");
    await page.evaluate(() => {
      day = "2026-12-15";
    });
    await click("[data-a=nav][data-id=실습일지]");
    await checkWidth();
    const picker = page.locator('[name="day"]');
    assert.equal(await picker.inputValue(), date);
    assert.equal(await picker.getAttribute("max"), e.end);
    await picker.fill("2027-07-02");
    await page.waitForFunction(() => !busy);
    await page.fill('[data-field="0"]', "둘째 날 기록");
    await picker.fill("2027-08-01");
    assert.equal(await picker.inputValue(), "2027-07-02");
    failDraft = true;
    await picker.fill(date);
    await page.waitForFunction(() => !busy);
    assert.equal(await picker.inputValue(), "2027-07-02");
    assert.equal(await page.inputValue('[data-field="0"]'), "둘째 날 기록");
    failDraft = false;
    await picker.fill(date);
    await page.waitForFunction(() => !busy);
    assert.equal(await picker.inputValue(), date);
    assert.equal(d.DailyLogs[0].date, "2027-07-02");
    assert.equal(d.DailyLogs[0].answers[0], "둘째 날 기록");
    const clocks = page.locator("#rows select");
    assert.deepEqual(await clocks.evaluateAll((xs) => xs.map((x) => x.value)), [
      "09",
      "00",
      "18",
      "00",
    ]);
    await clocks.nth(1).selectOption("07");
    await clocks.nth(2).selectOption("12");
    await click("[data-a=add]");
    await clocks.nth(4).selectOption("13");
    await clocks.nth(6).selectOption("18");
    await page.locator("#rows input").last().fill("오후 활동");
    await checkWidth();
    await page.fill('[data-field="0"]', "오늘의 세부 내용");
    await page.fill('[data-field="1"]', "배운 점");
    await page.waitForFunction(() =>
      document.querySelector("#saved").textContent.includes("완료"),
    );
    await click("[data-a=reload]");
    assert.equal(await page.inputValue('[data-field="0"]'), "오늘의 세부 내용");
    assert.deepEqual(await clocks.evaluateAll((xs) => xs.map((x) => x.value)), [
      "09",
      "07",
      "12",
      "00",
      "13",
      "00",
      "18",
      "00",
    ]);
    const file = {
      name: "activity.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    };
    await page.setInputFiles("#photoFile", file);
    await page.waitForSelector("#journalImage:visible");
    await page.setInputFiles("#photoFile2", file);
    await page.waitForSelector("#journalImage2:visible");
    await click("[data-a=preview]");
    const preview = page.frameLocator("#preview iframe");
    await preview.locator(".journal").waitFor();
    await preview.locator("img").nth(1).waitFor();
    assert.equal(photo, undefined);
    assert.equal(await preview.locator(".slot").count(), 7);
    assert.match(await preview.locator(".journal").innerText(), /09:07–12:00/);
    assert.match(
      await preview.locator(".journal").innerText(),
      /오늘의 세부 내용/,
    );
    await click("[data-a=dismiss]");
    await click("[data-a=draft]");
    assert.ok(photo.length > 100);
    await click("[data-a=reload]");
    await page.waitForSelector("#journalImage:visible");
    await page.waitForSelector("#journalImage2:visible");
    await click("[data-a=removePhoto]");
    assert.ok(await page.isVisible("#journalImage2"));
    await click("#removePhoto2 button");
    await click("[data-a=draft]");
    assert.equal(photo, null);
    await click("[data-a=submit]");
    assert.equal(d.DailyLogs.find((r) => r.date === date).status, "SUBMITTED");
    actor = staff;
    await click("[data-a=reload]");
    await page.fill("#supervision", "지도 의견");
    await click("[data-a=comment]");
    actor = admin;
    await click("[data-a=reload]");
    await click("[data-id=현황]");
    await click("[data-a=supervise]");
    await page.waitForFunction(
      () => document.activeElement.id === "supervision",
    );
    const note = "관찰이 구체적입니다.\n다음에는 목표도 기록해 주세요.";
    await page.fill("#supervision", note);
    await click("[data-a=approve]");
    assert.equal(await page.inputValue("#supervision"), note);
    await click("[data-a=comment]");
    assert.equal(d.Supervision.at(-1).body, note);
    assert.equal(d.Supervision.at(-1).author.id, admin.id);
    const printed = printData_(
      d,
      a,
      { e: e.id, kind: "DailyLogs" },
      true,
    ).sections.find((s) => s.body.at(-1)[1].includes(note));
    assert.ok(printed);
    assert.ok(["지도 의견\n" + note, note].includes(printed.body.at(-1)[1]));
    actor = staff;
    await click("[data-a=reload]");
    await click("[data-a=approve]");
    assert.equal(d.DailyLogs.find((r) => r.date === date).status, "APPROVED");
    actor = admin;
    await click("[data-a=reload]");
    await click("[data-id=관리]");
    await checkWidth();
    await click("details:has(> form[data-action=teams]) > summary");
    const teams = page.locator("form[data-action=teams]").first();
    assert.equal(await teams.locator("select[name^=leader]").count(), 6);
    await teams.locator("[name=leader0]").selectOption(staff.id);
    await teams
      .locator("[name=member_" + e.id + "]")
      .selectOption("기획지원팀");
    await click("form[data-action=teams] button");
    assert.equal(e.team, "기획지원팀");
    await checkWidth();
    await page.setViewportSize({ width: 1280, height: 900 });
    await click("[data-id=현황]");
    await checkWidth();
    assert.deepEqual(errors, []);
  });
test("schedule window, invalid dates, staff scope and exceptional closure", () => {
  const { a, d, e, staff, admin, send, run, log } = fixture();
  run(admin, {
    action: "window",
    kind: "DailyLogs",
    cohort: e.cohort,
    start: "2027-07-03",
    end: "2027-07-04",
  });
  assert.throws(() => send(a, "draft", log));
  assert.throws(() => context.date_("2027-02-29"));
  assert.throws(() => send(staff, "close", { rev: 1, reason: "불가" }));
  assert.throws(() => send(admin, "close", { rev: 1 }));
  send(admin, "close", {
    rev: 1,
    reason: "증빙 별도 확인",
    view: true,
    download: false,
  });
  assert.throws(() => send(a, "in"));
  assert.throws(() => printData_(d, a, { e: e.id, kind: "all" }));
  assert.equal(dashboard_(d, a, e.id).e.exception, "증빙 별도 확인");
});
test("Sheets batch model, append/update and long Korean text round trip", () => {
  const tables = context.tables_(),
    store = tables.map(() => []);
  context.prop_ = (k) =>
    k === "SHEETS"
      ? JSON.stringify(Object.fromEntries(tables.map((n, i) => [n, i])))
      : "db";
  context.Sheets = {
    Spreadsheets: {
      Values: {
        batchGet: () => ({ valueRanges: store.map((values) => ({ values })) }),
      },
      batchUpdate: ({ requests }) => {
        for (const r of requests) {
          const x = r.appendCells || r.updateCells;
          const cells = x.rows[0].values.map(
            (v) => v.userEnteredValue.stringValue,
          );
          if (r.appendCells) store[x.sheetId].push(cells);
          else store[x.range.sheetId][x.range.startRowIndex - 1] = cells;
        }
      },
    },
  };
  context.read_ = originalRead;
  const body = "=1+1" + "한글😃".repeat(30000);
  context.tx_((d) => add_(d.DailyLogs, { body }));
  assert.equal(context.read_().DailyLogs[0].body, body);
  context.tx_((d) =>
    context.update_(d.DailyLogs[0], { rev: 1 }, { body: "수정" }),
  );
  assert.equal(context.read_().DailyLogs[0].body, "수정");
  assert.equal(context.read_().DailyLogs.length, 1);
});
test("setupSystem twice retains user, registration and template identifiers", () => {
  const sheets = new Map(),
    props = new Map([["OWNER_EMAIL", "owner@example.org"]]);
  const make = (name) => {
    const id = sheets.size;
    const s = {
      getSheetId: () => id,
      getLastRow: () => (s.header ? 1 : 0),
      appendRow: (row) => (s.header = row),
      getRange: () => ({ getValue: () => s.header[0] }),
      setName: (n) => {
        sheets.delete(name);
        sheets.set(n, s);
      },
    };
    sheets.set(name, s);
    return s;
  };
  const book = {
    setSpreadsheetTimeZone() {},
    getSheets: () => Array.from(sheets.values()),
    getId: () => "TEST",
    getSheetByName: (n) => sheets.get(n),
    insertSheet: make,
  };
  const user = () => ({ getEmail: () => props.get("OWNER_EMAIL") });
  context.Session = { getActiveUser: user, getEffectiveUser: user };
  context.PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => props.get(k),
      setProperty: (k, v) => props.set(k, v),
    }),
  };
  context.prop_ = (k) => props.get(k);
  context.SpreadsheetApp = {
    create: () => {
      make("Sheet1");
      return book;
    },
    openById: () => book,
    flush() {},
  };
  context.DriveApp.createFolder = () => ({ getId: () => "root" });
  context.DriveApp.getFileById = () => ({
    moveTo() {},
    getName: () => "template",
  });
  const store = context.tables_().map(() => []);
  context.Sheets = {
    Spreadsheets: {
      Values: {
        batchGet: () => ({ valueRanges: store.map((values) => ({ values })) }),
      },
      batchUpdate: ({ requests }) => {
        for (const { appendCells: x } of requests)
          store[x.sheetId].push(
            x.rows[0].values.map((v) => v.userEnteredValue.stringValue),
          );
      },
    },
  };
  context.read_ = originalRead;
  context.setupSystem();
  props.set("TEST_DB_ID", "TEST");
  context.createTestData();
  const before = JSON.stringify(context.read_());
  context.setupSystem();
  assert.equal(sheets.size, 23);
  assert.equal(context.read_().Enrollments.length, 1);
  assert.equal(JSON.stringify(context.read_()), before);
});

function authFixture() {
  const f = fixture(),
    { admin, d } = f;
  const props = new Map([["OWNER_EMAIL", admin.email]]);
  const user = () => ({ getEmail: () => admin.email });
  const api = vm.createContext({
    Utilities: context.Utilities,
    LockService: context.LockService,
    CacheService: context.CacheService,
    Session: {
      getActiveUser: user,
      getEffectiveUser: user,
      getTemporaryActiveUserKey: () => admin.id,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => props.get(k) || null,
        setProperty: (k, v) => props.set(k, v),
        deleteProperty: (k) => props.delete(k),
      }),
    },
    MailApp: {
      sendEmail() {
        throw Error("unexpected email");
      },
    },
  });
  vm.runInContext(fs.readFileSync("deploy/Code.gs", "utf8"), api);
  api.read_ = () => d;
  api.save_ = () => {};
  return { ...f, api, props };
}
test("staff and admin cannot use OTP, stale session or Workspace login", () => {
  const { api, d, staff, admin } = authFixture();
  assert.equal(api.workspaceLogin, undefined);
  for (const u of [staff, admin]) {
    assert.equal(api.requestCode, undefined);
    assert.equal(api.login, undefined);
    assert.throws(() => api.studentLogin(u.name, "unknown-password"));
    cache.set("session:old", u.id + ":" + u.rev);
    assert.throws(() => api.auth_(d, "old"));
  }
});
test("owner activation, one-time setup, bcrypt, PIN lockout and session revocation", () => {
  const { api, props, admin, staff, a, d } = authFixture();
  api.prepareOwnerPin();
  const code = props.get("OWNER_ACTIVATION");
  const pin = "05382691";
  assert.throws(() => api.activatePin(code, "owner", "111111"));
  api.activatePin(code, "owner", pin);
  assert.throws(() => api.activatePin(code, "owner", pin));
  assert.equal(props.has("OWNER_ACTIVATION"), false);
  const token = api.pinLogin("OWNER", pin);
  assert.equal(api.auth_(d, token).id, admin.id);
  assert.throws(() => api.issuePin(token, a.id, a.rev));
  assert.throws(() => api.issuePin(token, staff.id, staff.rev));
  // Simulate a still-valid invitation issued before migration.
  const invite = api.issuePin_(d, admin, staff, staff.rev);
  assert.throws(() => api.activatePin(invite, "owner", pin));
  api.activatePin(invite, "worker", pin);
  const staffToken = api.pinLogin("worker", pin);
  assert.throws(() => api.issuePin(staffToken, admin.id, admin.rev));
  const key = "pin:" + staff.id;
  const rec = JSON.parse(props.get(key));
  assert.match(rec.hash, /^\$2b\$10\$/);
  assert.notEqual(rec.hash, JSON.parse(props.get("pin:" + admin.id)).hash);
  assert.ok(!JSON.stringify(api.load(token, "")).includes(rec.hash));
  assert.ok(!JSON.stringify(d).includes(pin));
  for (let i = 0; i < 5; i++)
    assert.throws(() => api.pinLogin("worker", "654987"));
  assert.throws(() => api.pinLogin("worker", pin));
  assert.ok(JSON.parse(props.get(key)).until > Date.now());
  api.setStaffPin(token, {
    id: staff.id,
    rev: staff.rev,
    loginId: "worker",
    pin: "258041",
  });
  assert.throws(() => api.auth_(d, staffToken));
  api.pinLogin("worker", "258041", "841295");
  assert.throws(() => api.pinLogin("worker", pin));
  const fresh = api.pinLogin("worker", "841295");
  staff.active = false;
  assert.throws(() => api.pinLogin("worker", "841295"));
  assert.throws(() => api.auth_(d, fresh));
});
if (process.env.BROWSER_TEST)
  test("mobile PIN registration and login using bundled server", async (t) => {
    const { api, props } = authFixture();
    api.prepareOwnerPin();
    const browser = await require("playwright-core").chromium.launch({
      executablePath: process.env.CHROME || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 375, height: 800 },
    });
    page.setDefaultTimeout(5000);
    await page.exposeFunction("mockRpc", (name, ...args) => api[name](...args));
    await page.setContent(html);
    await page.evaluate(() => {
      rpc = window.mockRpc;
    });
    await page.click("[data-a=staffLogin]");
    await page.click("#enrol summary");
    await page.fill("#pinSetup [name=code]", props.get("OWNER_ACTIVATION"));
    await page.fill("#pinSetup [name=loginId]", "manager");
    await page.fill("#pinSetup [name=pin]", "037492");
    await page.fill("#pinSetup [name=repeat]", "037492");
    await page.click("#pinSetup button");
    await page.waitForSelector("#pinSetup", { state: "hidden" });
    await page.fill("#pinSign [name=pin]", "037492");
    await page.click("#pinSubmit");
    await page.waitForSelector("#shell");
    assert.match(await page.textContent("#who"), /관리자/);
    await page.click("[data-id=관리]");
    const form = page.locator('form[data-action="staffPin"][data-id=""]');
    await page.getByText("슈퍼바이저(직원) 등록", { exact: true }).click();
    await form.locator("[name=name]").fill("팀장");
    await form.locator("[name=loginId]").fill("team01");
    for (const key of ["pin", "repeat"])
      await form.locator("[name=" + key + "]").fill("279481");
    await form.locator("button").click();
    await page.waitForFunction(
      () =>
        !busy &&
        document.querySelector("#notice").textContent.includes("team01"),
    );
    await page.click("[data-a=logout]");
    await page.click("[data-a=staffLogin]");
    await page.fill("#pinSign [name=loginId]", "team01");
    await page.fill("#pinSign [name=pin]", "279481");
    await page.click("#pinSubmit");
    await page.waitForSelector("#personalPin");
    assert.equal(await page.isVisible("#shell"), false);
    await page.fill("#personalPin [name=newPin]", "481925");
    await page.fill("#personalPin [name=repeat]", "481925");
    await page.click("#pinSubmit");
    await page.waitForSelector("#shell");
    assert.match(await page.textContent("#who"), /팀장/);
    assert.throws(() => api.pinLogin("team01", "279481"));
    assert.equal(typeof api.pinLogin("team01", "481925"), "string");
  });

test("employee emails are optional, student emails required", () => {
  const { d } = fixture();
  for (const role of ["STAFF", "STAFF", "ADMIN"])
    assert.equal(
      context.register_(d, { role, name: "담당자", email: "" }).email,
      "",
    );
  assert.throws(
    () => context.register_(d, { role: "STUDENT", name: "학생", email: "" }),
    /이메일|필수/,
  );
});

test("owner PIN entry point rejects other and unidentified callers", () => {
  const { api, props, admin } = authFixture();
  for (const email of ["other@example.org", ""]) {
    api.Session.getActiveUser = () => ({ getEmail: () => email });
    assert.throws(() => api.prepareOwnerPin(), /권한/);
    assert.equal(props.has("OWNER_ACTIVATION"), false);
    assert.equal(admin.rev, 1);
  }
});

test("HWP numbering, merged headers and immutable answer keys", () => {
  const { d, a, e, send, log } = fixture();
  const ts = dashboard_(d, a, e.id).templates;
  const labels = (k) => ts.find((t) => t.kind === k).fields.map((f) => f.label);
  assert.equal(labels("FinalEvaluations")[18], "(1) 시간 준수, 과제제출");
  assert.equal(
    labels("FinalEvaluations")[20],
    "2) 직원과의 관계(실습지도자, 타직원, 타 전문직 직원)",
  );
  assert.equal(labels("FinalEvaluations")[30], "2) 실습지도 자체에 대한 평가");
  assert.equal(labels("FinalEvaluations")[32], "(2) 대학 실습지도");
  assert.equal(
    labels("AgencyReports")[12],
    "(4) 기관의 대상층 및 주요사업에 대한 실습생의 평가",
  );
  for (const t of ts.slice(2)) {
    const answers = Object.fromEntries(
      t.fields
        .filter((x) => x.input)
        .map((f) => [
          f.index,
          f.label === "실습평가일" ? date : "응답-" + f.index + "!",
        ]),
    );
    const r = send(a, "draft", { ...log, kind: t.kind, answers });
    const data = printData_(d, a, { kind: t.kind, e: e.id, id: r.id }, true);
    const page = context.paperHtml_(data);
    for (const value of Object.values(answers))
      assert.ok(page.includes(value), value);
    if (t.kind === "AgencyReports")
      assert.match(page, /기관주소<\/th><td colspan="3">/);
    else assert.ok(page.includes(t.note));
    assert.ok(page.includes("미확인 · 초안"));
  }
});
test("HWP attendance paginates in groups of twenty without creating attendance", () => {
  const { a, d, e, send, staff } = fixture();
  send(a, "in");
  send(a, "out", { rev: 1 }, date + " 18:00:00");
  send(staff, "confirm", { rev: 2 });
  const data = printData_(d, a, { kind: "Attendance", e: e.id });
  const section = data.sections[0];
  assert.equal(context.attendancePaper_(section)[0].match(/<tr>/g).length, 21);
  for (let i = 2; i <= 21; i++)
    section.grid.push([
      "2027-07-" + String(i).padStart(2, "0"),
      "",
      "",
      "미확인",
      "미확인",
      "결근",
      "",
    ]);
  const pages = context.attendancePaper_(section);
  assert.equal(pages.length, 2);
  assert.ok(pages[1].includes("07/21") && !pages[1].includes("09:00"));
  assert.equal(d.Attendance.length, 1);
});
test("preview cannot cross enrollments, write a draft, disclose markup or grant PDF access", () => {
  const { api, d, a, e, b, log, send } = authFixture();
  a.approval = "APPROVED";
  a.passwordVersion = "test";
  const token = api.session_(a);
  const before = JSON.stringify(d);
  const html = api.previewPaper(token, { ...log, date, e: e.id });
  assert.ok(html.includes("&lt;img src=x&gt;"));
  assert.ok(!html.includes("<img"));
  assert.equal(JSON.stringify(d), before);
  assert.throws(() => api.previewPaper(token, { ...log, date, e: b.id }));
  assert.throws(() => api.previewPaper(token, { e: e.id, kind: "all" }));
  send(a, "draft", log);
  assert.throws(() =>
    api.pdf(token, { e: e.id, kind: "DailyLogs", preview: true }),
  );
});
test("legacy cohort layout preserved and large journal answers continue on a separate page", () => {
  const { d, a, admin, cohort, e, log, send } = fixture();
  const long = "가나다라".repeat(4900) + "마지막 문장";
  send(a, "draft", { ...log, answers: { 0: long } });
  const query = { kind: "DailyLogs", e: e.id };
  const data = printData_(d, admin, query);
  const pages = context.dailyPaper_(data.sections[0]);
  assert.equal(pages.length, 2);
  assert.match(pages[0], /별지 참조/);
  assert.ok(pages[1].includes(long));
  delete cohort.layout;
  assert.equal(printData_(d, admin, query).layout, "DOCS");
  assert.equal(d.DailyLogs[0].answers[0], long);
});

const signupData = {
  username: "example1",
  password: "testing-only-1234",
  name: "예시",
  email: "new@example.org",
  phone: "010-0000-0000",
  school: "학교",
  department: "학과",
  grade: "4",
  professor: "교수",
  emergency: "가상 연락처",
  consent: true,
};
test("self-registration, admin approval, disabled login, isolated transfer and restoration", () => {
  const { api, d, admin, staff, cohort } = authFixture();
  const owner = api.session_(admin);
  const initial = d.Enrollments.length;
  api.studentSignup({
    ...signupData,
    role: "ADMIN",
    active: true,
    cohort: cohort.id,
  });
  const u = d.Users.at(-1);
  assert.equal(u.role, "STUDENT");
  assert.equal(u.active, false);
  assert.equal(d.Enrollments.length, initial);
  assert.ok(!JSON.stringify(d).includes(signupData.password));
  assert.throws(() => api.studentSignup(signupData));
  const login = () =>
    api.studentLogin(signupData.username, signupData.password);
  assert.throws(login, /대기/);
  const approval = {
    action: "approveSignup",
    id: u.id,
    rev: u.rev,
    cohort: cohort.id,
  };
  assert.throws(() => api.change(api.session_(staff), approval));
  assert.throws(() => api.change(owner, { ...approval, action: "toggle" }));
  api.change(owner, { ...approval, action: "rejectSignup" });
  assert.throws(login, /반려/);
  assert.throws(() => api.change(owner, approval));
  api.change(owner, { ...approval, rev: u.rev });
  const token = login(),
    old = api.load(token, "").e;
  api.change(token, {
    action: "draft",
    kind: "DailyLogs",
    date,
    e: old.id,
    rev: 0,
    answers: { 0: "기존 기록" },
    rows: [],
  });
  const next = add_(d.Cohorts, { ...cohort, name: "새 기수", target: 1200 });
  const move = {
    action: "moveStudent",
    id: old.id,
    rev: old.rev,
    cohort: next.id,
  };
  assert.throws(() => api.change(api.session_(staff), move));
  api.change(owner, move);
  assert.throws(() => api.load(token, ""));
  const fresh = login(),
    current = api.load(fresh, "");
  assert.equal(current.e.cohort, next.id);
  assert.equal(current.e.target, 1200);
  assert.equal(current.forms.length, 0);
  assert.throws(() => api.load(fresh, old.id));
  assert.equal(api.load(owner, old.id).forms[0].answers[0], "기존 기록");
  api.change(owner, {
    action: "moveStudent",
    id: current.e.id,
    rev: current.e.rev,
    cohort: cohort.id,
  });
  assert.equal(api.load(login(), "").forms[0].answers[0], "기존 기록");
  api.change(owner, { action: "toggle", id: u.id, rev: u.rev });
  assert.throws(login);
});
test("legacy accounts require administrator reset, codes expire on use, login lockout", () => {
  const { api, a, admin, staff, e } = authFixture();
  assert.throws(() => api.issueStudentReset(api.session_(staff), a.id, a.rev));
  const code = api.issueStudentReset(api.session_(admin), a.id, a.rev);
  api.setStudentPassword(code, "legacy1", signupData.password);
  assert.throws(() =>
    api.setStudentPassword(code, "legacy1", signupData.password),
  );
  const token = api.studentLogin("legacy1", signupData.password);
  assert.equal(api.load(token, "").e.id, e.id);
  for (let i = 0; i < 5; i++)
    assert.throws(() => api.studentLogin("legacy1", "wrong-password"));
  assert.throws(() => api.studentLogin("legacy1", signupData.password));
});
if (process.env.BROWSER_TEST)
  test("student signup and approval from separate browser sessions", async (t) => {
    const { api, cohort, admin } = authFixture();
    const browser = await require("playwright-core").chromium.launch({
      executablePath: process.env.CHROME || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    async function open() {
      const p = await browser.newPage({
        viewport: { width: 375, height: 850 },
      });
      p.setDefaultTimeout(4500);
      p.on("dialog", (dialog) => dialog.accept());
      await p.exposeFunction("mockRpc", (name, ...args) => api[name](...args));
      await p.setContent(html);
      await p.evaluate(() => {
        rpc = window.mockRpc;
      });
      return p;
    }
    const page = await open();
    await page.click("[data-a=signup]");
    for (const [k, v] of Object.entries({
      ...signupData,
      repeat: signupData.password,
    }))
      if (k !== "consent") await page.fill("#studentJoin [name=" + k + "]", v);
    await page.check("[name=consent]");
    await page.click("#joinButton");
    await page.waitForSelector("#sign:visible");
    assert.match(await page.textContent("#joinResult"), /승인/);
    const boss = await open();
    await boss.evaluate(async (t) => {
      token = t;
      await refresh("");
    }, api.session_(admin));
    await boss.click("nav [data-id=관리]");
    await boss.selectOption("[data-action=approveSignup] select", cohort.id);
    await boss.click("[data-action=approveSignup] button:not([type])");
    await boss.waitForSelector("[data-action=approveSignup]", {
      state: "hidden",
    });
    await page.fill("#sign [name=password]", signupData.password);
    await page.click("#sign button:not([type])");
    await page.waitForSelector("#shell:visible");
    assert.match(await page.textContent("#who"), /실습생/);
  });

test("old cohort can export existing final evaluation using HWP without rewriting answers", () => {
  const { api, d, cohort, admin, e, a, send } = authFixture();
  delete cohort.layout;
  const r = send(a, "draft", {
    kind: "FinalEvaluations",
    rev: 0,
    answers: { 0: date, 1: "저장된 답변" },
  });
  const before = JSON.stringify(r);
  const request = { e: e.id, id: r.id, kind: r.kind, layout: "HWP1" };
  const data = api.printData_(d, admin, request);
  assert.equal(data.layout, "HWP1");
  const html = api.previewPaper(api.session_(admin), request);
  assert.match(html, /저장된 답변/);
  assert.match(html, /미확인 · 초안/);
  assert.match(html, /1\) 구체적이고 적절한 목표 설정 여부/);
  const table = html
    .split('<table class="meta FinalEvaluations">')[1]
    .split("</table>")[0];
  assert.equal((table.match(/<tr>/g) || []).length, 3);
  assert.equal((table.match(/<td>/g) || []).length, 6);
  assert.equal(api.paperHtml_(data), html);
  assert.equal(JSON.stringify(r), before);
  assert.equal(cohort.layout, undefined);
  assert.throws(() => api.printData_(d, a, request));
});
test("journal range validation allows partial drafts but rejects missing, invalid and reversed times at submission", () => {
  for (const time of [
    "09:00",
    "09:00–",
    "25:00–26:00",
    "12:00–11:59",
    "09:07–09:07",
    "09:60–10:01",
  ]) {
    const { a, send, log } = fixture();
    const rows = [{ time, plan: "활동" }];
    const r = send(a, "draft", { ...log, rows });
    assert.throws(
      () => send(a, "submit", { ...log, rows, rev: r.rev }),
      /일과표/,
    );
  }
});
test("journal photo files stay scoped to the journal and survive text-only edits", () => {
  const { api, d, a, e, b, staff, log } = authFixture();
  let actor = a,
    stored,
    trashed = false;
  api.auth_ = () => actor;
  api.DriveApp = {
    getFolderById: () => ({}),
    getFileById: (id) => {
      assert.equal(id, "server-id");
      return {
        getBlob: () => ({ getBytes: () => stored }),
        setTrashed: () => {
          trashed = true;
        },
      };
    },
  };
  api.folder_ = () => ({
    createFile: (blob) => {
      stored = blob;
      return { getId: () => "server-id" };
    },
  });
  const bytes = Buffer.from([255, 216, 255, ...Array(110).fill(1), 255, 217]);
  const photo = "data:image/jpeg;base64," + bytes.toString("base64");
  const p = { ...log, action: "draft", date, e: e.id };
  const r = api.change("", { ...p, photo });
  assert.equal(r.photoId, "server-id");
  assert.equal(api.journalPhoto("", r.id), photo);
  actor = d.Users.find((x) => x.id === b.user);
  assert.throws(() => api.journalPhoto("", r.id));
  actor = staff;
  assert.equal(api.journalPhoto("", r.id), photo);
  actor = a;
  const next = api.change("", { ...p, rev: r.rev });
  assert.equal(next.photoId, r.photoId);
  assert.equal(trashed, false);
  api.change("", { ...p, rev: next.rev, photo: "" });
  assert.equal(trashed, true);
  assert.throws(() => api.journalPhoto("", r.id));
  assert.throws(() => api.photoBlob_("arbitrary-file-id"));
});

test("adding a second photo to an existing journal preserves the first and allows independent removal", () => {
  const { api, d, a, e, log } = authFixture();
  api.auth_ = () => a;
  const files = new Map(),
    removed = [];
  api.DriveApp = {
    getFolderById: () => ({}),
    getFileById: (id) => ({
      getBlob: () => ({ getBytes: () => files.get(id) }),
      setTrashed: () => removed.push(id),
    }),
  };
  api.folder_ = () => ({
    createFile: (blob) => {
      const id = "file" + files.size;
      files.set(id, blob);
      return { getId: () => id };
    },
  });
  const photo = (n) =>
    "data:image/jpeg;base64," +
    Buffer.from([255, 216, 255, ...Array(110).fill(n), 255, 217]).toString(
      "base64",
    );
  const p = { ...log, action: "draft", date, e: e.id };
  const first = api.change("", { ...p, photo: photo(1) });
  const both = api.change("", { ...p, rev: first.rev, photo2: photo(2) });
  assert.equal(api.journalPhoto("", both.id), photo(1));
  assert.equal(api.journalPhoto("", both.id, 2), photo(2));
  assert.throws(() => api.journalPhoto("", both.id, 3));
  const only = api.change("", { ...p, rev: both.rev, photo: "" });
  assert.deepEqual(removed, [first.photoId]);
  assert.equal(api.journalPhoto("", only.id, 2), photo(2));
  assert.throws(() => api.journalPhoto("", only.id));
});
test("team assignments replace cohort access, including existing users and document permissions", () => {
  const { d, a, b, e, staff, staff2, admin, run, cohort, send, log } =
    fixture();
  const names = context.teamNames_();
  const p = {
    action: "teams",
    id: cohort.id,
    rev: cohort.rev,
    leader0: staff.id,
    leader1: staff2.id,
    leader2: "",
    leader3: "",
    leader4: "",
    leader5: "",
    ["member_" + e.id]: names[0],
    ["version_" + e.id]: e.rev,
    ["member_" + b.id]: names[1],
    ["version_" + b.id]: b.rev,
  };
  assert.throws(() => run(staff, p));
  assert.throws(() => run(admin, { ...p, leader0: a.id }));
  assert.throws(() => run(admin, { ...p, ["member_" + e.id]: "unknown" }));
  run(admin, p);
  assert.throws(() => run(admin, p));
  assert.equal(dashboard_(d, admin).students.length, 2);
  assert.equal(dashboard_(d, staff).students.length, 1);
  assert.equal(dashboard_(d, staff).e.id, e.id);
  assert.equal(dashboard_(d, staff2).e.id, b.id);
  assert.equal(dashboard_(d, a).header.supervisor, staff.name);
  assert.throws(() => dashboard_(d, staff, b.id));
  assert.throws(() => printData_(d, staff, { e: b.id, kind: "Attendance" }));
  assert.throws(() => send(staff2, "absent", { reason: "test" }));
  const row = send(a, "submit", log);
  assert.throws(() =>
    send(staff2, "comment", { ...log, rev: row.rev, reason: "test" }),
  );
  run(admin, {
    ...p,
    rev: cohort.rev,
    leader0: staff2.id,
    ["version_" + e.id]: e.rev,
    ["version_" + b.id]: b.rev,
    ["member_" + b.id]: "",
  });
  assert.equal(dashboard_(d, staff).students.length, 0);
  assert.equal(dashboard_(d, staff2).students.length, 1);
  assert.equal(dashboard_(d, staff2).e.id, e.id);
  assert.equal(dashboard_(d, a).header.supervisor, staff2.name);
  assert.equal(row.header.supervisor, staff.name);
  assert.throws(() =>
    send(staff, "comment", { ...log, rev: row.rev, reason: "test" }),
  );
  assert.throws(() =>
    run(admin, { action: "scope", user: staff.id, cohort: cohort.id }),
  );
});

test("staff PIN resets require admin and revoke existing access without an invitation", () => {
  const { api, d, admin, staff, props } = authFixture();
  const token = api.session_(admin),
    old = api.session_(staff);
  const p = { id: staff.id, rev: staff.rev, loginId: "worker", pin: "182495" };
  assert.throws(() => api.setStaffPin(old, p));
  assert.throws(() =>
    api.setStaffPin(token, { ...p, id: admin.id, rev: admin.rev }),
  );
  assert.throws(() => api.setStaffPin(token, { ...p, pin: "111111" }));
  api.setStaffPin(token, p);
  assert.throws(() => api.auth_(d, old));
  assert.ok(!props.has("invite:" + staff.id));
  assert.equal(api.pinLogin("worker", p.pin).mustChange, true);
  assert.throws(() => api.pinLogin("worker", p.pin, p.pin));
  assert.throws(() => api.setStaffPin(token, p));
  assert.ok(!JSON.stringify(d).includes(p.pin));
});

test("visit report separates host details and uses the HWP table and five knowledge questions", () => {
  const { d, a, e, send, staff } = fixture();
  const kind = "VisitReports";
  assert.ok(
    !context.summary_(d, e, date).missing.some((t) => t.includes("기관방문")),
  );
  const answers = Object.fromEntries(
    Array.from({ length: 14 }, (_, i) => [i, "응답" + i]),
  );
  answers[0] = "방문기관 <예시>";
  assert.throws(() => send(a, "submit", { kind, rev: 0, answers: {} }));
  const row = send(a, "submit", { kind, rev: 0, answers });
  send(staff, "approve", { kind, rev: row.rev });
  const data = printData_(d, a, { kind, e: e.id });
  const html = context.paperHtml_(data);
  assert.match(html, /방문기관 &lt;예시&gt;/);
  assert.match(html, /5\) 사회복지기관으로서 지역 내 타 기관들과의 연계/);
  assert.equal((html.match(/<tr>/g) || []).length, 3);
  assert.ok(!html.includes("실습평가일"));
  assert.ok(!html.includes(d.Settings[0].name));
  assert.equal(d.AgencyReports.length, 0);
});

test("visit report is optional until scheduled or submitted", () => {
  const { d, a, admin, e, run, send } = fixture(),
    kind = "VisitReports";
  const missing = () =>
    context.summary_(d, e, date).missing.some((t) => t.includes("기관방문"));
  send(a, "draft", { kind, answers: { 0: "예시 기관" }, rev: 0 });
  assert.equal(missing(), false);
  run(admin, {
    action: "window",
    kind,
    cohort: e.cohort,
    start: date,
    end: date,
  });
  assert.equal(missing(), true);
});
