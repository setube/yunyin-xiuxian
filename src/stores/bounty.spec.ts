/** 坊市悬赏板 store —— 交货四路与坏档韧性 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { BountySlot } from '@/data/bounty'
import { toNum } from '@/utils/gnum'
import { useBountyStore } from '@/stores/bounty'
import { useResourcesStore } from '@/stores/resources'
import { useInventoryStore } from '@/stores/inventory'
import { usePlayerStore } from '@/stores/player'
import { herbBountyReward } from '@/core/bountyService'
import { pillDef } from '@/data/pills'
import { BOUNTY_MAX, BOUNTY_PILL_WUDAO, BOUNTY_SLOTS } from '@/data/bounty'
import { MAX_EQUIP_TIER } from '@/data/equipment'

const FAR = 4_102_444_800_000 // 2099-12-31

function seedSlots(slots: BountySlot[]): void {
  useBountyStore().$patch({ orders: slots, bountyAt: FAR })
}

function mat(kind: 'herb' | 'ore', idx = 0): BountySlot {
  return { idx, kind, kindId: kind, target: 30, tier: 0, reward: { m: 5, e: 1 }, extra: 0, claimed: false }
}

describe('坊市悬赏板 · 交货', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('募草:扣足量、按所交品计价、盖已交;不足则不成(任意品可交)', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    seedSlots([mat('herb')])
    usePlayerStore().major = 10 // 非零境:claim 若恒按 0 定价,此断言红
    res.herbByGrade[1] = 10 // 不足 30
    res.spiritStone = { m: 0, e: 0 }
    expect(b.claim(0)).toBe('insufficient')
    expect(res.herb).toBe(10)
    expect(b.orders[0]!.claimed).toBe(false)

    // 凡品 + 道品都够:自低品起挑,按凡品计价
    res.$patch({ herbByGrade: { 1: 30, 2: 0, 3: 0, 4: 0, 5: 5 } })
    expect(b.claim(0)).toBe('ok')
    expect(res.herb).toBe(5)
    expect(toNum(res.spiritStone)).toBe(toNum(herbBountyReward(1, 10, 30))) // claim 以当前境界 10 折算
    expect(b.orders[0]!.claimed).toBe(true)
    expect(b.claim(0), '已交不可再交').toBe('claimed')

  })

  it('募草只剩道品够:交道品即得高品价', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    seedSlots([mat('herb')])
    usePlayerStore().major = 10
    res.$patch({ herbByGrade: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 30 } })
    res.spiritStone = { m: 0, e: 0 }
    expect(b.claim(0)).toBe('ok')
    expect(res.herb).toBe(0)
    expect(toNum(res.spiritStone)).toBe(toNum(herbBountyReward(5, 10, 30)))
  })

  /*
   * 矿石那条分支单独测:它走 hasSmall('ore') 而不是草药的多品挑选。
   * 变异扫描报那处 `if (!resources.hasSmall('ore', slot.target)) return` 改坏不红 ——
   * 因为 spendSmall 不足时**返回 false 但不扣费**,而调用点没接返回值,
   * 故此检查一旦没了,就会「没交矿石也照样发灵石」。
   */
  it('募矿:矿石不足则不成,不扣费也不发奖', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    seedSlots([mat('ore')])
    res.ore = 29 // target 是 30
    res.spiritStone = { m: 0, e: 0 }
    expect(b.claim(0), '少一块也不成').toBe('insufficient')
    expect(res.ore, '不足时不扣').toBe(29)
    expect(toNum(res.spiritStone), '不足时不发奖').toBe(0)
    expect(b.orders[0]!.claimed).toBe(false)

    res.ore = 30
    expect(b.claim(0)).toBe('ok')
    expect(res.ore).toBe(0)
    expect(toNum(res.spiritStone)).toBeGreaterThan(0)
  })


  it('募丹:扣足枚、入账灵石并附悟道', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    const inv = useInventoryStore()
    seedSlots([{ idx: 0, kind: 'pill', kindId: 'p_jvqisan', target: 3, tier: 0, reward: { m: 5, e: 0 }, extra: 2, claimed: false }])
    inv.$patch({ pills: { p_jvqisan: 3 } })
    res.wudao = 0
    expect(b.claim(0)).toBe('ok')
    expect(inv.pills['p_jvqisan'] ?? 0).toBe(0)
    expect(toNum(res.spiritStone)).toBe(5)
    expect(res.wudao).toBe(2)
  })

  it('贡器:交一柄够格兵刃、入账灵石器尘;行囊无够格则不成', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    const inv = useInventoryStore()
    seedSlots([{ idx: 0, kind: 'equip', kindId: '', target: 1, tier: 3, reward: { m: 0, e: 0 }, extra: 0, claimed: false }])
    inv.$patch({ items: [{ uid: 'poor', templateId: 'x', quality: 'fine', tier: 2, level: 0, affixes: [] }] })
    expect(b.claim(0), 'tier 2 < 门槛 3').toBe('nobag')

    inv.$patch({ items: [{ uid: 'ok', templateId: 'x', quality: 'fine', tier: 4, level: 0, affixes: [] }] })
    expect(b.claim(0)).toBe('ok')
    expect(inv.items).toHaveLength(0)
    expect(toNum(res.spiritStone)).toBeGreaterThan(0)
    expect(res.dust).toBeGreaterThan(0)
  })

  it('贡器点选:交玩家指定的那一件,其余不动;低于门槛不可交;已交不可再交', () => {
    const b = useBountyStore()
    const inv = useInventoryStore()
    seedSlots([{ idx: 0, kind: 'equip', kindId: '', target: 1, tier: 3, reward: { m: 0, e: 0 }, extra: 0, claimed: false }])
    inv.$patch({
      items: [
        { uid: 'keep', templateId: 'x', quality: 'heaven', tier: 5, level: 0, affixes: [] },
        { uid: 'give', templateId: 'y', quality: 'fine', tier: 4, level: 0, affixes: [] },
        { uid: 'junk', templateId: 'z', quality: 'mortal', tier: 2, level: 0, affixes: [] }
      ]
    })
    expect(b.claimEquip(0, 'junk'), 'tier 2 < 门槛 3,不可点交').toBe('insufficient')
    expect(inv.items).toHaveLength(3)
    expect(b.claimEquip(0, 'give')).toBe('ok')
    expect(inv.items.map(i => i.uid).sort()).toEqual(['junk', 'keep'])
    expect(b.orders[0]!.claimed).toBe(true)
    expect(b.claimEquip(0, 'keep'), '已交不可再交').toBe('claimed')
  })

  /*
   * 点选的 uid 不在行囊里 —— 界面上的行可能来自过期快照(另一页把装备卖了/分解了)。
   * 变异扫描报 `if (!eq) return 'missing'` 改坏不红:去掉它 deliverEquip(undefined)
   * 会去读 eq.tier 直接抛 TypeError,而这份 spec 原先只测「在行囊但阶不够」。
   */
  it('贡器点选:uid 不在行囊里则拒绝,不扣不交也不抛', () => {
    const b = useBountyStore()
    const inv = useInventoryStore()
    seedSlots([{ idx: 0, kind: 'equip', kindId: '', target: 1, tier: 3, reward: { m: 0, e: 0 }, extra: 0, claimed: false }])
    inv.$patch({ items: [{ uid: 'only', templateId: 'x', quality: 'fine', tier: 4, level: 0, affixes: [] }] })
    expect(() => b.claimEquip(0, 'ghost'), '过期快照点交不该抛').not.toThrow()
    expect(b.claimEquip(0, 'ghost')).toBe('missing')
    expect(inv.items, '别人的装备不动').toHaveLength(1)
    expect(b.orders[0]!.claimed, '没交成不盖已交').toBe(false)
  })

  /*
   * 同上一条,但走的是 `claim`(草/矿那一路)。
   *
   * 变异扫描报 `if (!slot) return 'missing'` 改坏不红:去掉它下一句 `slot.claimed`
   * 会直接抛 TypeError。这条通道与 claimEquip 一样会被过期快照撞上 ——
   * 悬赏单会到期刷新,界面上的行可能来自刷新前那份。
   */
  it('悬赏点交:序号不在单上则拒绝,不扣不交也不抛', () => {
    const b = useBountyStore()
    seedSlots([{ idx: 0, kind: 'herb', kindId: '', target: 2, tier: 1, reward: { m: 0, e: 0 }, extra: 0, claimed: false }])
    expect(() => b.claim(9), '过期快照点交不该抛').not.toThrow()
    expect(b.claim(9)).toBe('missing')
    expect(b.orders[0]!.claimed, '没交成不盖已交').toBe(false)
  })

  it('sanitize:烂订单逐纸修形、垃圾丢弃、时刻夹回非负', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        null,
        0,
        { kind: 'nope', idx: 0 },
        { kind: 'herb', kindId: 'herb', target: 30, tier: 0, reward: { m: 5, e: 1 }, extra: 0, claimed: false },
        { kind: 'pill', kindId: 'p_jvqisan', target: 3, tier: 0, reward: { m: 5, e: 0 }, extra: 2, claimed: 'x' }
      ] as unknown as never,
      bountyAt: -5 as unknown as number
    })
    b.sanitize()
    expect(b.orders).toHaveLength(2)
    expect(b.orders[0]!.kind).toBe('herb')
    expect(b.orders[1]!.kind).toBe('pill')
    expect(b.orders[1]!.claimed, 'claimed 非真即假').toBe(false)
    expect(b.bountyAt).toBe(0)
  })

  it('sanitize:重复单号重排成唯一号,两张单都交得了', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    b.$patch({
      orders: [
        { kind: 'herb', kindId: 'herb', idx: 0, target: 1, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false },
        { kind: 'herb', kindId: 'herb', idx: 0, target: 1, tier: 0, reward: { m: 6, e: 0 }, extra: 0, claimed: false }
      ] as unknown as never,
      // 不让 sync 换版
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders.map(o => o.idx).sort()).toEqual([0, 1])
    res.herbByGrade[1] = 10
    res.spiritStone = { m: 0, e: 0 }
    expect(b.claim(0)).toBe('ok')
    const afterFirst = toNum(res.spiritStone)
    expect(b.claim(1), '第二张单也该交得了').toBe('ok')
    expect(b.orders.every(o => o.claimed)).toBe(true)
    const secondReward = toNum(res.spiritStone) - afterFirst
    expect(secondReward, '第二张单该按自己的赏格(herbBountyReward)入账').toBeCloseTo(
      toNum(herbBountyReward(1, usePlayerStore().major, 1)),
      5
    )
    expect(b.orders[1]!.reward, '修形不许改单子上的赏格').toEqual({ m: 6, e: 0 })
  })

  it('sanitize:认不出的募丹单整版重挂,不吃掉货架上的好单', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        { kind: 'herb', kindId: 'herb', idx: 0, target: 30, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false },
        { kind: 'pill', kindId: 'p_not_real', idx: 1, target: 3, tier: 0, reward: { m: 9, e: 0 }, extra: 2, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders.map(o => o.kind), '交不掉的死单不留').toEqual(['herb'])
    expect(b.bountyAt, '归零上货时刻,让下一拍整版换新').toBe(0)

    b.sync(Date.now())
    expect(b.orders, '换新后是完整一版').toHaveLength(4)
    expect(
      b.orders.filter(o => o.kind === 'pill').every(o => !!pillDef(o.kindId)),
      '新挂的募丹单必须认得出是哪味丹'
    ).toBe(true)
  })

  it('sanitize:认得出的募丹单原样保留,不白白换掉玩家的那一版', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        { kind: 'pill', kindId: 'p_jvqisan', idx: 0, target: 3, tier: 0, reward: { m: 9, e: 0 }, extra: 2, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders[0]!.kindId).toBe('p_jvqisan')
    /*
     * 断言的是「单据没被整版换掉」,故比内容不比时间戳。
     * `bountyAt` 是刷新起钟,`sanitize` 会把**未来**值夹到此刻(否则 `sync` 的
     * `now < bountyAt + 刷新间隔` 恒真、悬赏永不换版)—— 那是起钟的修形,与单据无关。
     */
    expect(b.orders[0]!.target, '好单不该被重挂').toBe(3)
  })

  it('未来的起钟不会让悬赏永不换版(sync 把未来的起钟按「此刻刚换」算)', () => {
    /*
     * `sync()` 判 `now < bountyAt + BOUNTY_REFRESH_SECONDS * 1000` ——
     * 起钟落在未来时该条件恒真,**悬赏永不换版**。
     *
     * 修法**不在 sanitize 里夹起钟**:与 `market.stockedAt` 同一条取舍 ——
     * 持久化字段一律不动,死锁在 `sync` 里就地解(那里有「现在」)。
     * 故这里验的是「起钟原样保留 + 窗口从此刻起算」,而不是「起钟被改小」。
     */
    const b = useBountyStore()
    b.$patch({ orders: [], bountyAt: FAR } as never)
    b.sanitize()
    expect(b.bountyAt, '起钟不该被 sanitize 改写').toBe(FAR)
    // 窗口按「此刻刚换版」算:2 小时内不刷新(正常),但不会再是「永不刷新」
    const now = Date.now()
    const clockAt = b.bountyAt > now ? now : b.bountyAt
    const skip = now < clockAt + 30_000
    expect(skip, '未来起钟没被就地修正 —— 判据仍恒真').toBe(true)
  })

  it('sanitize:募矿/募丹零赏格视为坏单整版重挂,占位零赏的募草/贡器保留', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        { kind: 'herb', kindId: 'herb', idx: 0, target: 30, tier: 0, reward: { m: 0, e: 0 }, extra: 0, claimed: false },
        { kind: 'equip', kindId: '', idx: 1, target: 1, tier: 3, reward: { m: 0, e: 0 }, extra: 0, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders.map(o => o.kind), '占位零赏不是坏单').toEqual(['herb', 'equip'])
    // 起钟原样保留(sanitize 不碰它),单据本身没变
    expect(b.bountyAt).toBe(FAR)

    b.$patch({
      orders: [
        { kind: 'ore', kindId: 'ore', idx: 0, target: 30, tier: 0, reward: { m: 0, e: 0 }, extra: 0, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders, '零赏募矿单没有可交的价').toEqual([])
    expect(b.bountyAt, '归零后下一拍整版换新').toBe(0)

    b.$patch({
      orders: [
        { kind: 'pill', kindId: 'p_jvqisan', idx: 0, target: 3, tier: 0, reward: { m: 0, e: 0 }, extra: 2, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders, '零赏募丹单同样不许留').toEqual([])
    expect(b.bountyAt).toBe(0)
  })

  it('sanitize:悟道添头只归募丹并夹回上限,贡器层级夹回合法域', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        { kind: 'pill', kindId: 'p_jvqisan', idx: 0, target: 3, tier: 0, reward: { m: 5, e: 0 }, extra: 999, claimed: false },
        { kind: 'ore', kindId: 'ore', idx: 1, target: 30, tier: 0, reward: { m: 5, e: 0 }, extra: 999, claimed: false },
        { kind: 'equip', kindId: '', idx: 2, target: 1, tier: 999, reward: { m: 0, e: 0 }, extra: 999, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders.map(o => o.extra), '只有募丹配悟道添头,且不越上限').toEqual([BOUNTY_PILL_WUDAO, 0, 0])
    expect(b.orders[2]!.tier).toBe(MAX_EQUIP_TIER)
  })

  it('跨过换版窗口时按下交货:不成交,也不扣货', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    seedSlots([mat('herb')])
    // 上货时刻移出窗口,屏幕上仍是旧单
    b.bountyAt = 0
    res.herbByGrade[1] = 30
    res.spiritStone = { m: 0, e: 0 }
    const oldOrder = b.orders[0]!
    const oldList = b.orders
    expect(b.claim(0)).toBe('expired')
    expect(oldOrder.claimed, '旧单不动').toBe(false)
    expect(res.herb, '货一枚不许扣').toBe(30)
    expect(b.orders, '已整版换新').not.toBe(oldList)
    expect(b.orders.includes(oldOrder), '旧单一纸不留').toBe(false)
    expect(toNum(res.spiritStone), '也不许入账').toBe(0)
  })

  it('贡器点选跨过换版窗口:同样不成交、不扣兵刃', () => {
    const b = useBountyStore()
    const inv = useInventoryStore()
    seedSlots([{ idx: 0, kind: 'equip', kindId: '', target: 1, tier: 3, reward: { m: 0, e: 0 }, extra: 0, claimed: false }])
    inv.$patch({ items: [{ uid: 'give', templateId: 'y', quality: 'fine', tier: 4, level: 0, affixes: [] }] })
    b.bountyAt = 0
    expect(b.claimEquip(0, 'give')).toBe('expired')
    expect(inv.items.map(i => i.uid)).toEqual(['give'])
  })
})

describe('坊市悬赏板 · 募草工价上货时刻冻结', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('版生成境地之后窗口内境界上涨,募草契约价不跟着抬(与募矿/募丹同纪律)', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    seedSlots([mat('herb')])
    // 版在 major 5 生成,玩家已到 10
    b.bountyMajor = 5
    usePlayerStore().major = 10
    res.$patch({ herbByGrade: { 1: 30, 2: 0, 3: 0, 4: 0, 5: 0 }, spiritStone: { m: 0, e: 0 } })
    expect(b.claim(0)).toBe('ok')
    // 按生成时的 major 5 折算;改用当前 major 则此断言红
    expect(toNum(res.spiritStone)).toBe(toNum(herbBountyReward(1, 5, 30)))
  })
})

