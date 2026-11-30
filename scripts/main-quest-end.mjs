/**
 * 主线已尽 · 真浏览器验收。
 *
 * 玩家反馈的原话是「更新后不停的报主线完成给奖励」。单测能证明 `mainIdx` 走到了终点,
 * 但那是直接调 `checkStateAchievements()`;这条走真引擎:注入一份「末章待领」的存档,
 * 进页面、等引擎自己跑若干拍,看提示条有没有被反复弹。
 *
 * 判据:
 *   一 末章那一次照样发 —— 修的是重复,不是不发;
 *   二 跨过引擎的周期性补扫间隔(30 秒)后,不得再弹新的「主线已成」;
 *   三 存档里的主线下标落到了链外那一格(修好之后才走得到的状态);
 *   四 修行志里报「主线已尽」;
 *   五 无运行时异常。
 *
 * 为什么把 `mainIdx` 停在末章:那正是玩家渡劫突破到混沌道祖时的存档形态 ——
 * 末章的条件刚刚成立、还没来得及判。从前这一格就是死循环的入口:
 * `advanceMain` 把下标夹在末章自己身上,末章的条件始终成立,于是每判一次发一次赏。
 *
 * 提示条按「**曾经出现过几个不同的**」计数,不按「眼下还剩几个」:
 * `ui.toast` 会把同文案的提示刷新到末尾而不是新起一条,但那条只在它还活着时去重 ——
 * 收起之后再发一次就是新的一条。于是「一直在发」会表现为计数持续上涨,而「只发一次」
 * 停在 1。数眼下剩几条则两种情形都是 0 或 1,分不开。
 *
 * 用法:node scripts/main-quest-end.mjs [--strict-dist] [--headed]
 */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import CryptoJS from 'crypto-js'
import { lateSlices, seedSave } from './lib/saveFixture.mjs'
import { requireDist } from './lib/requireDist.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const HEADED = process.argv.includes('--headed')

// 守卫须排在第一次用到 dist 之前:放到 `DIST` 常量之后,判据会认为「用过才问」
if (!requireDist('main-quest-end')) process.exit(1)

const DIST = join(ROOT, 'dist')

/** 与 `src/utils/storage.ts` 同一把密钥;存档加密不是安全边界,密钥本就随包分发 */
const SAVE_SECRET = 'yunyin-xiuxian::dao-in-the-clouds::v1'

/** 主线共 32 条(末章索引 31);读档自愈与 `advanceMain` 都以上界 = length 收口 */
const MAIN_QUEST_COUNT = 32

/**
 * 观察窗须跨过引擎的周期性补扫(`PERIODIC_CHECK_SEC` 是 30 秒),70 秒即跨过两拍。
 * 只盯一拍分不出「本来就只发一次」与「每拍都在发」。
 */
const OBSERVE_MS = 70_000

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
}

function startServer() {
  return new Promise(resolveServer => {
    const server = createServer((req, res) => {
      /*
       * `decodeURIComponent` 对非法的百分号转义会抛,而它排在下面那个 try 之外 ——
       * 一次畸形请求就能把 Node 进程带走,整份验收随之中断(且报出来的是脚本崩溃,
       * 看不出是浏览器请求错了)。故先把解码单独兜住,解不开按 400 回掉。
       */
      let url
      try {
        url = decodeURIComponent((req.url || '/').split('?')[0])
      } catch {
        res.writeHead(400).end('bad url')
        return
      }
      const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '')
      if (rel.includes('..')) {
        res.writeHead(400).end('bad path')
        return
      }
      let body
      try {
        body = readFileSync(join(DIST, rel))
      } catch {
        res.writeHead(404).end('not found')
        return
      }
      res.writeHead(200, {
        'content-type': MIME[extname(rel)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
        'content-length': body.length
      })
      res.end(body)
    })
    server.listen(0, '127.0.0.1', () => resolveServer(server))
  })
}

/**
 * 「末章待领」存档:境界已是混沌道祖(末章的条件),主线下标正指末章。
 *
 * 只改这两片,其余沿用 `lateSlices()` —— 那条存档路径本身已被十余份 QA 脚本走过。
 */
