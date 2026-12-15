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
    case "scope": {
      check_(get_(d.Users, p.user).role === "STAFF");
      get_(d.Cohorts, p.cohort);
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
