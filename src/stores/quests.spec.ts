/** 图鉴收录时间打点测试 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useQuestsStore } from '@/stores/quests'
import { useResourcesStore } from '@/stores/resources'
import { toNum } from '@/utils/gnum'
import { DAILY_TASKS, MAIN_QUESTS } from '@/data/quests'
import { ACHIEVEMENTS } from '@/data/achievements'
import { track } from '@/core/progress'
import { MAX_MAJOR } from '@/data/realms'
import { todayStr } from '@/utils/time'

describe('图鉴收录', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('首次收录记下时间戳,重复收录不覆盖', () => {
    const quests = useQuestsStore()
    const before = Date.now()
    expect(quests.collect('gongfa', 'gf-test')).toBe(true)
    const stamp = quests.collectedAt['gongfa:gf-test']
    expect(stamp).toBeGreaterThanOrEqual(before)

    expect(quests.collect('gongfa', 'gf-test')).toBe(false)
    expect(quests.collectedAt['gongfa:gf-test']).toBe(stamp)
  })

  it('不同类别互不串扰', () => {
    const quests = useQuestsStore()
    quests.collect('equip', 'same-id')
    quests.collect('pill', 'same-id')
    expect(quests.collections.equip).toContain('same-id')
    expect(quests.collections.pill).toContain('same-id')
    expect(quests.collectedAt['equip:same-id']).toBeDefined()
    expect(quests.collectedAt['pill:same-id']).toBeDefined()
  })

  it('野类别与空 id 不收录、不抛错', () => {
    const quests = useQuestsStore()
    expect(quests.collect('ghost' as never, 'x')).toBe(false)
    expect(quests.collect('equip', '')).toBe(false)
    expect(quests.collectedAt).toEqual({})
  })
})

describe('成就达成时刻', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('首次达成记下时间戳,重复达成不覆盖、不重记', () => {
    const quests = useQuestsStore()
    const before = Date.now()
    expect(quests.unlockAchievement('a_test')).toBe(true)
    const stamp = quests.achievedAt['a_test']
    expect(stamp).toBeGreaterThanOrEqual(before)
    // 重复达成:不重记,保持最初那刻
    expect(quests.unlockAchievement('a_test')).toBe(false)
    expect(quests.achievedAt['a_test']).toBe(stamp)
    expect(quests.achieved).toContain('a_test')
  })
})

/** 成就/名号/图鉴是集合语义:坏档同一条写两遍时,界面按 Set 只画一枚,计数按 `.length` 会多报 */
describe('sanitize:计数器巨值要归零,不能白送成就', () => {
  beforeEach(() => setActivePinia(createPinia()))

  /*
   * 计数器是**成就/任务/日课三处的判定依据**,不只是显示值。
   * `asNumberRecord` 只挡非有限值与负数,不管上界 —— 坏档写 `kills: 1e300`
   * 会原样留下,而 `evalCond` 的判据是 `counter(key) >= cond.value`,
   * 于是**一次解锁全部计数类成就**(实测 5 个),日课也一并判为达成。
   *
   * 超出上界归零而不是夹到上界:夹到一亿仍是「远超所有成就阈值」的合法读数,
   * 判据照样全过。归零才表达「这条读数不可信」。
   */
  it('巨值归零,不再解锁计数类成就', () => {
    const quests = useQuestsStore()
    quests.$patch({ counters: { kills: 1e300 } } as never)
    quests.sanitize()
    expect(quests.counters.kills, '巨值没被归零 —— 成就判据会全过').toBe(0)
  })

  it('日课基线是巨值时回落当前累计,delta 不会是负数', () => {
    /*
     * 基线与计数器是同一类判定依据:`dailyDelta = counters - base`。
     * 坏档写 `base.kills: 1e300` 时 delta 恒为极大负数,日课**永远做不完**。
     * 巨值按「基线缺失」处理(回落当前累计,今天从此刻开始算)——
     * 归零反而会让 delta 变成历史累计,那是另一条已知的白送路径。
     */
    const quests = useQuestsStore()
    quests.$patch({
      counters: { kills: 500 },
      daily: { date: todayStr(), base: { kills: 1e300 }, done: [] }
    } as never)
    quests.sanitize()
    expect(quests.daily.base.kills, '巨值基线没被处理').toBe(500)
    expect(quests.dailyDelta('kills'), 'delta 成了负数,日课永远做不完').toBe(0)
  })

  it('健康的日课基线原样保留', () => {
    const quests = useQuestsStore()
    quests.$patch({
      counters: { kills: 510 },
      daily: { date: todayStr(), base: { kills: 500 }, done: [] }
    } as never)
    quests.sanitize()
    expect(quests.daily.base.kills).toBe(500)
    expect(quests.dailyDelta('kills')).toBe(10)
  })

  it('正常计数原样保留', () => {
    const quests = useQuestsStore()
    quests.$patch({ counters: { kills: 500, battles: 12 } } as never)
    quests.sanitize()
    expect(quests.counters.kills).toBe(500)
    expect(quests.counters.battles).toBe(12)
  })
})