function endOfChainSlices() {
  const slices = lateSlices()
  return {
    ...slices,
    player: { ...slices.player, major: 20, sub: 9, exp: { m: 0, e: 0 } },
    quests: {
      counters: {},
      achieved: [],
      mainIdx: MAIN_QUEST_COUNT - 1,
      daily: { date: '', base: {}, done: [] },
      titlesOwned: [],
      collections: {
        equip: [],
        gongfa: [],
        pill: [],
        artifact: [],
        pet: [],
        event: [],
        talent: [],
        daolu: []
      },
      collectedAt: {},
      achievedAt: {}
    }
  }
}

/**
 * 提示条探针:把**出现过**的「主线已成」提示条逐个记下来。
 *
 * 每一条提示条是一个带 `key` 的 div,收起后从 DOM 移除;再发就是新的一个元素。
 * 用 WeakSet 按元素身份去重,得到的就是「一共弹过几次」。
 */
const MAIN_TOAST_SPY = () => {
  window.__mainToasts = []
  const seen = new WeakSet()
  const scan = () => {
    const host = document.querySelector('[role="status"]')
    if (!host) return
    for (const el of host.querySelectorAll(':scope > div')) {
      if (seen.has(el)) continue
      if (!(el.textContent ?? '').includes('主线已成')) continue
      seen.add(el)
      window.__mainToasts.push(el.textContent ?? '')
    }
  }
  // 初始化脚本早于 DOM 就位,`document.documentElement` 此刻可能还不存在
  const start = () => {
    new MutationObserver(scan).observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true
    })
    scan()
  }
  if (document.documentElement) start()
  else document.addEventListener('DOMContentLoaded', start, { once: true })
}

/** 自页面加载以来「主线已成」弹过几次 */
const mainToastCount = () => page.evaluate(() => (window.__mainToasts ?? []).length)

/** 存档里的主线下标(解密文后读);读不出来返回 null */
const savedMainIdx = () =>
  page.evaluate(secret => {
    const raw = localStorage.getItem('yunyin.quests')
    if (!raw) return null
    return raw
  }).then(raw => {
    if (!raw || !raw.startsWith('U2FsdGVkX1')) return null
    try {
      const plain = CryptoJS.AES.decrypt(raw, SAVE_SECRET).toString(CryptoJS.enc.Utf8)
      return JSON.parse(plain).mainIdx ?? null
    } catch {
      return null
    }
  })

const failures = []
function judge(ok, label, detail) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(label)
}

const server = await startServer()
const origin = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ headless: !HEADED })
const context = await browser.newContext({ viewport: { width: 375, height: 812 } })
const page = await context.newPage()

try {
  await context.addInitScript(MAIN_TOAST_SPY)
  await seedSave(context, endOfChainSlices())
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)))

  await page.goto(origin, { waitUntil: 'networkidle' })

  // 等首屏那几拍跑完:`engine.start()` 里就有一次补扫,末章在这一刻领赏
  await page.waitForTimeout(8_000)

  const firstCount = await mainToastCount()
  judge(firstCount >= 1, '末章那一次照样发赏', `启动以来弹过 ${firstCount} 次`)

  await page.waitForTimeout(OBSERVE_MS)
  const lateCount = await mainToastCount()
  judge(lateCount === firstCount, '观察窗内不再重复播报', `从 ${firstCount} 次涨到 ${lateCount} 次`)

  const idx = await savedMainIdx()
  judge(idx === MAIN_QUEST_COUNT, '存档里的主线下标落到链外那一格', `mainIdx = ${idx}`)

  // 主线读数在「修行志」弹窗里:不点开这扇窗,页面上读不到
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('修行志'))
    btn?.click()
  })
  await page.waitForTimeout(800)
  const panelText = await page.evaluate(() => document.body.innerText)
  judge(panelText.includes('主线已尽'), '修行志里报「主线已尽」', '')

  judge(errors.length === 0, '无运行时异常', errors.slice(0, 2).join(' | '))
} finally {
  await context.close()
  await browser.close()
  server.close()
}

if (failures.length > 0) {
  console.error(`\n失败 ${failures.length} 项:${failures.join('、')}`)
  process.exit(1)
}
console.log('\n主线已尽验收通过')
