function createTestData() {
  owner_();
  check_(
    prop_("TEST_DB_ID") === prop_("DB") && prop_("DB"),
    "테스트 전용 DB만 허용됩니다.",
  );
  tx_((d) => {
    check_(
      !d.Enrollments.length && !d.Cohorts.length,
      "비어 있는 테스트 환경이 필요합니다.",
    );
    const u = d.Users.find((x) => x.role === "ADMIN"),
      date = now_().slice(0, 10);
    const c = admin_(d, u, {
      action: "cohort",
      type: d.PracticeTypes[0].id,
      start: date,
      end: date,
      name: "테스트 기수",
      manager: "담당",
      supervisor: "지도",
      from: "09:00",
      to: "18:00",
      rest: 60,
      target: 8,
      active: true,
    });
    register_(d, {
      email: "test@example.invalid",
      role: "STUDENT",
      cohort: c.id,
      no: "TEST",
      name: "가상 학생",
      school: "학교",
      department: "학과",
      grade: "3",
      phone: "가상",
      emergency: "가상",
      professor: "교수",
    });
    schedule_(d, {
      cohort: c.id,
      date,
      from: "09:00",
      to: "18:00",
      activity: "기관 소개",
      team: "",
      staff: "",
      place: "",
      note: "",
    });
  });
}