describe('sanitize:重复条目不再把计数撑破', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('成就/日课/名号/图鉴同一条写两遍,计数与列表一致', () => {
    const quests = useQuestsStore()
    quests.$patch({
      achieved: ['a_r0', 'a_r0'],
      daily: { date: '2026-10-20', base: {}, done: ['d_kill', 'd_kill'] },
      titlesOwned: ['ti_churu', 'ti_churu'],
      // 夹具 id 必须是数据表里真有的:`sanitize` 与 achieved / titlesOwned 同口径滤掉表外 id
      // (见下面「图鉴的野 id」那条),写 e1 / p1 会被正确清掉
      collections: { equip: ['w_zhuqing', 'w_zhuqing'], gongfa: ['m_taixuan', 'm_taixuan'], pill: [], artifact: [], pet: ['pet_qingyu', 'pet_qingyu'], event: [], talent: [] }
    } as never)
    quests.sanitize()
    expect(quests.achieved, '成就同一条只留一次').toEqual(['a_r0'])
    expect(quests.daily.done, '日课同一条只留一次').toEqual(['d_kill'])
    expect(quests.titlesOwned, '名号同一条只留一次').toEqual(['ti_churu'])
    expect(quests.collections.equip, '装备图鉴去重').toEqual(['w_zhuqing'])
    expect(quests.collections.gongfa, '功法图鉴去重').toEqual(['m_taixuan'])
    expect(quests.collections.pet, '灵兽册去重后不会画两行同 key').toEqual(['pet_qingyu'])
  })

  /**
   * 日课的 done 也要按任务目录过滤。
   *
   * 写入路径(completeDaily)有 `DAILY_TASKS.some(t => t.id === taskId)` 这道闸,
   * 读档路径原先只去重 —— 手改存档塞 10 万条假 id 后 $state 到 1.29MB,存档顶到配额。
   * 同函数里 achieved / titlesOwned 早就按各自目录过滤了,只有 done 漏着。
   */
  it('读档时日课 done 里认不得的任务 id 被清掉', () => {
    const quests = useQuestsStore()
    const fake = Array.from({ length: 100000 }, (_, i) => `fake_${i}`)
    quests.$patch({ daily: { date: '2026-11-08', base: {}, done: fake } } as never)
    quests.sanitize()
    expect(quests.daily.done.length, '认不得的任务 id 不该留在 done').toBeLessThan(100)
    expect(JSON.stringify(quests.$state).length, '坏档把 state 撑爆了').toBeLessThan(5000)
  })

  it('认不出的成就/名号 id 清掉,不再虚增「N/总数」', () => {
    const quests = useQuestsStore()
    quests.$patch({
      achieved: ['a_r0', 'a_ghost'],
      titlesOwned: ['ti_churu', 'ti_ghost']
    } as never)
    quests.sanitize()
    expect(quests.achieved, '野成就画不出来,也不该占一格计数').toEqual(['a_r0'])
    expect(quests.titlesOwned, '野名号不产生词条,也不该占一格计数').toEqual(['ti_churu'])
  })
})

