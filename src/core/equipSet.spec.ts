/** 装备共鸣:机制组合而非数值堆叠 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { activeSets, setCounts, hasActiveSet, equipSetDef, ASTRAL_SET_SHIELD, ACCESSORY_SET_LIFESTEAL } from './equipSet'
import { EQUIPMENT_TEMPLATES } from '@/data/equipment'
import { stripHtmlComments } from '@/testing/sourceText'
import type { EquipmentInstance, QualityId } from '@/types'

function inst(uid: string, templateId: string): EquipmentInstance {
  return { uid, templateId, quality: 'fine' as QualityId, tier: 3, level: 0, affixes: [] }
}

describe('装备共鸣(equipSet)', () => {
  it('组定义完整:铁壁/星斗,含机制钩子', () => {
    expect(equipSetDef('s_tiebi')?.hook).toBe('ironwall')
    expect(equipSetDef('s_xingdou')?.hook).toBe('astral')
  })

  it('同 set 两件触发共鸣,单件不触发', () => {
    const one = [inst('a', 'w_xuantie')]
    expect(activeSets(one).length).toBe(0)
    const two = [inst('a', 'w_xuantie'), inst('b', 'h_xuantie')]
    const sets = activeSets(two)
    expect(sets.length).toBe(1)
    expect(sets[0]!.id).toBe('s_tiebi')
    expect(hasActiveSet(two, 'ironwall')).toBe(true)
  })

  it('饰品三件套(妖庭)三件触发、两件不触发,钩子走吸血', () => {
    expect(equipSetDef('s_yaoting')?.hook).toBe('peishi')
    expect(equipSetDef('s_yaoting')?.required).toBe(3)
    const two = [inst('a', 'n_yaoting'), inst('b', 'r_yaoting')]
    expect(activeSets(two).some(s => s.id === 's_yaoting')).toBe(false)
    const three = [inst('a', 'n_yaoting'), inst('b', 'r_yaoting'), inst('c', 'tl_yaoting')]
    expect(setCounts(three).get('s_yaoting')).toBe(3)
    expect(hasActiveSet(three, 'peishi')).toBe(true)
    // 效果文案与吸血常量同源
    expect(equipSetDef('s_yaoting')!.effectDesc).toContain(String(Math.round(ACCESSORY_SET_LIFESTEAL * 100)))
    expect(equipSetDef('s_yaoting')!.effectDesc).toContain('转化为生命')
  })

  it('不同 set 互不干扰,各自计件', () => {
    const mixed = [inst('a', 'w_xuantie'), inst('b', 'h_xuantie'), inst('c', 'h_xingchen'), inst('d', 'b_xingluo')]
    const sets = activeSets(mixed)
    expect(sets.length).toBe(2)
  })

  it('已装备统计正确(未装备的不计)', () => {
    const counts = setCounts([inst('a', 'w_xuantie'), inst('b', 'b_xuanwu')])
    expect(counts.get('s_tiebi')).toBe(2)
  })

  it('每件带 set 的装备都指向一个真实存在的共鸣定义', () => {
    // 套件未登记,共鸣静默失效
    for (const t of EQUIPMENT_TEMPLATES) {
      if (!t.set) continue
      const def = equipSetDef(t.set)
      expect(def, `${t.name}(${t.id}) 引用了不存在的共鸣 ${t.set}`).toBeDefined()
      expect(def!.effectDesc.length).toBeGreaterThan(0)
    }
  })

  it('astral 护盾百分比与 ASTRAL_SET_SHIELD 同源,不手抄 5%', () => {
    expect(equipSetDef('s_xingdou')!.effectDesc).toContain(String(Math.round(ASTRAL_SET_SHIELD * 100)))
    expect(equipSetDef('s_xianjia')!.effectDesc).toContain('护盾+')
    const src = readFileSync(resolve(__dirname, './equipSet.ts'), 'utf8')
    expect(src).toContain('astralShieldDesc(')
    expect(src).not.toContain('护盾+5%')
  })

  it('每个共鸣都有足够多的部件可以真的触发(不能是凑不齐的空套)', () => {
    const pieces = new Map<string, number>()
    for (const t of EQUIPMENT_TEMPLATES) {
      if (!t.set) continue
      pieces.set(t.set, (pieces.get(t.set) ?? 0) + 1)
    }
    for (const [setId, n] of pieces) {
      const def = equipSetDef(setId)!
      expect(n, `${def.name} 只有 ${n} 件,达不到触发所需的 ${def.required} 件`).toBeGreaterThanOrEqual(def.required)
    }
  })
  /** 故障注入:把小标题改成「同组两件即共鸣」,本用例红 */
  it('共鸣段小标题不写死件数(有三件套在)', () => {
    // 阳性对照:件数不止一种,否则本条空集假绿
    const ids = [...new Set(EQUIPMENT_TEMPLATES.map(t => t.set).filter((x): x is string => !!x))]
    const requireds = ids.map(id => equipSetDef(id)!.required)
    expect(requireds.length, '共鸣定义不该是空的').toBeGreaterThan(1)
    expect(new Set(requireds).size, '所有共鸣要的件数都是一种,这条就钉不住什么').toBeGreaterThan(1)
    expect(Math.max(...requireds), '要有三件套在,这条才有意义').toBeGreaterThan(2)
    // 只查渲染行:先剥掉 <!-- --> 注释,否则注释里的措辞会让断言假绿
    const raw = readFileSync(resolve(__dirname, '../views/InventoryView.vue'), 'utf8')
    const body = stripHtmlComments(raw)
    const row = body.split('\n').find(l => l.includes('>装备共鸣'))
    expect(row, '渲染出来的小标题那一行找不到 —— 结构变了?').toBeTruthy()
    expect(row, '小标题又把件数写死了').not.toContain('同组两件即共鸣')
    expect(row, '小标题不写任何件数').not.toMatch(/[两三\d]\s*件/)
    expect(body, '件数走逐行读数 N/所需').toContain('{{ s.count }}/{{ s.def.required }}')
  })
})
