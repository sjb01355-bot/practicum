// Only server-generated file IDs are stored on a journal.
function photoBlob_(data) {
  const msg = "사진을 확인하세요. JPG 또는 PNG 사진을 다시 선택해 주세요.";
  check_(
    typeof data === "string" &&
      data.length <= 700000 &&
      data.startsWith("data:image/jpeg;base64,"),
    msg,
  );
  const bytes = Utilities.base64Decode(data.slice(23));
  check_(
    Utilities.base64Encode(bytes) === data.slice(23) &&
      bytes.length > 100 &&
      bytes[0] === -1 &&
      bytes[1] === -40 &&
      bytes[2] === -1 &&
      bytes[bytes.length - 2] === -1 &&
      bytes[bytes.length - 1] === -39,
    msg,
  );
  return Utilities.newBlob(bytes, "image/jpeg", id_() + ".jpg");
}
function photoUrl_(id) {
  if (id.startsWith("data:")) return id; // validated unsaved preview
  return (
    "data:image/jpeg;base64," +
    Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes())
  );
}
function journalPhoto(token, logId, slot = 1) {
  check_(slot === 1 || slot === 2);
  const id = locked_(() => {
    const d = read_(),
      u = auth_(d, token),
      log = get_(d.DailyLogs, logId);
    const fileId = slot === 2 ? log.photoId2 : log.photoId;
    check_(allowed_(d, u, get_(d.Enrollments, log.e)) && fileId);
    return fileId;
  });
  return photoUrl_(id);
}
function trashPhoto_(id) {
  if (!id) return;
  try {
    DriveApp.getFileById(id).setTrashed(true);
  } catch (err) {
    console.warn("사진 정리 실패", err.message);
  }
}
