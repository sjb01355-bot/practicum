function email_(value) {
  const email = text_(value, 254).toLowerCase();
  check_(
    /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(email),
    "이메일을 확인하세요.",
  );
  return email;
}
function account_(d, email) {
  return d.Users.find(
    (u) => u.role === "STUDENT" && u.email === email && u.active,
  );
}
function requestCode(email) {
  email = email_(email);
  locked_(() => {
    const c = CacheService.getScriptCache(),
      key = "otp:" + email;
    check_(key.length <= 245, "이메일이 너무 깁니다.");
    if (c.get("wait:" + email)) return;
    c.put("wait:" + email, "1", 60);
    const u = account_(read_(), email);
    if (!u) return;
    const code = id_().slice(0, 8);
    c.put(
      key,
      JSON.stringify({ code, tries: 0, expires: Date.now() + 300000 }),
      300,
    );
    MailApp.sendEmail(
      u.email,
      "실습 통합관리 로그인 인증번호",
      "인증번호 " + code + " (5분 유효). 타인에게 알려주지 마세요.",
    );
  });
}
function login(email, code) {
  email = email_(email);
  return locked_(() => {
    const c = CacheService.getScriptCache(),
      key = "otp:" + email,
      entry = JSON.parse(c.get(key) || "null"),
      msg = "인증번호가 틀리거나 만료되었습니다.";
    check_(entry && entry.expires > Date.now(), msg);
    c.remove(key);
    if (entry.code !== code) {
      if (++entry.tries < 5) c.put(key, JSON.stringify(entry), 300);
      throw Error(msg);
    }
    const u = account_(read_(), email);
    check_(u);
    return session_(u);
  });
}
function sessionValue_(u) {
  return [u.id, u.rev, u.role, u.pinVersion || "email"].join(":");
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
  const u = d.Users.find((x) => x.active && sessionValue_(x) === v);
  check_(u, "로그인이 만료되었습니다. 다시 로그인하세요.");
  c.put(key, v, 1800);
  return u;
}
function logout(token) {
  CacheService.getScriptCache().remove("session:" + token);
}
function allowed_(d, u, e) {
  return (
    u.role === "ADMIN" ||
    (u.role === "STAFF" &&
      d.UserScopes.some(
        (x) => x.user === u.id && x.cohort === e.cohort && x.active,
      )) ||
    (u.role === "STUDENT" && u.id === e.user && (!e.closed || e.view))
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
        (u.role === "STAFF" || actor.email === prop_("OWNER_EMAIL")),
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
    const key = text_(loginId, 32).toLowerCase();
    check_(
      /^[a-z0-9][a-z0-9._-]{2,31}$/.test(key) &&
        !d.Users.some((x) => x.id !== id && x.loginId === key),
      "중복되거나 사용할 수 없는 ID입니다.",
    );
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
    const hash = bcrypt.hashSync(
      pin,
      "$2b$10$" + bcrypt.encodeBase64(bytes, 16),
    );
    const version = id_();
    props_().setProperty(
      "pin:" + id,
      JSON.stringify({ version, hash, failures: 0, until: 0 }),
    );
    props_().deleteProperty("invite:" + id);
    if (u.email === prop_("OWNER_EMAIL"))
      props_().deleteProperty("OWNER_ACTIVATION");
    update_(
      u,
      { rev: u.rev },
      { loginId: key, pinVersion: version, activation: null },
    );
    audit_(d, u, { action: "PIN_ACTIVATED" }, u);
    return key;
  });
}
function pinLogin(loginId, pin) {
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
    return session_(u);
  });
}