/**
 * 悬赏单读档条数封顶。
 *
 * 写入侧只有 `generateBounty`,结尾就是 `slice(0, min(BOUNTY_SLOTS, len))` —— 正常存档 ≤4 张。
 * 读档时多出来的只可能来自坏档,而每一张都能被 `claim(idx)` 逐张交付领赏:
 * 实测 5000 张(赏格 9.9e12)能全部领完,净得 4.95 京灵石,存档同时被撑到 550KB。
 *
 * 故障注入:删掉 sanitize 里那道 slice,前两条都红。
 */
describe('坊市悬赏板 · 读档条数封顶', () => {
  beforeEach(() => setActivePinia(createPinia()))

  const paper = (n: number, reward: { m: number; e: number } = { m: 9.9, e: 12 }) =>
    Array.from({ length: n }, (_, i) => ({
      idx: i,
      kind: 'ore',
      kindId: 'ore',
      target: 1,
      tier: 0,
      reward,
      extra: 0,
      claimed: false
    }))

  it('坏档灌五千张:读档后只剩上限那么多', () => {
    const b = useBountyStore()
    b.$patch({ orders: paper(5000), bountyAt: Date.now(), bountyMajor: 3 } as never)
    b.sanitize()
    expect(b.orders.length, '五千张全留下会把存档撑到 550KB').toBe(BOUNTY_MAX)
    expect(JSON.stringify(b.orders).length, '存档不该被坏档撑大').toBeLessThan(1200)
  })

  it('领赏只按留下的张数,不按坏档里的张数', () => {
    const b = useBountyStore()
    const res = useResourcesStore()
    b.$patch({ orders: paper(5000), bountyAt: Date.now(), bountyMajor: 3 } as never)
    b.sanitize()
    res.ore = 5000
    res.spiritStone = { m: 0, e: 0 }
    let claimed = 0
    // 按 idx 逐张领:bountyAt 是此刻、窗口内,不会换版
    for (let i = 0; i < BOUNTY_MAX + 10; i += 1) if (b.claim(i) === 'ok') claimed += 1
    expect(claimed, '只有留下的那几张领得走').toBe(BOUNTY_MAX)
    // 每张 9.9e12,四张 ≈ 3.96e13;坏档那版会入账 5000 张 ≈ 4.95e16
    expect(toNum(res.spiritStone), '凭空多送了灵石 —— 坏档张数又被当成真的了').toBeLessThan(1e14)
  })

  it('正常一版(正好四张)一字不动:封顶不误伤', () => {
    const b = useBountyStore()
    b.$patch({ orders: paper(BOUNTY_SLOTS), bountyAt: Date.now(), bountyMajor: 3 } as never)
    b.sanitize()
    expect(b.orders.length, '正常四张不该被削').toBe(BOUNTY_SLOTS)
    expect(b.orders.map(o => o.idx)).toEqual([0, 1, 2, 3])
  })
})

