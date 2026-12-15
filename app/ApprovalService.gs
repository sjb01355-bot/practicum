function stamp_(u, at) {
  return { id: u.id, name: u.name, at };
}
function history_(d, r, u, at, from, reason) {
  add_(d.Approvals, {
    target: r.id,
    version: r.rev,
    from,
    status: r.status,
    actor: stamp_(u, at),
    reason,
    snapshot: ["SUBMITTED", "RESUBMITTED"].includes(r.status)
      ? JSON.stringify(r)
      : "",
  });
}
function review_(d, u, r, p, at) {
  const from = r.status;
  if (p.action === "unlock") {
    check_(u.role === "ADMIN" && from === "APPROVED");
    r.status = "SUBMITTED";
    r.confirmed = null;
  } else {
    check_(["SUBMITTED", "RESUBMITTED"].includes(from));
    if (p.action === "comment") {
      check_(r.kind === "DailyLogs");
      add_(d.Supervision, {
        log: r.id,
        author: stamp_(u, at),
        body: text_(p.reason, 5000),
      });
    } else if (p.action === "revise") {
      r.reason = text_(p.reason, 2000);
      r.status = "REVISION_REQUESTED";
    } else {
      check_(p.action === "approve");
      r.status = "APPROVED";
      r.confirmed = stamp_(u, at);
    }
  }
  update_(r, p, {});
  history_(
    d,
    r,
    u,
    at,
    from,
    ["unlock", "revise"].includes(p.action) ? text_(p.reason, 2000) : "",
  );
  return r;
}