/** 扩界须同步往下铺主线节点 */
describe('主线任务链覆盖', () => {
  it('每一个大境界都有对应的主线节点,且最后一个落在当前最高境界', () => {
    const questRealms = MAIN_QUESTS.filter(q => q.cond.type === 'realm').map(q => (q.cond as { major: number }).major)
    for (let major = 1; major <= MAX_MAJOR; major += 1) {
      expect(questRealms, `第 ${major} 个大境界没有主线节点`).toContain(major)
    }
    expect(Math.max(...questRealms), '主线终点未抵达当前最高境界').toBe(MAX_MAJOR)
  })

  it('主线 id 全局唯一,奖励/描述不缺', () => {
    expect(new Set(MAIN_QUESTS.map(q => q.id)).size).toBe(MAIN_QUESTS.length)
    for (const q of MAIN_QUESTS) {
      expect(q.name.length).toBeGreaterThan(0)
      expect(q.desc.length).toBeGreaterThan(0)
    }
  })

  it('每日任务仍为三条(扩界不得挤占日课)', () => {
    expect(DAILY_TASKS.length).toBeGreaterThanOrEqual(3)
  })
})

describe('任务与日课公共写入边界', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('计数器只收有限正数:NaN/Infinity/负数/零都不污染 dailyDelta', () => {
    const quests = useQuestsStore()
    quests.inc('kills', 3)
    for (const n of [NaN, Infinity, -5, 0]) quests.inc('kills', n)
    expect(quests.counter('kills')).toBe(3)
    expect(quests.dailyDelta('kills')).toBe(3)
  })

  it('主线推进止于终点:推成 length 后 currentMainQuest=undefined,再推不再前进', () => {
    const quests = useQuestsStore()
    quests.$patch({ mainIdx: MAIN_QUESTS.length - 1 })
    quests.advanceMain()
    expect(quests.mainIdx, '末章领完须走到「已尽」这一格').toBe(MAIN_QUESTS.length)
    expect(quests.currentMainQuest).toBeUndefined()
    quests.advanceMain()
    quests.advanceMain()
    expect(quests.mainIdx, '已尽之后再推不得越界').toBe(MAIN_QUESTS.length)
  })

  it('日课标记只认目录并去重:野 id 与重复写入都不进 done', () => {
    const quests = useQuestsStore()
    quests.markDailyDone(DAILY_TASKS[0]!.id)
    quests.markDailyDone(DAILY_TASKS[0]!.id)
    quests.markDailyDone('d_ghost')
    expect(quests.daily.done).toEqual([DAILY_TASKS[0]!.id])
  })
})

/** 日课领奖与跨日重置:checkDaily(progress)随 track 判达标并发奖,engine 换日调 rolloverDailyIfNeeded */
describe('每日任务领奖与跨日重置(daily)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  // 清掉成就/主线一次性赏钱,免得 checkAchievements 混进灵石差
  function seedDay(date: string): void {
    useQuestsStore().$patch({ achieved: ACHIEVEMENTS.map(a => a.id), mainIdx: MAIN_QUESTS.length - 1 })
    useQuestsStore().rolloverDaily(date)
  }

  it('当日达标:领奖一次(d_kill 入 done、灵石入账);同日再杀不再加倍', () => {
    seedDay('2026-10-10')
    const q = useQuestsStore()
    const r = useResourcesStore()
    const stone0 = toNum(r.spiritStone)
    track('kills', 15)
    expect(q.daily.done).toContain('d_kill')
    const after1 = toNum(r.spiritStone)
    expect(after1).toBeGreaterThan(stone0) // 领到 stoneTier 20
    track('kills', 15) // 同一天再达标:done 已含
    const after2 = toNum(r.spiritStone)
    expect(after2).toBe(after1) // 不重复领
  })

  it('跨日重置:done 清空、base 重设;再达标可再领(跨日重领)', () => {
    seedDay('2026-10-10')
    const q = useQuestsStore()
    const r = useResourcesStore()
    track('kills', 15)
    const day1 = toNum(r.spiritStone)
    expect(q.daily.done).toContain('d_kill')
    q.rolloverDaily('2026-10-11') // 次日
    expect(q.daily.done).toEqual([])
    track('kills', 15)
    expect(q.daily.done).toContain('d_kill')
    expect(toNum(r.spiritStone)).toBeGreaterThan(day1)
  })

  it('当日不足门槛不领;凑够才领(dailyDelta 门槛)', () => {
    seedDay('2026-10-10')
    const q = useQuestsStore()
    track('kills', 10)
    expect(q.daily.done).not.toContain('d_kill')
    track('kills', 5)
    expect(q.daily.done).toContain('d_kill')
  })

  it('跨日后 dailyDelta 只算新一天,不把前一天进度并进来', () => {
    seedDay('2026-10-10')
    const q = useQuestsStore()
    track('kills', 15) // counters.kills=15
    q.rolloverDaily('2026-10-11') // base.kills=15
    expect(q.dailyDelta('kills')).toBe(0)
    track('kills', 3)
    expect(q.dailyDelta('kills')).toBe(3)
  })
})

