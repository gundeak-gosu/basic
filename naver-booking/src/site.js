// 네이버 예약 화면을 읽고 누르는 부분. 화면이 바뀌면 이 파일만 고치면 된다.
const { pickSlot, fmt } = require('./logic');

const SEL = {
  calendarTitle: '.calendar_title',
  calendarNext: '.calendar_btn_next, .btn_next_month, button[title*="다음달"], button[aria-label*="다음 달"], button[aria-label*="다음달"]',
  day: '.calendar_date',
  time: '.btn_time',
};
// "예약하기"는 누르는 즉시 신청될 수 있으므로 '다음'이 아니라 최종 신청 버튼으로 다룬다.
const NEXT_LABEL = /^\s*(다음|다음 단계)\s*$/;
const SUBMIT_LABEL = /예약\s*(신청|확정)?하기/;
const PAY_LABEL = /결제/;
// "예약 신청이 완료되면 …" 같은 안내 문구와 구별하려고 과거형 문장만 인정한다.
const DONE_TEXT = /예약\s*(신청)?\s*(이|을)?\s*(완료|확정)\s*(되었|됐|했|하였)(습니다|어요)/;
const OFF = /unselectable|disabled|closed|sold_?out|dimmed/i;

// 사람이 직접 처리해야 하는 상황. 우회하지 않고 멈춘다.
class NeedsHuman extends Error {}

async function guard(page, response) {
  const status = response?.status();
  if (status === 403 || status === 429) throw new NeedsHuman(`네이버가 접속을 제한했습니다(HTTP ${status}). 한동안 쉬었다가 다시 시도하세요.`);
  if (/(^|\.)nid\.naver\.com$/.test(new URL(page.url()).hostname)) throw new NeedsHuman('로그인이 필요합니다. npm run login 을 먼저 실행하세요.');
  const captcha = page.locator('iframe[src*="captcha" i], #captcha, [class*="captcha" i]').filter({ visible: true });
  if (await captcha.count()) throw new NeedsHuman('보안문자(캡차)가 나타났습니다. 직접 풀어주세요.');
}

async function openDate(page, baseUrl, date) {
  const url = new URL(baseUrl);
  url.searchParams.set('startDate', date);
  const res = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await guard(page, res);
  await page.locator(SEL.day).first().waitFor({ timeout: 15000 }).catch(async () => {
    await guard(page);
    throw new Error('달력을 찾지 못했습니다. 주소가 맞는지, 화면 구조가 바뀌지 않았는지 확인하세요.');
  });

  const [year, month, day] = date.split('-').map(Number);
  for (let i = 0; ; i++) {
    const title = await page.locator(SEL.calendarTitle).first().innerText();
    const m = /(\d{4})\D+(\d{1,2})/.exec(title);
    if (!m) throw new Error(`달력 제목을 읽지 못했습니다: "${title}"`);
    const diff = (year - +m[1]) * 12 + (month - +m[2]);
    if (diff === 0) break;
    const next = page.locator(SEL.calendarNext).first();
    if (diff < 0 || i >= 12 || !(await next.count()) || !(await next.isEnabled())) return false; // 아직 열리지 않은 달
    await next.click();
    await page.waitForFunction(([s, old]) => document.querySelector(s)?.innerText !== old, [SEL.calendarTitle, title], { timeout: 5000 });
  }

  // 앞뒤 달 날짜가 섞여 보일 수 있으므로 "1"이 처음 나온 뒤부터 센다.
  const cells = await page.locator(SEL.day).evaluateAll((els) => els.map((el) => ({
    day: +(/\d+/.exec(el.innerText)?.[0] ?? NaN),
    off: el.disabled || el.getAttribute('aria-disabled') === 'true',
    cls: el.className,
  })));
  const first = cells.findIndex((c) => c.day === 1);
  const idx = cells.findIndex((c, i) => i >= first && c.day === day);
  if (first < 0 || idx < 0) throw new Error(`달력에서 ${date} 을(를) 찾지 못했습니다.`);
  if (cells[idx].off || OFF.test(cells[idx].cls)) return false;
  await page.locator(SEL.day).nth(idx).click();
  await page.locator(SEL.time).first().waitFor({ timeout: 7000 }).catch(() => {});
  await page.waitForTimeout(500); // 날짜를 바꾼 직후 이전 시간표가 남아 있는 순간을 피한다
  await guard(page);
  return true;
}

