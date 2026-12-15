function audit_(d, u, p, r) {
  add_(d.AuditLogs, {
    actor: u.id,
    action: text_(p.action),
    target: r.id,
    version: r.rev || 0,
    at: now_(),
  });
}