/**
 * 日课基线坏档。
 *
 * dailyDelta = counters − base。base 被读成空记录(坏档、手改存档、字段改名)而
 * date 恰好还是今天时,delta 就等于**历史累计** —— 于是 checkDaily 一开局就把
 * 所有日课判为达成,白送全天奖励并刷一串 toast。
 * 实测 counters.kills=500、base={} 时 delta 是 500,而正确值应为 0。
 */
describe('日课基线坏档', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('base 缺失时把当前累计当基线,delta 归零而不是等于历史累计', () => {
    const q = useQuestsStore()
    q.counters = { kills: 500 } as never
    q.daily = { date: todayStr(), base: {} as never, done: [] }
    q.sanitize()
    expect(q.dailyDelta('kills'), 'base 丢了就把历史累计算成今日进度,日课会一开局全白送').toBe(0)
  })

  it('base 非空时原样保留,不被重置', () => {
    const q = useQuestsStore()
    q.counters = { kills: 500 } as never
    q.daily = { date: todayStr(), base: { kills: 480 } as never, done: [] }
    q.sanitize()
    expect(q.dailyDelta('kills'), '正常档的基线被冲掉了').toBe(20)
  })
})

/**
 * 日课记录里的 `date` 要截断。
 *
 * 它的合法形只有「YYYY-M-D」(最长 10 字符),而坏档能塞几十万字符 ——
 * 存档逐字节爆量(与 `records.note` 那次「塞 10 万字 → $state 100343 字节」同一回事)。
 * 这条记录不参与任何展示,只经 `dayStrToNum` 的正则解析;截短后正则不匹配,
 * 按「没有记录」翻日 —— 与坏值同一条退路。
 *
 * 故障注入:去掉 `.slice(0, 16)` → 本条红。
 */
describe('日课 · 日期串长度', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('超长日期截断,正常日期原样保留', () => {
    const q = useQuestsStore()
    q.daily = { date: 'x'.repeat(100_000), base: {}, done: [] } as never
    q.sanitize()
    expect(q.daily.date.length, '日期串没截断 —— 存档会被撑爆').toBeLessThanOrEqual(16)

    q.daily = { date: '2026-11-15', base: {}, done: [] } as never
    q.sanitize()
    expect(q.daily.date, '正常日期被误伤').toBe('2026-11-15')
  })
})

/**
 * 图鉴的野 id 也按目录过滤 —— 与日课 done、名号、成就同口径。
 *
 * 写入侧 `collect(category, id)` 的 id 全来自数据表,表外只可能来自坏档;
 * 而收藏册每一处展示都是「拿表逐条比对」(codexOwnedCount、CollectionView 的 entries),
 * 表外 id 既不显示也不计入「已收 N」—— 唯一作用是把存档撑大:
 * 实测十万条野 id 让存档涨到 1.29MB,而那一页一个字都不会多出来。
 *
 * 同函数里 achieved / titlesOwned / daily.done 早就按各自目录滤过(见上面那两条),
 * 只有图鉴漏着 —— 这条补的就是那处遗漏。
 *
 * 故障注入:把 dedupe 的 `.filter(...)` 去掉,第一条红。
 */
