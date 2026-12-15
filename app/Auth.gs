function email_(value) {
  const email = text_(value, 254).toLowerCase();
  check_(
    /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(email),
    "이메일을 확인하세요.",
  );
  return email;
}
function sessionValue_(u) {
  return [
    u.id,
    u.rev,
    u.role,
    u.pinVersion || u.passwordVersion || "inactive",
  ].join(":");
}
function session_(u) {
  const token = id_() + id_();
  CacheService.getScriptCache().put("session:" + token, sessionValue_(u), 1800);
  return token;
}
function auth_(d, token) {
  const c = CacheService.getScriptCache(),
    key = "session:" + token,
    v = c.get(key);
  const u = d.Users.find(
    (x) =>
      x.active &&
      (x.role !== "STUDENT" ||
        (x.approval === "APPROVED" && x.passwordVersion)) &&
      sessionValue_(x) === v,
  );
  check_(u, "로그인이 만료되었습니다. 다시 로그인하세요.");
  c.put(key, v, 1800);
  return u;
}
function logout(token) {
  CacheService.getScriptCache().remove("session:" + token);
}
function allowed_(d, u, e) {
  if (u.role === "STAFF") {
    const teams = get_(d.Cohorts, e.cohort).teams;
    if (teams)
      return (
        !!u.active &&
        teams.some((t) => t.user === u.id && (e.id ? t.name === e.team : true))
      );
  }
  return (
    u.role === "ADMIN" ||
    (u.role === "STAFF" &&
      d.UserScopes.some(
        (x) => x.user === u.id && x.cohort === e.cohort && x.active,
      )) ||
    (u.role === "STUDENT" &&
      u.id === e.user &&
      !e.movedTo &&
      (!e.closed || e.view))
  );
}

function employee_(u) {
  return u && u.active && ["STAFF", "ADMIN"].includes(u.role);
}

// Visible in the editor. Always verify the active and effective owner before any changes.
function prepareOwnerPin() {
  const email = owner_();
  tx_((d) => {
    const u = d.Users.find((x) => x.email === email && x.role === "ADMIN");
    check_(employee_(u));
    const code = issuePin_(d, u, u, u.rev);
    props_().setProperty("OWNER_ACTIVATION", code);
  });
}
function issuePin_(d, actor, u, rev) {
  check_(employee_(u));
  const nonce = id_();
  update_(u, { rev }, { pinVersion: null, activation: nonce });
  const code = u.id + "." + nonce + "." + id_();
  props_().setProperty(
    "invite:" + u.id,
    JSON.stringify({ code, expires: Date.now() + 900000 }),
  );
  audit_(d, actor, { action: "PIN_ISSUED" }, u);
  return code;
}
function issuePin(token, id, rev) {
  return tx_((d) => {
    const actor = auth_(d, token),
      u = get_(d.Users, id);
    check_(
      actor.role === "ADMIN" &&
        u.email !== prop_("OWNER_EMAIL") &&
        u.role === "ADMIN" &&
        actor.email === prop_("OWNER_EMAIL"),
    );
    return issuePin_(d, actor, u, rev);
  });
}
function activatePin(code, loginId, pin) {
  check_(
    typeof code === "string" &&
      /^[a-f0-9-]{36}\.[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(code),
    "등록 코드를 확인하세요.",
  );
  return tx_((d) => {
    const [id, nonce] = code.split("."),
      u = get_(d.Users, id);
    const invite = JSON.parse(prop_("invite:" + id) || "null");
    check_(
      employee_(u) &&
        u.activation === nonce &&
        invite &&
        invite.code === code &&
        invite.expires > Date.now(),
      "등록 코드가 만료되었거나 올바르지 않습니다.",
    );
    const key = setEmployeePin_(d, u, loginId, pin, false);
    if (u.email === prop_("OWNER_EMAIL"))
      props_().deleteProperty("OWNER_ACTIVATION");
    audit_(d, u, { action: "PIN_ACTIVATED" }, u);
    return key;
  });
}
function setEmployeePin_(d, u, loginId, pin, temporary) {
  const id = u.id;
  const key = text_(loginId, 32).toLowerCase();
  check_(
    /^[a-z0-9][a-z0-9._-]{2,31}$/.test(key) &&
      !d.Users.some((x) => x.id !== id && x.loginId === key),
    "중복되거나 사용할 수 없는 ID입니다.",
  );
  const hash = pinHash_(pin);
  const version = id_();
  props_().setProperty(
    "pin:" + id,
    JSON.stringify({ version, hash, temporary, failures: 0, until: 0 }),
  );
  props_().deleteProperty("invite:" + id);
  update_(
    u,
    { rev: u.rev },
    { loginId: key, pinVersion: version, activation: null },
  );
  return key;
}
function pinHash_(pin) {
  check_(
    typeof pin === "string" &&
      /^\d{6,12}$/.test(pin) &&
      !/^(\d)\1+$/.test(pin) &&
      !"01234567890123456789".includes(pin) &&
      !"98765432109876543210".includes(pin),
    "반복·연속 숫자를 피해 6~12자리 PIN을 정하세요.",
  );
  const bcrypt = bcrypt_();
  const bytes = id_()
    .replace(/-/g, "")
    .match(/../g)
    .map((x) => parseInt(x, 16));
  return bcrypt.hashSync(pin, "$2b$10$" + bcrypt.encodeBase64(bytes, 16));
}
function setStaffPin(token, p) {
  return tx_((d) => {
    const actor = auth_(d, token);
    check_(actor.role === "ADMIN");
    const u = p.id
      ? get_(d.Users, p.id)
      : register_(d, { role: "STAFF", name: p.name, email: p.email });
    check_(
      u.role === "STAFF" && u.active && (!p.id || u.rev === p.rev),
      "직원 정보를 확인하고 다시 시도하세요.",
    );
    const key = setEmployeePin_(d, u, p.loginId, p.pin, true);
    audit_(d, actor, { action: p.id ? "STAFF_PIN_RESET" : "STAFF_CREATED" }, u);
    return key;
  });
}
function pinLogin(loginId, pin, newPin) {
  const msg =
    "ID 또는 PIN을 확인하세요. 5회 실패 시 15분간 로그인이 제한됩니다.";
  check_(typeof pin === "string" && /^\d{6,12}$/.test(pin), msg);
  const key = text_(loginId, 32).toLowerCase();
  return locked_(() => {
    const u = read_().Users.find(
      (x) => employee_(x) && x.loginId === key && x.pinVersion,
    );
    check_(u, msg);
    const property = "pin:" + u.id,
      record = JSON.parse(prop_(property) || "null");
    check_(
      record && record.version === u.pinVersion && record.until <= Date.now(),
      msg,
    );
    const ok = bcrypt_().compareSync(pin, record.hash);
    record.failures = ok ? 0 : record.failures + 1;
    if (record.failures >= 5) {
      record.until = Date.now() + 900000;
      record.failures = 0;
    }
    props_().setProperty(property, JSON.stringify(record));
    check_(ok, msg);
    if (record.temporary) {
      if (!newPin) return { mustChange: true };
      check_(newPin !== pin, "임시 PIN과 다른 PIN을 정하세요.");
      record.hash = pinHash_(newPin);
      record.temporary = false;
      props_().setProperty(property, JSON.stringify(record));
    } else check_(!newPin, "다시 로그인하세요.");
    return session_(u);
  });
}
