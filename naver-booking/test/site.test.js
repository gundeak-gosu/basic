// 실제 네이버가 아니라 모의 페이지로 흐름과 안전장치를 확인한다.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { findSlot, book, NeedsHuman } = require('../src/site');

const URL_ = 'https://booking.naver.com/booking/6/bizes/1/items/2';
const target = { date: '2027-02-16', from: '18:00', to: '20:00' };

const html = ({ submit = '동의하고 예약신청하기', max = 9, done = '예약이 완료되었습니다', captcha = false, oneStep = false, delay = 0, notice = '' } = {}) => `<!doctype html><meta charset=utf-8>
${captcha ? '<div id=captcha>보안문자</div>' : ''}
<b class=calendar_title>2027.1</b><button class=calendar_btn_next>&gt;</button><div id=cal></div><div id=times></div><div id=rest></div>
<script>
let month=1,n=1; window.clicks=0; const $=(i)=>document.getElementById(i);
function cal(){document.querySelector('.calendar_title').textContent='2027.'+month;
 const lead=month===1?[27,28,29,30,31]:[31]; const len=month===1?31:28;
 $('cal').innerHTML=[...lead.map(d=>'<button class="calendar_date unselectable">'+d+'</button>'),
 ...Array.from({length:len},(_,i)=>'<button class="calendar_date'+(i+1===17?' unselectable':'')+'" onclick="times()">'+(i+1)+'</button>')].join('')}
document.querySelector('.calendar_btn_next').onclick=()=>{month++;cal()};
function times(){$('times').innerHTML='<h4>오전</h4><button class=btn_time>10:00</button><h4>오후</h4><button class="btn_time unselectable">6:00</button><button class=btn_time onclick="pick()">7:00</button>'}
function pick(){${delay ? `setTimeout(showPick,${delay})` : 'showPick()'}}
function showPick(){$('rest').innerHTML='<div><button aria-label="마이너스" onclick="ch(-1)">-</button><span id=n>1</span><button aria-label="플러스" onclick="ch(1)">+</button></div>${oneStep ? `<button onclick="window.clicks++;$(\\'rest\\').textContent=\\'${done}\\'">예약하기</button>` : '<button onclick="showForm()">다음</button>'}'}
function ch(d){n=Math.min(${max},Math.max(1,n+d));$('n').textContent=n}
function showForm(){$('rest').innerHTML='<p id=ppl>'+n+'명</p><p>${notice}</p><button onclick="window.clicks++;${notice ? '' : `$(\\'rest\\').textContent=\\'${done}\\'`}">${submit}</button>'}
cal();
</script>`;

describe('모의 예약 페이지', { concurrency: 4 }, () => {
let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser.close());

async function open(opts, status = 200) {
  const page = await browser.newPage();
  await page.route('**/*', (r) => r.fulfill({ status, contentType: 'text/html', body: html(opts) }));
  return page;
}
const opts = { people: 3, autoSubmit: true };

test('다음 달로 넘겨 오후 7시를 찾고 3명으로 신청', async () => {
  const page = await open();
  const { slot, slots } = await findSlot(page, URL_, target);
  assert.equal(slots.length, 3);
  assert.equal(slot.minutes, 19 * 60);
  let saved = false;
  assert.equal(await book(page, slot, { ...opts, beforeSubmit: () => { saved = true; } }), 'submitted');
  assert.ok(saved);
  assert.equal(await page.evaluate(() => window.clicks), 1);
});

test('닫힌 날짜는 건너뛴다', async () => {
  assert.equal((await findSlot(await open(), URL_, { ...target, date: '2027-02-17' })).open, false);
});

test('autoSubmit=false 면 신청 직전에 멈춘다', async () => {
  const page = await open();
  const { slot } = await findSlot(page, URL_, target);
  assert.equal(await book(page, slot, { ...opts, autoSubmit: false }), 'ready');
  assert.equal(await page.locator('#ppl').innerText(), '3명');
  assert.equal(await page.evaluate(() => window.clicks), 0);
});

for (const [name, o, message] of [['결제', { submit: '결제하고 예약하기' }, /결제가 필요/], ['인원 초과', { max: 2 }, /인원을 3명/]]) {
  test(`${name} 상황에서는 신청하지 않고 사람에게 넘긴다`, async () => {
    const page = await open(o);
    const { slot } = await findSlot(page, URL_, target);
    await assert.rejects(book(page, slot, opts), (e) => e instanceof NeedsHuman && message.test(e.message));
    assert.equal(await page.evaluate(() => window.clicks), 0);
  });
}

test('완료 화면이 확인되지 않으면 성공이라고 하지 않는다', async () => {
  const page = await open({ done: '오류가 발생했습니다' });
  const { slot } = await findSlot(page, URL_, target);
  await assert.rejects(book(page, slot, opts), /예약 내역/);
});

test('캡차와 접속 제한이면 멈춘다', async () => {
  await assert.rejects(findSlot(await open({ captcha: true }), URL_, target), NeedsHuman);
  await assert.rejects(findSlot(await open({}, 429), URL_, target), NeedsHuman);
});

test('한 화면짜리 "예약하기"도 최종 신청으로 보고 autoSubmit=false 면 누르지 않는다', async () => {
  const page = await open({ oneStep: true });
  const { slot } = await findSlot(page, URL_, target);
  assert.equal(await book(page, slot, { ...opts, autoSubmit: false }), 'ready');
  assert.equal(await page.evaluate(() => window.clicks), 0);
});

test('한 화면짜리 "예약하기"를 누르기 전에도 신청 기록을 남긴다', async () => {
  const page = await open({ oneStep: true });
  const { slot } = await findSlot(page, URL_, target);
  let recorded = 0;
  assert.equal(await book(page, slot, { ...opts, beforeSubmit: () => { recorded++; } }), 'submitted');
  assert.equal(recorded, 1);
  assert.equal(await page.evaluate(() => window.clicks), 1);
});

test('인원 선택과 다음 버튼이 늦게 나타나도 기다린다', async () => {
  const page = await open({ delay: 1000 });
  const { slot } = await findSlot(page, URL_, target);
  assert.equal(await book(page, slot, opts), 'submitted');
});

test('신청 화면의 안내 문구를 완료로 착각하지 않는다', async () => {
  const page = await open({ notice: '예약 신청이 완료되면 알림을 보내드립니다' });
  const { slot } = await findSlot(page, URL_, target);
  await assert.rejects(book(page, slot, opts), NeedsHuman);
});
});
