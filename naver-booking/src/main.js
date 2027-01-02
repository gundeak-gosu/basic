const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { chromium } = require('playwright');
const { validateConfig, parseKst, todayKst, fmt } = require('./logic');
const { NeedsHuman, findSlot, book } = require('./site');

const ROOT = path.join(__dirname, '..');
const file = (name) => path.join(ROOT, name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`[${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}] ${msg}`);

function loadConfig() {
  if (!fs.existsSync(file('config.json'))) throw new Error('config.json 이 없습니다. config.example.json 을 복사해서 채워주세요.');
  return validateConfig(JSON.parse(fs.readFileSync(file('config.json'), 'utf8')));
}

async function notify(config, msg) {
  log(`\x07${msg}`);
  if (!config.ntfyTopic) return;
  await fetch(`https://ntfy.sh/${config.ntfyTopic}`, { method: 'POST', body: msg, signal: AbortSignal.timeout(10000) })
    .catch((e) => log(`휴대폰 알림 실패: ${e.message}`));
}

const launch = () => chromium.launchPersistentContext(file('.profile'), {
  headless: false, locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: null,
});

async function pause(msg) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(`${msg}\n끝나면 여기서 Enter 를 누르세요. `);
  rl.close();
}

async function login() {
  const ctx = await launch();
  await (ctx.pages()[0] ?? await ctx.newPage()).goto('https://nid.naver.com/nidlogin.login');
  await pause('열린 창에서 직접 로그인하세요("로그인 상태 유지" 체크 권장). 비밀번호는 이 프로그램에 저장되지 않습니다.');
  await ctx.close();
}

// 한 번만 확인하고 자리 현황을 보여준다. 아무것도 예약하지 않는다.
async function check(config) {
  const ctx = await launch();
  const page = ctx.pages()[0] ?? await ctx.newPage();
  try {
    for (const target of config.targets) {
      const { slot, open, slots } = await findSlot(page, config.url, target);
      const free = slots.filter((s) => s.available).map((s) => `${s.meridiem ?? ''} ${s.text}`.replace(/\s+/g, ' ').trim());
      log(`${target.date} ${target.from}~${target.to}: ${!open ? '예약할 수 없는 날짜' : slot ? `가능 → ${fmt(slot.minutes)}` : '조건에 맞는 자리 없음'}`);
      if (open) log(`  읽은 시간 ${slots.length}개, 빈자리: ${free.join(', ') || '없음'}`);
      await sleep(2000);
    }
  } catch (e) {
    await page.screenshot({ path: file('last-page.png') }).catch(() => {});
    throw e;
  } finally { await ctx.close(); }
}

async function watch(config) {
  // 이미 신청한 기록이 있으면 중복 예약을 막는다.
  if (fs.existsSync(file('state.json'))) {
    throw new Error(`이미 예약을 신청한 기록이 있습니다: ${fs.readFileSync(file('state.json'), 'utf8')}\n새로 예약하려면 네이버 예약 내역을 확인한 뒤 state.json 을 지우세요.`);
  }
  const ctx = await launch();
  const page = ctx.pages()[0] ?? await ctx.newPage();
  try {
    const wait = config.openAt ? parseKst(config.openAt) - Date.now() : 0;
    if (wait > 0) { log(`${config.openAt} 까지 기다립니다.`); while (Date.now() < parseKst(config.openAt)) await sleep(Math.min(60000, Math.max(50, parseKst(config.openAt) - Date.now()))); }

    let failures = 0;
    for (;;) {
      const targets = config.targets.filter((t) => t.date >= todayKst());
      if (!targets.length) { await notify(config, '원하는 날짜가 모두 지나서 종료합니다.'); return; }
      let slot = null; let target; let failed = false;
      try {
        for (target of targets) {
          ({ slot } = await findSlot(page, config.url, target));
          if (slot) break;
          await sleep(2000);
        }
        failures = 0;
      } catch (e) {
        if (e instanceof NeedsHuman || page.isClosed() || ++failures >= 5) throw e;
        failed = true;
        log(`확인 실패(${failures}/5): ${e.message.split('\n')[0]}`);
      }
      if (slot) {
        const label = `${target.date} ${fmt(slot.minutes)}${config.people ? ` ${config.people}명` : ''}`;
        log(`자리 발견: ${label}`);
        const result = await book(page, slot, {
          ...config,
          beforeSubmit: () => fs.writeFileSync(file('state.json'), JSON.stringify({ slot: label, submittedAt: new Date().toISOString() })),
        });
        if (result === 'submitted') { await notify(config, `예약 신청 완료: ${label}`); return; }
        await notify(config, `자리를 찾았습니다: ${label}. 열린 창에서 신청 버튼을 눌러주세요.`);
        await pause('마지막 신청 버튼은 직접 눌러주세요.');
        return;
      }
      log(`${failed ? '' : '빈자리 없음. '}${config.intervalSec}초 뒤 다시 확인합니다.`);
      await sleep(config.intervalSec * 1000);
    }
  } catch (e) {
    if (page.isClosed()) throw e;
    await page.screenshot({ path: file('last-page.png') }).catch(() => {});
    await notify(config, e instanceof NeedsHuman ? e.message : `중단됨: ${e.message.split('\n')[0]}`);
    await pause('열린 창을 확인해 주세요.');
    process.exitCode = 1;
  } finally { await ctx.close().catch(() => {}); }
}

(async () => {
  const cmd = process.argv[2];
  if (cmd === 'login') return login();
  if (cmd === 'check') return check(loadConfig());
  if (cmd === 'watch') return watch(loadConfig());
  throw new Error('사용법: npm run login | check | watch');
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
