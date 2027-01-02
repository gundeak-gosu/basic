const test = require('node:test');
const assert = require('node:assert/strict');
const { validateConfig, parseSlotTime, pickSlot, parseKst, todayKst } = require('../src/logic');

const ok = { url: 'https://booking.naver.com/booking/6/bizes/1/items/2', targets: [{ date: '2027-01-16', from: '18:00', to: '20:00' }] };

test('설정 검증', () => {
  assert.equal(validateConfig(ok).autoSubmit, false);
  for (const bad of [
    { url: 'https://example.com/items/1' }, { url: 'https://booking.naver.com/booking/6/bizes/1' },
    { targets: [] }, { targets: [{ date: '2027-02-30', from: '18:00', to: '20:00' }] },
    { targets: [{ date: '2027-01-16', from: '20:00', to: '18:00' }] },
    { intervalSec: 29 }, { intervalSec: 3e6 }, { people: 0 }, { openAt: '내일' }, { autoSubmit: 'false' }, { ntfyTopic: 'a/b' },
  ]) assert.throws(() => validateConfig({ ...ok, ...bad }), /config\.json/, JSON.stringify(bad));
});

test('시간 해석', () => {
  assert.equal(parseSlotTime('오후 6:30'), 18 * 60 + 30);
  assert.equal(parseSlotTime('6:30', '오후'), 18 * 60 + 30);
  assert.equal(parseSlotTime('18:30', '오후'), 18 * 60 + 30);
  assert.equal(parseSlotTime('12:00', '오후'), 720);
  assert.equal(parseSlotTime('12:00', '오전'), 0);
  assert.equal(parseSlotTime('매진'), null);
});

test('조건에 맞는 가장 이른 빈자리', () => {
  const s = (text, available = true) => ({ text, meridiem: '오후', available });
  const t = ok.targets[0];
  assert.equal(pickSlot([s('8:00'), s('6:00', false), s('7:00'), s('5:00')], t).minutes, 19 * 60);
  assert.equal(pickSlot([s('5:00'), s('8:30')], t), null);
});

test('한국 시간', () => {
  assert.equal(parseKst('2027-01-10 10:00'), Date.UTC(2027, 0, 10, 1));
  assert.equal(todayKst(Date.UTC(2027, 0, 9, 15)), '2027-01-10');
});
