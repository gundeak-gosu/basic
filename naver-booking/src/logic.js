// 브라우저와 무관한 순수 로직: 설정 검증, 시간 해석, 자리 고르기.
const MIN_INTERVAL_SEC = 30;
const MAX_INTERVAL_SEC = 86400; // 너무 크면 setTimeout 이 넘쳐 쉬지 않고 반복하게 된다
const HOSTS = ['booking.naver.com', 'm.booking.naver.com'];

const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m || +m[1] > 24 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
};

const isRealDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().startsWith(s);
};

// "2027-01-10 10:00" 은 항상 한국 시간으로 해석한다.
const parseKst = (s) => {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/.exec(s ?? '');
  if (!m || !isRealDate(m[1])) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3] ?? '00'}+09:00`);
  return Number.isNaN(t) ? null : t;
};

const todayKst = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);

function validateConfig(raw, { hosts = HOSTS } = {}) {
  const errors = [];
  const c = { people: null, autoSubmit: false, intervalSec: 60, openAt: null, ntfyTopic: null, ...raw };

  let url;
  try { url = new URL(c.url); } catch { /* 아래에서 처리 */ }
  if (!url || !hosts.includes(url.host)) errors.push(`url: ${hosts.join(' 또는 ')} 주소여야 합니다.`);
  else if (!/\/items\/\d+/.test(url.pathname)) errors.push('url: 상품까지 선택한 주소(.../items/숫자)여야 합니다.');

  if (!Array.isArray(c.targets) || c.targets.length === 0) errors.push('targets: 원하는 날짜를 하나 이상 적어주세요.');
  else c.targets.forEach((t, i) => {
    const from = toMinutes(t.from); const to = toMinutes(t.to);
    if (!isRealDate(t.date)) errors.push(`targets[${i}].date: YYYY-MM-DD 형식의 실제 날짜여야 합니다.`);
    if (from === null || to === null || from > to) errors.push(`targets[${i}]: from/to 는 HH:MM 이고 from 이 더 빨라야 합니다.`);
  });

  if (c.people !== null && !(Number.isInteger(c.people) && c.people > 0)) errors.push('people: 1 이상의 정수 또는 null 이어야 합니다.');
  if (typeof c.autoSubmit !== 'boolean') errors.push('autoSubmit: true 또는 false 여야 합니다.');
  if (!(Number.isFinite(c.intervalSec) && c.intervalSec >= MIN_INTERVAL_SEC && c.intervalSec <= MAX_INTERVAL_SEC)) errors.push(`intervalSec: ${MIN_INTERVAL_SEC}초 이상 ${MAX_INTERVAL_SEC}초 이하여야 합니다.`);
  if (c.openAt !== null && parseKst(c.openAt) === null) errors.push('openAt: "YYYY-MM-DD HH:MM"(한국 시간) 또는 null 이어야 합니다.');
  if (c.ntfyTopic !== null && !/^[\w-]{1,64}$/.test(c.ntfyTopic)) errors.push('ntfyTopic: 영문·숫자·-·_ 만 쓸 수 있습니다.');

  if (errors.length) throw new Error(`config.json 을 확인해 주세요.\n- ${errors.join('\n- ')}`);
  return c;
}

// "오후 6:30" / (오후 묶음 안의) "6:30" / "18:30" -> 하루 기준 분
function parseSlotTime(text, groupMeridiem = null) {
  const m = /(오전|오후)?\s*(\d{1,2}):(\d{2})/.exec(text ?? '');
  if (!m) return null;
  const meridiem = m[1] ?? groupMeridiem;
  let h = +m[2];
  if (h > 24 || +m[3] > 59) return null;
  if (meridiem === '오후' && h < 12) h += 12;
  if (meridiem === '오전' && h === 12) h = 0;
  return h * 60 + +m[3];
}

// 조건에 맞는 가장 이른 빈 시간
function pickSlot(slots, target) {
  const from = toMinutes(target.from); const to = toMinutes(target.to);
  return slots
    .map((s) => ({ ...s, minutes: parseSlotTime(s.text, s.meridiem) }))
    .filter((s) => s.available && s.minutes !== null && s.minutes >= from && s.minutes <= to)
    .sort((a, b) => a.minutes - b.minutes)[0] ?? null;
}

const fmt = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

module.exports = { MIN_INTERVAL_SEC, HOSTS, validateConfig, parseSlotTime, pickSlot, parseKst, todayKst, fmt };
