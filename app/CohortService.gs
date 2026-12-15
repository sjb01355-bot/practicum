function period_(p) {
  check_(date_(p.start) <= date_(p.end), "기간을 확인하세요.");
  return { start: p.start, end: p.end };
}
function target_(v) {
  const n = Number(v) * 60;
  check_(Number.isInteger(n) && n > 0 && n <= 600000, "목표시간을 확인하세요.");
  return n;
}
function admin_(d, u, p) {
  check_(u.role === "ADMIN");
  switch (p.action) {
    case "settings":
      return update_(d.Settings[0], p, {
        name: text_(p.name),
        address: text_(p.address),
        phone: text_(p.phone),
        latest: !!p.latest,
      });
    case "type": {
      const t = add_(d.PracticeTypes, { name: text_(p.name), version: 1 });
      seed_(d, t);
      return t;
    }
    case "cohort": {
      const t = get_(d.PracticeTypes, p.type);
      hours_(p);
      const values = {
        ...period_(p),
        name: text_(p.name),
        year: p.start.slice(0, 4),
        type: t.id,
        version: t.version,
        target: target_(p.target),
        from: p.from,
        to: p.to,
        rest: +p.rest,
        manager: text_(p.manager),
        supervisor: text_(p.supervisor),
        active: !!p.active,
      };
      if (p.layout !== undefined) {
        check_(["HWP1", "DOCS"].includes(p.layout));
        values.layout = p.layout;
      }
      if (!p.id) return add_(d.Cohorts, { layout: "HWP1", ...values });
      const c = get_(d.Cohorts, p.id);
      check_(
        c.type === t.id &&
          d.Enrollments.filter((e) => e.cohort === c.id).every(
            (e) => e.start >= p.start && e.end <= p.end,
          ),
        "기존 등록 범위를 유지하세요.",
      );
      return update_(c, p, { ...values, version: c.version });
    }
    case "schedule":
      return schedule_(d, p);
    case "window": {
      get_(d.Cohorts, p.cohort);
      check_(kinds_().includes(p.kind));
      const v = { ...period_(p), cohort: p.cohort, kind: p.kind };
      const old = d.SubmissionSettings.find(
        (x) => x.cohort === p.cohort && x.kind === p.kind,
      );
      return old ? update_(old, p, v) : add_(d.SubmissionSettings, v);
    }
    case "approveSignup":
    case "rejectSignup":
      return reviewSignup_(d, u, p);
    case "moveStudent":
      return moveStudent_(d, u, p);
    case "account":
      return register_(d, p);
    case "toggle": {
      const user = get_(d.Users, p.id);
      check_(!user.approval || user.approval === "APPROVED");
      check_(user.id !== u.id && user.email !== prop_("OWNER_EMAIL"));
      return update_(user, p, { active: !user.active });
    }
    case "teams":
      return saveTeams_(d, p);
    case "scope": {
      check_(get_(d.Users, p.user).role === "STAFF");
      check_(!get_(d.Cohorts, p.cohort).teams, "팀별 슈퍼바이저를 설정하세요.");
      const r = d.UserScopes.find(
        (x) => x.user === p.user && x.cohort === p.cohort,
      );
      return r
        ? update_(r, p, { active: !r.active })
        : add_(d.UserScopes, { user: p.user, cohort: p.cohort, active: true });
    }
    case "backup":
      backup_();
      return { id: "DB" };
    default:
      throw Error("지원하지 않는 작업입니다.");
  }
}

function teamNames_() {
  return [
    "기획지원팀",
    "상담사례지원팀",
    "자립생활지원팀",
    "사회참여지원팀",
    "운영지원팀",
    "주간보호팀",
  ];
}
function saveTeams_(d, p) {
  const c = get_(d.Cohorts, p.id);
  check_(p.rev === c.rev, "기수 정보가 변경되었습니다. 새로고침하세요.");
  const teams = teamNames_().map((name, i) => {
    const user = p["leader" + i];
    check_(typeof user === "string", "팀별 슈퍼바이저를 확인하세요.");
    if (user) {
      const staff = get_(d.Users, user);
      check_(
        staff.role === "STAFF" && staff.active,
        "활성 직원만 배정할 수 있습니다.",
      );
    }
    return { name, user };
  });
  const changes = [];
  for (const key of Object.keys(p).filter((k) => k.startsWith("member_"))) {
    const e = get_(d.Enrollments, key.slice(7)),
      team = p[key];
    check_(
      e.cohort === c.id && !e.movedTo && !e.closed,
      "배정할 실습생을 확인하세요.",
    );
    check_(
      team === "" || teams.some((t) => t.name === team),
      "등록된 팀을 선택하세요.",
    );
    check_(
      +p["version_" + e.id] === e.rev,
      "실습생 정보가 변경되었습니다. 새로고침하세요.",
    );
    if ((e.team || "") !== team) changes.push({ e, team });
  }
  for (const { e, team } of changes) update_(e, { rev: e.rev }, { team });
  return update_(c, p, { teams });
}
