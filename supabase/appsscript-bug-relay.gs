/**
 * 공부메이트 StudyMate — 오류 제보 중계 (Neon DB)
 * 위젯(app.js)이 이 웹 앱(/exec)으로 JSON 을 POST 하면 Neon 의 public.studymate_bug_reports 에 한 줄 넣는다.
 *
 * 받는 JSON: { version, runtime, screen, summary, steps, logs, contact, code_masked }
 * 길이 제한은 Supabase 시절 bug_submit 과 같다: 20 / 20 / 80 / 200 / 2000 / 4000 / 120 / 10
 * 읽기는 Neon 대시보드(SQL Editor)에서만. 이 스크립트는 넣기만 한다.
 */

var NEON_HOST = 'ep-floral-tree-aupcdwds.c-10.us-east-1.aws.neon.tech';
var NEON_DB = 'neondb';
var NEON_USER = 'neondb_owner';
var NEON_PASSWORD = 'npg_TSUCr3oIc0EA';
var NEON_SQL_URL = 'https://' + NEON_HOST + '/sql';
var LABEL = '공부메이트 오류 제보 중계';

function doPost(e) {
  try {
    var d = readPayload(e);

    var summary = txt(d.summary);
    if (!summary) summary = '(요약 없음)';

    var sql = 'insert into public.studymate_bug_reports'
      + '(version, runtime, screen, summary, steps, logs, contact, code_masked) values '
      + '(left($1,20), left($2,20), left($3,80), '
      + 'coalesce(nullif(btrim(left($4,200)), \'\'), \'(요약 없음)\'), '
      + 'left($5,2000), left($6,4000), left($7,120), left($8,10)) '
      + 'returning id, created_at';

    var res = neon(sql, [
      txt(d.version), txt(d.runtime), txt(d.screen), txt(d.summary),
      txt(d.steps), txt(d.logs), txt(d.contact), txt(d.code_masked)
    ]);

    if (!res.ok) {
      return json({ ok: false, error: res.error || 'neon_error' });
    }
    var row = (res.rows && res.rows[0]) || {};
    return json({ ok: true, id: row.id || null, at: row.created_at || null });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json({ ok: true, service: LABEL, time: kst() });
}

/** 본문 JSON → 없으면 파라미터/폼 값 */
function readPayload(e) {
  var body = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
  if (body) {
    try { return JSON.parse(body); } catch (err) {}
    try { return JSON.parse(decodeURIComponent(body)); } catch (err) {}
  }
  return (e && e.parameter) ? e.parameter : {};
}

/** Neon HTTPS SQL 엔드포인트 호출 — 파라미터는 $1..$8 로 바인딩 */
function neon(query, params) {
  var conn = 'postgresql://' + NEON_USER + ':' + NEON_PASSWORD + '@' + NEON_HOST + '/' + NEON_DB + '?sslmode=require';
  var res = UrlFetchApp.fetch(NEON_SQL_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'Neon-Connection-String': conn },
    payload: JSON.stringify({ query: query, params: params || [] }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var text = res.getContentText() || '';
  var out = {};
  try { out = JSON.parse(text); } catch (err) { out = { error: text.slice(0, 300) }; }
  if (code < 200 || code >= 300) {
    out.ok = false;
    out.error = 'HTTP ' + code + ' ' + (out.error || out.message || text.slice(0, 200));
    return out;
  }
  out.ok = !out.error;
  return out;
}

function txt(v) {
  return String(v == null ? '' : v).trim();
}

function kst() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