describe('收藏册 · 表外 id 读档时清掉', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('十万条野 id 全清,存档不被撑大', () => {
    const quests = useQuestsStore()
    const wild = Array.from({ length: 100000 }, (_, i) => `wild_${i}`)
    quests.$patch({ collections: { equip: wild, gongfa: [], pill: [], artifact: [], pet: [], event: [], talent: [], daolu: [] } } as never)
    quests.sanitize()
    expect(quests.collections.equip.length, '表外 id 既不显示也不计数,没有理由留在存档里').toBe(0)
    expect(JSON.stringify(quests.$state).length, '坏档把 state 撑爆了').toBeLessThan(5000)
  })

  it('同一张表里的真 id 照留,不误伤', () => {
    const quests = useQuestsStore()
    quests.$patch({
      collections: {
        equip: ['w_zhuqing', 'wild_x', 'muzan_ghost'],
        gongfa: ['m_taixuan'],
        pill: ['p_jvqisan', 'no_such_pill'],
        artifact: [], pet: [], event: [], talent: [], daolu: []
      }
    } as never)
    quests.sanitize()
    expect(quests.collections.equip, '只留装备表里真有的那一个').toEqual(['w_zhuqing'])
    expect(quests.collections.gongfa).toEqual(['m_taixuan'])
    expect(quests.collections.pill, '丹方同理').toEqual(['p_jvqisan'])
  })
})

/**
 * 两张时间戳表按「还留着的键」清 —— 它们是图鉴与成就的配套索引。
 *
 * 上一轮把图鉴里的表外 id 与成就里的野 id 清掉了,却漏了 `collectedAt` / `achievedAt`:
 * `asNumberRecord` 只挡非有限值与负数,不管键,键数也没有上界。
 * 实测各灌十万个野键,sanitize 之后 state 仍是 6.38MB ——
 * 而这两张表只用来显示「收录时间」「达成于」,键不在集合里就永远画不出来。
 *
 * 故障注入:把两行 keepOnly 换回 `asNumberRecord(...)`,第一条红。
 */
describe('收藏册 · 时间戳表按留下的键清', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('十万个野键全清,state 不再被撑大', () => {
    const quests = useQuestsStore()
    const collected = Object.fromEntries(Array.from({ length: 100_000 }, (_, i) => [`equip:wild_${i}`, Date.now()]))
    const achieved = Object.fromEntries(Array.from({ length: 100_000 }, (_, i) => [`wild_ach_${i}`, Date.now()]))
    quests.$patch({ collectedAt: collected, achievedAt: achieved } as never)
    quests.sanitize()
    expect(Object.keys(quests.collectedAt).length, '键不在图鉴里,这一行永远画不出来').toBe(0)
    expect(Object.keys(quests.achievedAt).length, '键不是成就 id,永远画不出来').toBe(0)
    expect(JSON.stringify(quests.$state).length, '坏档把 state 撑爆了').toBeLessThan(5000)
  })

  it('留得下的条目,时间戳照留;类别写错的键清掉', () => {
    const quests = useQuestsStore()
    const now = Date.now()
    quests.$patch({
      collections: { equip: ['w_zhuqing'], gongfa: [], pill: [], artifact: [], pet: [], event: [], talent: [], daolu: [] },
      achieved: ['a_r0'],
      collectedAt: {
        'equip:w_zhuqing': now,
        'pill:w_zhuqing': now, // 类别写错:装备 id 挂在丹方下
        'equip:wild_x': now
      },
      achievedAt: { a_r0: now, wild_ach: now }
    } as never)
    quests.sanitize()
    expect(Object.keys(quests.collectedAt), '只该留下「这一类 + 这个 id」都对得上的那条').toEqual(['equip:w_zhuqing'])
    expect(Object.keys(quests.achievedAt)).toEqual(['a_r0'])
  })

  it('时间戳本身仍按数值钳:负数归零,不是删键', () => {
    const quests = useQuestsStore()
    quests.$patch({
      collections: { equip: ['w_zhuqing'], gongfa: [], pill: [], artifact: [], pet: [], event: [], talent: [], daolu: [] },
      collectedAt: { 'equip:w_zhuqing': -5 }
    } as never)
    quests.sanitize()
    // asNumberRecord 的既有语义:非有限值与负数归零 —— 键留着,值可信
    expect(quests.collectedAt['equip:w_zhuqing']).toBe(0)
  })
})

