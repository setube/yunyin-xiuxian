import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVENTS } from '@/data/events'
import { stoneByTier } from '@/core/formulas'
import { formatGN } from '@/utils/format'
import { choiceHintText } from './eventText'

describe('choiceHintText', () => {
  it('同一花费只报一个数,竞拍那种高低价报区间', () => {
    const merchant = EVENTS.find(e => e.id === 'ev_merchant')!
    const buy = merchant.choices[0]!
    const text = choiceHintText(buy, 3)
    expect(text).toBe(`花费灵石 ${formatGN(stoneByTier(3, 30))}`)
    expect(text).not.toContain('需要灵石')

    const auction = EVENTS.find(e => e.id === 'ev_yaodan_auction')!
    const bid = auction.choices[0]!
    const bidText = choiceHintText(bid, 4)
    expect(bidText).toContain(formatGN(stoneByTier(4, 60)))
    expect(bidText).toContain(formatGN(stoneByTier(4, 80)))
    expect(bidText.startsWith('花费灵石')).toBe(true)
    const tea = EVENTS.find(e => e.id === 'ev_border_stall')!
    const pay = tea.choices.find(c => c.cond?.type === 'stone')!
    expect(choiceHintText(pay, 2)).toContain('可能花费灵石')
  })

  it('际遇弹窗用算出来的提示,不再直接渲染手写 hint', () => {
    const src = readFileSync(resolve(__dirname, '../components/adventure/EventDialog.vue'), 'utf8')
    expect(src).toContain('choiceHintText(choice, tier)')
    expect(src).not.toContain('choice.hint')
  })

  /**
   * 新事件到来时须把上一件的结算结果清掉。
   * 原先 watch(pendingEventId) 只更新 tier/lastTitle/narrative,不清 result ——
   * 玩家停在旧结果页时来了新事件,标题换成新事件、正文还是旧结果,且结果页压着新抉择页。
   */
  it('新事件到来时清掉上一件的 result', () => {
    const src = readFileSync(resolve(__dirname, '../components/adventure/EventDialog.vue'), 'utf8')
    const watchAt = src.indexOf('() => adventure.pendingEventId,')
    expect(watchAt, '找不到 pendingEventId 的 watcher').toBeGreaterThan(-1)
    // 切到该 watcher 块结尾(同缩进的 `  )`),不按固定字数切 —— 注释一长就截不到后面
    const body = src.slice(watchAt, src.indexOf('\n  )', watchAt))
    expect(body, '找不到 watcher 结尾').toContain('tierId.value = eventTierOf(id)')
    expect(body, '判空之后须清旧结果').toMatch(/if\s*\(!id\)\s*return[\s\S]*?result\.value = null/)
    // 清结果须排在新事件信息之前:先清再立,不会出现「新标题 + 旧结果」那一帧
    const clearAt = body.indexOf('result.value = null')
    const tierAt = body.indexOf('tierId.value = eventTierOf(id)')
    expect(clearAt, '清旧结果须在算档位之前').toBeLessThan(tierAt)
  })
})
