<?php
// 기기 연동 보관함. 암호문만 받고 돌려준다. 열쇠는 비밀번호로 잠긴 my.enc 안에만 있다.
// sync-key.php 는 접속 표의 SHA-256 을 돌려주는 파일로, 배포할 때 만들어지며 저장소에는 없다.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
function out($code, $o) { http_response_code($code); echo json_encode($o); exit; }
$kf = __DIR__ . '/sync-key.php';
$hash = is_file($kf) ? require $kf : '';
$tok = $_SERVER['HTTP_X_SYNC'] ?? '';
if (!is_string($hash) || strlen($hash) !== 64 || !hash_equals($hash, hash('sha256', $tok))) out(403, ['error' => 'no']);
$dir = dirname(__DIR__) . '/jeongsi_sync'; // 웹에서 열 수 없는 자리. 사이트를 새로 올려도 남는다
if (!is_dir($dir) && !@mkdir($dir, 0700, true)) out(500, ['error' => 'dir']);
$f = "$dir/state.json";
$lk = @fopen("$dir/lock", 'c');
if (!$lk) out(500, ['error' => 'lock']);
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
flock($lk, $post ? LOCK_EX : LOCK_SH);
$cur = is_file($f) ? json_decode(file_get_contents($f), true) : null;
if (!is_array($cur)) $cur = ['v' => 0, 'd' => null];
if (!$post) {
  if (isset($_GET['v']) && (int)$_GET['v'] === $cur['v']) out(200, ['v' => $cur['v'], 'same' => true]);
  out(200, $cur);
}
$raw = file_get_contents('php://input', false, null, 0, 2000001);
if (strlen($raw) > 2000000) out(413, ['error' => 'big']);
$in = json_decode($raw, true);
if (!is_array($in) || !isset($in['base'], $in['d']) || !is_string($in['d']) || !preg_match('#^[A-Za-z0-9+/]{40,}={0,2}$#', $in['d'])) out(400, ['error' => 'bad']);
if ((int)$in['base'] !== $cur['v']) out(409, $cur);
if ($cur['d'] !== null) @copy($f, "$dir/prev" . ($cur['v'] % 10) . '.json');
$new = ['v' => $cur['v'] + 1, 'd' => $in['d']];
if (file_put_contents("$f.tmp", json_encode($new)) === false || !rename("$f.tmp", $f)) out(500, ['error' => 'write']);
out(200, ['v' => $new['v']]);
