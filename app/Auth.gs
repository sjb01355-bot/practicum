function email_(value) {
  const email = text_(value, 254).toLowerCase();
  check_(
    /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(email),
    "이메일을 확인하세요.",
  );
  return email;
}
function account_(d, email) {
  return d.Users.find((u) => u.email === email && u.active);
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
    const token = id_() + id_();
    c.put("session:" + token, u.id + ":" + u.rev, 1800);
    return token;
  });
}
function auth_(d, token) {
  const c = CacheService.getScriptCache(),
    key = "session:" + token,
    v = c.get(key);
  const u = d.Users.find((x) => x.active && x.id + ":" + x.rev === v);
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
// Only accept the identity Google supplies for the visitor. Never fall back to the deployer.
function workspaceLogin() {
  const email = Session.getActiveUser().getEmail().toLowerCase();
  check_(
    email,
    "Google 계정 정보를 확인할 수 없습니다. 이메일 인증을 사용하세요.",
  );
  return locked_(() => {
    const user = account_(read_(), email);
    check_(user);
    const token = id_() + id_();
    CacheService.getScriptCache().put(
      "session:" + token,
      user.id + ":" + user.rev,
      1800,
    );
    return token;
  });
}
