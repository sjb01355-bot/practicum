# 실습 관리 DB

모든 시트의 첫 행은 헤더이며 A열은 id(UUID), B열은 revision, C~Z열은 JSON 문자열 조각이다. 한 행이 한 레코드이며 C열부터 이어 붙여 파싱한다. 조각은 최대 40,000 UTF-16 코드 단위이며 한 레코드 상한은 900,000이다. 긴 글을 분할하고 줄어든 데이터의 나머지 셀은 비운다. Sheets API의 stringValue로 기록해 수식으로 실행되지 않게 한다. 직접 행 삭제·정렬·삽입이나 셀 수정을 피한다.

표의 필드는 JSON 안에 저장한다. 모든 레코드에 id와 rev가 있다. user는 Users.id, cohort는 Cohorts.id, e는 Enrollments.id를 참조한다. 확인자 표시는 id, name, at의 스냅샷이다. 일시는 서울 기준이다. 기간은 양 끝 날짜를 포함한다.

|시트|주요 필드와 관계|
|---|---|
|Settings|name, address, phone, latest(최신 의견만 출력)|
|Users|email, name, role, active. 입력된 이메일 고유. 직원은 loginId(고유), pinVersion(변경 식별자), activation(등록 요청 식별자) 사용. PIN 해시는 스크립트 속성에 별도 보관|
|UserScopes|user, cohort, active. 직원과 기수 쌍 고유|
|PracticeTypes|name, version|
|Cohorts|layout(HWP1 또는 DOCS), type → PracticeTypes, name, year, version, start, end, from, to, rest, target, supervisor, manager, active|
|Students|user, no, school, department, grade, phone, emergency, professor|
|Enrollments|student → Students, user, cohort, start, end, target, supervisor, closed, view, download, by, exception, incomplete|
|Schedules|cohort, date, from, to, activity, team, staff, place, note, cancelled|
|Attendance|e, date, originalIn, originalOut, from, to, rest, minutes, late, early, absent, reason, status, signed, confirmed|
|AttendanceRequests|e, att → Attendance, before, proposed, reason, requested, status, by, note|
|DailyLogs|문서 공통 필드. e와 date 쌍 고유|
|DailyLogSchedules|log → DailyLogs, version, rows(시간 time과 계획 plan의 배열)|
|Supervision|log → DailyLogs, author, body|
|AgencyReports|문서 공통 필드. e 고유|
|MidEvaluations|문서 공통 필드. e 고유|
|FinalEvaluations|문서 공통 필드. e 고유|
|FormTemplates|type, version, kind, title, file → Docs ID|
|FormFields|template → FormTemplates, index, level, label, input|
|SubmissionSettings|cohort, kind, start, end|
|Approvals|target, version, from, status, actor, reason, snapshot|
|Documents|e, kind, layout, file → Drive PDF, name, versions, by|
|AuditLogs|actor, action, target, version, at|

문서 공통 필드는 e, kind, template, date, status, answers, updated, signed, confirmed, reason, header이다. 일지 이외에는 date가 비어 있으며 평가일은 answers에 있다. header는 제출 시의 기본정보이며 제출과 재제출 때 Approvals에도 자료를 보존한다. 실습일지 일과표는 원래 일정과 독립적으로 버전별 저장한다.

목표 시간, 휴게, 인정 시간은 분 단위다. 클라이언트가 보낸 rev와 저장 버전을 비교하고 ScriptLock 안에서 Sheets 변경을 일괄 처리한다. 시트와 Drive 작업 사이에는 원자적 트랜잭션이 없으므로 출력 장애 후에는 파일과 Documents를 함께 확인한다. 백업 파일도 동일한 개인정보 보호 대상이다.

## 학생 가입 및 이력

Users에 username, approval(PENDING, APPROVED, REJECTED), requestedAt, reviewedBy, passwordVersion을 둔다. 가입 시 Students를 연결하며 승인 전에는 Enrollments를 생성하지 않는다. 비밀번호 해시는 Script Properties에 저장하므로 DB 사본만 복원한 경우 관리자 확인 후 계정 설정 코드를 재발급한다. Enrollments의 movedTo는 이동한 등록 ID이고 movedBy는 관리자와 일시다. 복귀 시 기존 등록의 movedTo를 비운다. AuditLogs에 이전·이후 등록과 처리자를 기록한다.