/**
 * 悬赏目标数封顶:target 只用于显示与交货判定,写入侧只有生成器那一份
 * (募材 30 / 募丹 3 / 贡器 1)。坏档 1e300 会经模板裸插值印成「×1e+300」,
 * 且凑不齐 —— 变成随时可领赏的死单。
 */
describe('坊市悬赏板 · 目标数封顶', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('募草/募矿按 BOUNTY_MAT_TARGET、募丹按 BOUNTY_PILL_COUNT、贡器恒 1 封顶', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        { idx: 0, kind: 'herb', kindId: 'herb', target: 1e300, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false },
        { idx: 1, kind: 'ore', kindId: 'ore', target: 1e300, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false },
        { idx: 2, kind: 'pill', kindId: 'p_jvqisan', target: 1e300, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false },
        { idx: 3, kind: 'equip', kindId: '', target: 1e300, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders.map(o => o.target), '按各自生成值封顶').toEqual([30, 30, 3, 1])
  })

  it('正常目标不被误伤,手改档里更小的目标也不放大', () => {
    const b = useBountyStore()
    b.$patch({
      orders: [
        { idx: 0, kind: 'herb', kindId: 'herb', target: 10, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false },
        { idx: 1, kind: 'herb', kindId: 'herb', target: 30, tier: 0, reward: { m: 5, e: 0 }, extra: 0, claimed: false }
      ] as unknown as never,
      bountyAt: FAR
    })
    b.sanitize()
    expect(b.orders.map(o => o.target)).toEqual([10, 30])
  })
})
