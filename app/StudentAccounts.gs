function studentId_(value) {
  const id = text_(value, 32).toLowerCase();
  check_(
    /^[a-z0-9][a-z0-9._-]{2,31}$/.test(id),
    "아이디는 영문 또는 숫자로 시작하고 영문, 숫자, 점, 밑줄, 하이픈으로 3~32자를 입력하세요.",
  );
  return id;
}
function passwordRecord_(password) {
  const bcrypt = bcrypt_();
  check_(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 72 &&
      password.trim() &&
      !bcrypt.truncates(password),
    "비밀번호는 10자 이상, UTF-8 72바이트 이내로 입력하세요.",
  );
  const salt = id_()
    .replace(/-/g, "")
    .match(/../g)
    .map((x) => parseInt(x, 16));
  return JSON.stringify({
    hash: bcrypt.hashSync(password, "$2b$10$" + bcrypt.encodeBase64(salt, 16)),
    failures: 0,
    until: 0,
  });
}
function studentSignup(p) {
  const username = studentId_(p.username),
    email = email_(p.email),
    name = text_(p.name, 50);
  const profile = {};
  for (const k of [
    "school",
    "department",
    "grade",
    "phone",
    "emergency",
    "professor",
  ])
    profile[k] = text_(p[k]);
  check_(p.consent === true, "개인정보 수집 및 이용에 동의해 주세요.");
  return tx_((d) => {
    check_(
      !d.Users.some((x) => x.username === username || x.email === email),
      "이미 신청했거나 사용 중인 아이디 또는 이메일입니다. 기존 계정은 관리자에게 문의하세요.",
    );
    const key = "join:" + Session.getTemporaryActiveUserKey(),
      cache = CacheService.getScriptCache();
    const recent = Number(cache.get(key) || 0);
    check_(recent < 5, "가입 요청이 많습니다. 15분 뒤 다시 시도하세요.");
    const record = passwordRecord_(p.password);
    cache.put(key, String(recent + 1), 900);
    const u = add_(d.Users, {
      name,
      email,
      username,
      role: "STUDENT",
      active: false,
      approval: "PENDING",
      requestedAt: now_(),
      passwordVersion: id_(),
    });
    let no;
    do {
      no = "S-" + id_().slice(0, 8).toUpperCase();
    } while (d.Students.some((x) => x.no === no));
    add_(d.Students, { ...profile, user: u.id, no });
    props_().setProperty("password:" + u.id, record);
    audit_(d, u, { action: "STUDENT_SIGNUP" }, u);
    return username;
  });
}
function studentLogin(username, password) {
  const key = studentId_(username),
    msg = "아이디와 비밀번호를 확인하세요. 5회 실패하면 15분간 제한됩니다.";
  check_(
    typeof password === "string" &&
      password.length <= 72 &&
      !bcrypt_().truncates(password),
    msg,
  );
  return locked_(() => {
    const d = read_(),
      u = d.Users.find(
        (x) => x.role === "STUDENT" && x.username === key && x.passwordVersion,
      );
    check_(u, msg);
    const k = "password:" + u.id,
      r = JSON.parse(prop_(k) || "null");
    check_(r && r.until <= Date.now(), msg);
    const ok = bcrypt_().compareSync(password, r.hash);
    r.failures = ok ? 0 : r.failures + 1;
    if (r.failures >= 5) {
      r.failures = 0;
      r.until = Date.now() + 900000;
    }
    props_().setProperty(k, JSON.stringify(r));
    check_(ok, msg);
    check_(u.approval !== "PENDING", "관리자 승인 대기 중입니다.");
    check_(
      u.approval !== "REJECTED",
      "가입 신청이 반려되었습니다. 관리자에게 문의하세요.",
    );
    check_(
      u.approval === "APPROVED" && u.active,
      "계정이 비활성화되어 있습니다.",
    );
    return session_(u);
  });
}
function enrollStudent_(d, u, c) {
  const student = d.Students.find((s) => s.user === u.id);
  check_(student);
  return add_(d.Enrollments, {
    user: u.id,
    student: student.id,
    cohort: c.id,
    start: c.start,
    end: c.end,
    target: c.target,
    supervisor: c.supervisor,
    closed: false,
  });
}
function reviewSignup_(d, actor, p) {
  const u = get_(d.Users, p.id);
  check_(
    actor.role === "ADMIN" &&
      u.role === "STUDENT" &&
      ["PENDING", "REJECTED"].includes(u.approval),
  );
  const approve = p.action === "approveSignup";
  check_(u.rev === p.rev, "이미 처리된 신청입니다.");
  if (approve) {
    const c = get_(d.Cohorts, p.cohort);
    check_(!d.Enrollments.some((e) => e.user === u.id));
    enrollStudent_(d, u, c);
  }
  return update_(u, p, {
    approval: approve ? "APPROVED" : "REJECTED",
    active: approve,
    reviewedBy: stamp_(actor, now_()),
  });
}
function moveStudent_(d, actor, p) {
  const old = get_(d.Enrollments, p.id),
    dest = get_(d.Cohorts, p.cohort);
  check_(
    actor.role === "ADMIN" &&
      !old.closed &&
      !old.movedTo &&
      old.cohort !== dest.id &&
      p.rev === old.rev,
    "기수와 현재 등록 상태를 확인하세요.",
  );
  check_(
    !d.Attendance.some((a) => a.e === old.id && a.status === "OPEN") &&
      !d.AttendanceRequests.some(
        (q) => q.e === old.id && q.status === "PENDING",
      ),
    "퇴근과 정정 요청 처리를 먼저 완료하세요.",
  );
  const u = get_(d.Users, old.user);
  let next = d.Enrollments.find((e) => e.user === u.id && e.cohort === dest.id);
  if (next) {
    check_(
      next.movedTo && !next.closed,
      "이미 등록되었거나 종결된 기수입니다.",
    );
    update_(next, { rev: next.rev }, { movedTo: null });
  } else next = enrollStudent_(d, u, dest);
  update_(old, p, { movedTo: next.id, movedBy: stamp_(actor, now_()) });
  update_(u, { rev: u.rev }, {});
  audit_(d, actor, { action: "TRANSFER_IN" }, next);
  return old;
}
// Existing students and password recovery require an administrator-issued one-time code.
function issueStudentReset(token, id, rev) {
  return tx_((d) => {
    const actor = auth_(d, token),
      u = get_(d.Users, id);
    check_(
      actor.role === "ADMIN" &&
        u.role === "STUDENT" &&
        u.active &&
        (!u.approval || u.approval === "APPROVED"),
    );
    update_(u, { rev }, { passwordVersion: null });
    const code = id_() + id_();
    CacheService.getScriptCache().put(
      "studentReset:" + code,
      JSON.stringify([id, u.rev]),
      900,
    );
    audit_(d, actor, { action: "STUDENT_RESET" }, u);
    return code;
  });
}
function setStudentPassword(code, username, password) {
  const key = studentId_(username);
  check_(
    typeof code === "string" && /^[a-f0-9-]{72}$/.test(code),
    "재설정 코드를 확인하세요.",
  );
  return tx_((d) => {
    const cache = CacheService.getScriptCache(),
      k = "studentReset:" + code;
    const [id, rev] = JSON.parse(cache.get(k) || "[]");
    const u = d.Users.find(
      (x) => x.id === id && x.rev === rev && x.active && x.role === "STUDENT",
    );
    check_(u, "코드가 만료되었거나 올바르지 않습니다.");
    check_(
      !d.Users.some((x) => x.id !== id && x.username === key),
      "이미 사용 중인 아이디입니다.",
    );
    props_().setProperty("password:" + id, passwordRecord_(password));
    update_(
      u,
      { rev },
      { username: key, approval: "APPROVED", passwordVersion: id_() },
    );
    cache.remove(k);
    audit_(d, u, { action: "STUDENT_PASSWORD_SET" }, u);
    return key;
  });
}