// 문서 순서대로 훑으며 바로 앞의 "오전/오후" 제목을 각 시간 버튼에 붙인다.
const readSlots = (page) => page.evaluate(({ sel, off }) => {
  const offRe = new RegExp(off, 'i');
  const out = []; let meridiem = null;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const buttons = [...document.querySelectorAll(sel)];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n.data.trim();
      if (t === '오전' || t === '오후') meridiem = t;
      continue;
    }
    const index = buttons.indexOf(n);
    if (index < 0) continue;
    const text = n.innerText.trim();
    out.push({ index, text, meridiem,
      available: !(n.disabled || n.getAttribute('aria-disabled') === 'true' || offRe.test(n.className) || /매진|마감/.test(text)) });
  }
  return out;
}, { sel: SEL.time, off: OFF.source });

async function findSlot(page, baseUrl, target) {
  if (!(await openDate(page, baseUrl, target.date))) return { slot: null, open: false, slots: [] };
  const slots = await readSlots(page);
  return { slot: pickSlot(slots, target), open: true, slots };
}

// 인원을 정확히 맞추지 못하면 틀린 인원으로 예약하지 않고 사람에게 넘긴다.
async function setPeople(page, people) {
  if (people === null) return;
  const plus = page.getByRole('button', { name: /플러스|증가|더하기|추가|^\+$/ }).first();
  const minus = page.getByRole('button', { name: /마이너스|감소|빼기|^[-−]$/ }).first();
  const fail = () => { throw new NeedsHuman(`인원을 ${people}명으로 맞추지 못했습니다. 직접 선택해 주세요.`); };
  await plus.waitFor({ timeout: 5000 }).catch(() => {}); // 시간을 고른 뒤 늦게 나타날 수 있다
  if (!(await plus.count()) || !(await minus.count())) fail();
  const handle = await minus.elementHandle();
  // +와 - 버튼을 함께 담은 가장 작은 상자 안의 숫자가 현재 인원이다.
  const read = () => plus.evaluate((p, m) => {
    let box = p.parentElement;
    while (box && !box.contains(m)) box = box.parentElement;
    const input = box?.querySelector('input');
    const v = /\d+/.exec(input ? input.value : box?.innerText ?? '');
    return v ? +v[0] : null;
  }, handle);
  for (let i = 0; i < 30; i++) {
    const now = await read();
    if (now === people) return;
    if (now === null) fail();
    const btn = now < people ? plus : minus;
    if (!(await btn.isEnabled())) fail();
    await btn.click();
    await page.waitForTimeout(150);
    if ((await read()) === now) fail();
  }
  fail();
}

const visibleButton = (page, name) => page.locator('button, a').filter({ hasText: name, visible: true }).last();

// 반환값: 'submitted'(완료 확인) | 'ready'(최종 신청 직전). 결제 버튼은 절대 누르지 않는다.
async function book(page, slot, { people, autoSubmit, beforeSubmit }) {
  await page.locator(SEL.time).nth(slot.index).click();
  await setPeople(page, people);

  const next = visibleButton(page, NEXT_LABEL);
  await next.waitFor({ timeout: 5000 }).catch(() => {});
  if (await next.count()) {
    if (!(await next.isEnabled())) throw new NeedsHuman(`${fmt(slot.minutes)} 자리를 골랐지만 추가로 선택할 항목이 있습니다.`);
    await next.click();
    await page.waitForLoadState('domcontentloaded');
  }
  const submit = visibleButton(page, SUBMIT_LABEL);
  const pay = visibleButton(page, PAY_LABEL);
  await submit.or(pay).first().waitFor({ timeout: 15000 }).catch(() => {});
  await guard(page);

  if (await pay.count()) throw new NeedsHuman('결제가 필요한 예약입니다. 열린 창에서 직접 결제해 주세요.');
  if (!(await submit.count())) throw new NeedsHuman('예약 신청 버튼을 찾지 못했습니다. 열린 창에서 이어서 진행해 주세요.');
  if (!(await submit.isEnabled())) throw new NeedsHuman('필수 입력 또는 동의 항목이 남아 있습니다. 직접 채워주세요.');
  if (!autoSubmit) return 'ready';

  beforeSubmit?.();
  await submit.click();
  const done = await page.getByText(DONE_TEXT).first().waitFor({ timeout: 20000 }).then(() => true, () => false);
  if (!done) {
    await guard(page);
    throw new NeedsHuman('신청 버튼을 눌렀지만 완료 화면을 확인하지 못했습니다. 네이버 예약 내역을 꼭 확인하세요.');
  }
  return 'submitted';
}

module.exports = { SEL, NeedsHuman, findSlot, book };