/**
 * 计数器表里的野键读档时清掉。
 *
 * `inc()` 的 key 是编译期联合类型 `CounterKey`,而**运行时一个字都不剩** ——
 * 读档时原本无从判断一个键认不认得,于是坏档能塞任意多键:
 * 实测十万个野键 → `$state` 3.18MB、`sanitize` 自己跑 398ms,而这一步在启动路径上。
 * 野键既不参与 `evalCond`(`counter(key)` 只按已知键查)也不显示,唯一作用是撑大存档。
 *
 * 认得哪些键由 `types` 里的 `COUNTER_KEYS` 数组给出(手写);
 * 覆盖是否完整由 `counterKeysCoverage.spec` 从源码里的 track 调用核。
 * 故障注入:去掉 `.filter(([k]) => COUNTER_KEYS.has(...))`,第一条红。
 */
describe('计数器 · 野键读档时清掉', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('十万个野键全清,state 不再被撑大', () => {
    const quests = useQuestsStore()
    const ghost = Object.fromEntries(Array.from({ length: 100_000 }, (_, i) => [`ghost_${i}`, 1]))
    quests.$patch({ counters: ghost } as never)
    quests.sanitize()
    const left = Object.keys((quests.$state as { counters: Record<string, number> }).counters)
    expect(left.filter(k => k.startsWith('ghost_')), '野键一个都不许留').toEqual([])
    expect(JSON.stringify(quests.$state).length, '坏档把 state 撑爆了').toBeLessThan(2000)
  })

  it('真计数器照留 —— 含那些只记账、没有成就读它的键', () => {
    const quests = useQuestsStore()
    /*
     * `battles` 与 `pillsFailed` 被 `track()` 写着,却不在任何成就/主线/日课的条件里 ——
     * 它们的键只能从源码的 track 调用扫出来。若表只读数据表,这两个会被当野键清掉。
     */
    quests.$patch({ counters: { kills: 42, battles: 7, pillsFailed: 3, ghost_x: 99 } } as never)
    quests.sanitize()
    const c = (quests.$state as { counters: Record<string, number> }).counters
    expect(c.kills, '有成就读它的键照留').toBe(42)
    expect(c.battles, '只记账、无成就读的键也要留 —— 它由源码 track 调用扫出').toBe(7)
    expect(c.pillsFailed, '同上').toBe(3)
    expect(c.ghost_x, '野键该没了').toBeUndefined()
  })

  it('越界仍归零(既有语义不变)', () => {
    const quests = useQuestsStore()
    quests.$patch({ counters: { kills: 1e300 } } as never)
    quests.sanitize()
    const c = (quests.$state as { counters: Record<string, number> }).counters
    expect(c.kills, '越界仍归零,不是夹到上界').toBe(0)
  })
})

/**
 * 日课基线与誓约基线也要按键表过滤 —— 评审指出(PR #632)。
 *
 * `asNumberRecord` 收任意键,而 `hasBase` 只看「有没有键」:坏档在同一天塞进
 * 一大批**值合法**的野键,`hasBase` 仍为真、那批键原样留下 ——
 * 主计数器表过滤了、这两处没过滤,存档照样被撑大。
 *
 * 故障注入:把 daily.base 那层 filter 去掉,第一条红。
 */
describe('基线表 · 野键同样要清', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('daily.base 的野键被清,真计数键照留', () => {
    const quests = useQuestsStore()
    const ghost = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`ghost_${i}`, 1]))
    quests.$patch({ daily: { date: '2026-11-22', base: { ...ghost, kills: 5 }, done: [] } } as never)
    quests.sanitize()
    const base = (quests.daily as { base: Record<string, number> }).base
    expect(Object.keys(base).filter(k => k.startsWith('ghost_')), '野键一个都不许留').toEqual([])
    expect(base.kills, '真计数键照留').toBe(5)
  })
})
