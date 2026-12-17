import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DAO_PATHS } from '@/data/endgame'
import { GONGFA_BRANCHES } from '@/data/gongfaBranches'
import { modsText } from '@/data/statNames'
import { TRANSFER_LABELS } from './affixTransferText'

const read = (rel: string): string => readFileSync(resolve(__dirname, '..', rel), 'utf8')

describe('不可逆确认要看见真正规则', () => {
  it('定下道途时把 deepText 一并摆上,长生印不留在卡片背面', () => {
    const src = readFileSync(resolve(__dirname, '../views/CelestialView.vue'), 'utf8')
    expect(src).toContain('pendingDao.deepText')
    const longevity = DAO_PATHS.find(d => d.id === 'longevity')!
    expect(longevity.deepText.join('')).toContain('4%')
    expect(longevity.ruleText.join('')).not.toContain('4%')
  })

  it('功法择道确认写出词条,不只报名字', () => {
    const src = readFileSync(resolve(__dirname, '../components/cultivation/GongfaDialog.vue'), 'utf8')
    expect(src).toContain('modsText(gongfaBranchDef(branchConfirm)!.mods)')
    const branch = GONGFA_BRANCHES[0]!
    expect(modsText(branch.mods).length).toBeGreaterThan(0)
  })
})

describe('不可逆确认的两次点击各写什么', () => {
  /**
   * 同一族两步确认,确认词须是「确认+动词」、取消词须是「再想想」。
   * 故障注入:把任一取消词改成「取消」,本用例红。
   */
  const FAMILY: Array<[string, string[]]> = [
    ['views/BuildView.vue', ['确认删除']],
    ['components/equipment/EquipmentDetailDialog.vue', ['确认分解']],
    ['views/SoulsView.vue', ['确认散去', '确认凝炼']],
    ['components/celestial/ExpeditionPanel.vue', ['确认返还']],
    ['components/celestial/MarksPanel.vue', ['确认重写']],
    ['components/celestial/FurnaceDialog.vue', ['确认熔尽']],
    // 确认词随第一步的动词(重铸词条 → 确认重铸 / 开 洗 → 确认开洗)
    ['components/equipment/EquipReforgeFooter.vue', ['确认重铸']],
    ['components/equipment/AutoReforgePanel.vue', ['确认开洗']],
    /*
     * 下面三个也是两步确认的不可逆操作,原先漏在这份清单外 ——
     * 补登记之前,谁把它们的确认词改成「取消 / 算了」都不会有判据红。
     * 排除项:ExitConfirmDialog(退出游戏不是不可逆:进度已保存、离线照常),
     * WelcomeView 的导入弹窗(取消词合规但确认钮是「选择存档文件」,属选择而非确认)。
     */
    ['components/character/RebirthDialog.vue', ['确认立契']],
    ['components/market/MarketSellSection.vue', ['确认售尽']],
    ['components/settings/SettingsSaveSection.vue', ['确认清空']]
  ]
  const CANCEL_BANNED = ['确 散', '凝 炼', '分解?', '确信删除', '>算了<', '>取 消<', '>取消<']

  it('确认词带「确认」,取消词不带别的说法', () => {
    for (const [rel, words] of FAMILY) {
      const src = read(rel)
      for (const word of words) expect(src, `${rel} 少了「${word}」`).toContain(word)
      for (const banned of CANCEL_BANNED) expect(src, `${rel} 仍有旧写法「${banned}」`).not.toContain(banned)
      expect(src, `${rel} 的取消词须是「再想想」`).toContain('再想想')
    }
  })

  it('词条转移的取消钮同一个说法', () => {
    expect(TRANSFER_LABELS.confirm).toBe('确认转移')
    expect(TRANSFER_LABELS.cancel).toBe('再想想')
  })

  /** 「炼满」一次点掉几十炉,与「分解/散去」同族。故障注入:把第一步改成直接 runCraftFull,本用例红。 */
  it('开炉的「炼满」先摆总账,第二步才真开炉', () => {
    const src = read('components/inventory/BrewingDialog.vue')
    expect(src, '第一步只立起确认态').toContain('@click="pillFullId = r.def.id"')
    // 第二步开的是 plan.batch(封顶 CRAFT_BATCH_MAX),不是 plan.rounds ——
    // rounds 是「材料够多少炉」,坏档能给到 2.5e11,照它开一次要跑几十分钟
    expect(src, '第二步才走 runCraftFull').toContain('runCraftFull(r.def.id, r.plan.batch)')
    expect(src, '取消词与同族一致').toContain('再想想')
  })

  /** 弹窗在行囊页常驻、只切 open,确认态须随关闭复位。故障注入:删掉 watch 里的复位,本用例红。 */
  it('开炉弹窗关闭即撤销「炼满」确认态', () => {
    const src = read('components/inventory/BrewingDialog.vue')
    expect(src, '须监听弹窗开关').toContain('() => props.open')
    expect(src, '关闭时撤销确认态').toContain('if (!open) pillFullId.value = null')
  })

  /**
   * 同一类残留:收纳弹窗常驻行囊页、只切开关,「清理化尘」确认态原先只在点确认后复位。
   * 点「清理化尘」后关窗再开,直接停在确认页。
   */
  it('收纳弹窗关闭即撤销「清理化尘」确认态', () => {
    const src = read('components/inventory/DismantleDialog.vue')
    expect(src, '须监听 smartOpen').toContain('() => props.smartOpen')
    expect(src, '关闭时撤销确认态').toContain('if (!open) cleanConfirm.value = false')
    expect(src, 'props 须赋变量才能 watch').toContain('const props = defineProps<')
  })

  /** 熔炉弹窗:全熔确认态(meltAllArm)原先不在关窗复位之列。 */
  it('熔炉弹窗关闭同时撤销「确认熔尽」与全熔确认态', () => {
    const src = read('components/celestial/FurnaceDialog.vue')
    // 只看 watch 回调体内:文件别处(doMeltAll)本来就有同一句,查全文件会空转
    const watchAt = src.indexOf('() => props.open,')
    expect(watchAt, '找不到监听弹窗开关的 watch').toBeGreaterThan(-1)
    const body = src.slice(watchAt, src.indexOf('\n)', watchAt))
    expect(body, '关闭时撤销「确认熔尽」').toContain('furnaceConfirm.value = null')
    expect(body, '关闭时撤销全熔确认态').toContain('meltAllArm.value = false')
    expect(body, '须判弹窗已关').toContain('if (!open)')
  })

  /** 器魂页三扇弹窗:close 只切开关,二步确认态原先随开关残留到下一次打开。 */
  it('器魂页弹窗关闭即撤销散去 / 清理散置 / 凝炼确认态', () => {
    const src = read('views/SoulsView.vue')
    // 复位语句在 doDissolve / doRefine / doClearIdle 里本来就有,须限定在各自的 watch 回调体内
    const idleAt = src.indexOf('watch(idleOpen, open =>')
    expect(idleAt, '找不到监听闲置弹窗开关的 watch').toBeGreaterThan(-1)
    const idleBody = src.slice(idleAt, src.indexOf('\n  })', idleAt))
    expect(idleBody, '须判弹窗已关').toContain('if (!open)')
    expect(idleBody, '关闲置弹窗时清散去确认').toContain('pendingDissolveUid.value = null')
    expect(idleBody, '关闲置弹窗时清清理散置确认').toContain('clearIdleArm.value = false')
    const forgeAt = src.indexOf('watch(forgeOpen, open =>')
    expect(forgeAt, '找不到监听凝炼弹窗开关的 watch').toBeGreaterThan(-1)
    const forgeBody = src.slice(forgeAt, src.indexOf('\n  })', forgeAt))
    expect(forgeBody, '关凝炼弹窗时清凝炼确认').toContain('pendingRefineUid.value = null')
  })

  /**
   * 远征准备:择门是这一次出发的选择,openPrep 只重置了契约、漏了门。
   * 中道而返确认态也只在真点确认后清 —— 换了新一趟远征,确认钮还立着。
   */
  it('远征准备重置时也清奇门;远征换趟撤销「确认返还」', () => {
    const prep = read('components/celestial/ExpeditionPanel.vue')
    expect(prep, 'openPrep 须重置 prepGate').toContain('prepGate.value = null')
    const openAt = prep.indexOf('function openPrep(')
    const prepAt = prep.indexOf('prepGate.value = null', openAt)
    const endAt = prep.indexOf('\n  }', openAt)
    expect(prepAt, 'prepGate 重置须在 openPrep 内').toBeGreaterThan(-1)
    expect(prepAt, 'prepGate 重置须在 openPrep 内').toBeLessThan(endAt)
    /*
     * 复位语句在 abandonRun 里本来就有,`() => endgame.worldRun` 在 run 的 computed 里也有 ——
     * 查全文件会空转,须限定在这两处各自的函数体 / watch 回调里。
     */
    const watchAt = prep.indexOf('() => endgame.worldRun,\n')
    expect(watchAt, '找不到监听 worldRun 的 watch').toBeGreaterThan(-1)
    const watchBody = prep.slice(watchAt, prep.indexOf('\n  )', watchAt))
    expect(watchBody, 'worldRun 变化时撤确认态').toContain('abandonConfirm.value = false')
    const pickAt = prep.indexOf('function pickNode(')
    const pickBody = prep.slice(pickAt, prep.indexOf('\n  }', pickAt))
    expect(pickBody, '选了节点即撤确认态').toContain('abandonConfirm.value = false')
    const bossAt = prep.indexOf('function fightBoss(')
    const bossBody = prep.slice(bossAt, prep.indexOf('\n  }', bossAt))
    expect(bossBody, '打了首领即撤确认态').toContain('abandonConfirm.value = false')
  })

  /** 装备详情换件复位原先漏了自动重铸面板的展开态。 */
  it('装备详情换件/关闭时复位自动重铸展开态', () => {
    const src = read('components/equipment/EquipmentDetailDialog.vue')
    const watchAt = src.indexOf('() => inst.value?.uid,')
    const body = src.slice(watchAt, watchAt + 260)
    expect(body, '自动重铸展开态须随换件复位').toContain('autoOpen.value = false')
  })

  /** 故障注入:把第一步的 cleanConfirm = true 改成直接 smartClean(),本用例红。 */
  it('收纳的整包清理先列名单,第二步才化尘', () => {
    const src = read('components/inventory/DismantleDialog.vue')
    expect(src, '第一步只立起确认态').toContain('@click="cleanConfirm = true"')
    expect(src, '第二步才真清理').toContain('@click="smartClean()"')
    expect(src, '确认页须摆出名单与收益').toContain('batchYieldText(cleanYield)')
    expect(src, '取消词与同族一致').toContain('再想想')
  })

  /** 故障注入:把第一步改成直接 runBatchUpgrade,本用例红。 */
  it('装备连升先摆总账,第二步才动手', () => {
    const src = read('components/equipment/UpgradePanel.vue')
    expect(src, '第一步只立起确认态').toContain('@click="batchConfirm = inst.uid"')
    expect(src, '第二步才真连升').toContain('@click="runBatchUpgrade"')
    expect(src, '取消词与同族一致').toContain('再想想')
  })

  /** 故障注入:把第一步改成直接 doReforge,本用例红。 */
  it('重铸先摆价签,第二步才重掷', () => {
    const src = read('components/equipment/EquipReforgeFooter.vue')
    expect(src, '第一步只立起确认态').toContain('@click="reforgeArm = inst?.uid ?? null"')
    expect(src, '第二步才真重铸').toContain('@click="doReforge"')
    expect(src, '取消词与同族一致').toContain('再想想')
  })

  /**
   * 道痕表新痕插头部、重写一次就会补一条新痕:按行号记的确认态会挪到另一条。
   * 故障注入:把 rewriteConfirm === mark 改成 === i,本用例红。
   */
  it('忆战重写的确认态按道痕身份记,不按行号', () => {
    const src = read('components/celestial/MarksPanel.vue')
    // 行数组把痕本身带在 row.mark 上,确认态比的仍是那条痕(不是行号)
    expect(src, '确认态须按那条痕本身比对').toContain('rewriteConfirm === row.mark')
    expect(src, '武装须写入那条痕本身').toContain('rewriteConfirm = row.mark')
    expect(src, '列表键也不该拿行号当身份').not.toContain('v-for="(mark, i) in endgame.marks"')
    // 阳性:列表键按痕的身份,不按下标
    expect(src, '列表键按痕的身份').toContain('`${row.mark.at}|${row.mark.targetId}|${row.mark.life}`')
    expect(src, '重写确认态须记道痕本身,不再记行号').toContain(
      'const rewriteConfirm = ref<(typeof endgame.marks)[number] | null>(null)'
    )
  })

  /**
   * 同一毫秒可以落两条痕(远征/试炼批量结算、读档夹具),落痕时刻 `at` 不能当身份。
   * 故障注入:把 pickCompare 改成按 at 找,本用例红。
   */
  it('构筑对照的选中态按道痕本身记,不按落痕时刻', () => {
    const src = read('views/BuildView.vue')
    expect(src, '选中态须记道痕本身').toContain(
      'const compareAt = ref<(typeof endgame.marks)[number] | null>(null)'
    )
    expect(src, '点哪条就传哪条').toContain('function pickCompare(mark: (typeof endgame.marks)[number]): void')
    expect(src, '不该再按落痕时刻回查道痕').not.toContain('endgame.marks.find(m => m.at === at)')
    expect(src, '高亮也不该按落痕时刻比').not.toContain('compareAt === c.at')
  })


  /**
   * 「复述动作」这一族不受「确认+动词」约束。
   *
   * AGENTS.md 明确把它们列为例外:连 升 / 连 投 / 连 炼 / 开 炉 ×N / 清理化尘 / 改 立 ——
   * 这些钮的正文本身就在复述这一步做什么,再加「确认」反而啰嗦。
   * 此前 spec 完全没有记录它们,于是「谁是例外」只活在文档里:
   * 有人把「连 升」改成「确认连升」不会有任何提示,反之把某处普通钮改成「连 升」也不会。
   *
   * 本条把六个落点逐一钉住:既确认它们仍用复述动作写法,
   * 也确认它们和「再想想」成对出现(两步确认的结构没变)。
   */
  const BATCH_FAMILY: Array<[string, string]> = [
    ['components/dongfu/BuildingCard.vue', '连 升'],
    ['components/equipment/UpgradePanel.vue', '连 升'],
    ['components/dongfu/VeinInvestCard.vue', '连 投'],
    ['components/inventory/ArtifactPanel.vue', '连 炼'],
    /*
     * 开炉这一步现在分两种写法(见下面那条):料在封顶内是「确认炼满」,
     * 超了是「接连开炉 ×N」—— 后者不写「炼满」,因为那一下并没有把料炼完。
     * 这里只钉「复述动作」这一族的存在,具体分叉由下一条管。
     */
    ['components/inventory/BrewingDialog.vue', '开 炉 ×'],
    ['components/inventory/DismantleDialog.vue', '清理化尘'],
    ['views/SoulsView.vue', '清理散置']
  ]

  /**
   * 开炉那一步的动作词按实情分叉 —— 判据钉住这个分叉本身。
   *
   * 「炼 满」承诺的是「把料炼完」。加了 CRAFT_BATCH_MAX 之后,料超过 500 炉时那一下
   * 只开 500 炉,而上一行正写着「可炼 25000 炉」—— 名不副实。故:
   *   · 料在封顶内 → 「炼 满 ×N」/「确认炼满」(确实炼完)
   *   · 料超封顶   → 「一 炉 ×N」/「接连开炉 ×N」(只复述这一下做多少)
   * 故障注入:把两处三元去掉、恒写「炼 满」,本条红。
   */
  it('开炉的动作词按「这一下能否炼完」分叉,不写名不副实的「炼满」', () => {
    const src = read('components/inventory/BrewingDialog.vue')
    expect(src, '第一步的动作词该按 batch < rounds 分叉').toContain('r.plan.batch < r.plan.rounds')
    expect(src, '料够炼完时仍要写「炼 满」').toContain('`炼 满 ×${r.plan.batch}`')
    /*
     * 料炼不完时用规范里的复述动作「开 炉 ×N」(AGENTS.md 不可逆操作那族),
     * 不自造同义词 —— 评审指出过,我先前写的「一 炉」「接连开炉」不在规范内。
     */
    expect(src, '料炼不完时该用规范动作「开 炉 ×N」').toContain('`开 炉 ×${r.plan.batch}`')
    // 只查按钮正文:注释里提到旧写法是说明来历,不算违规
    const buttons = [...src.matchAll(/>([^<>]*)<\/button>/g)].map(m => m[1]!).join('\n')
    expect(buttons, '不许自造同义动作词').not.toContain('一 炉')
    expect(buttons, '不许自造同义动作词').not.toContain('接连开炉')
    expect(src, '确认态同样按分叉写').toContain("'确认炼满'")
  })

  it('复述动作族的六个落点都用复述写法,且与「再想想」成对', () => {
    for (const [rel, word] of BATCH_FAMILY) {
      const src = read(rel)
      expect(src, `${rel} 少了复述动作「${word}」`).toContain(word)
      expect(src, `${rel} 缺「再想想」,两步确认的结构破了`).toContain('再想想')
      expect(src, `${rel} 不该给复述动作加「确认」前缀`).not.toContain(`确认${word.replace(' ', '')}`)
    }
  })

  /**
   * 全仓静态按钮的主词都守「2~6 汉字」。
   *
   * AGENTS.md 第 9 条给了上限(按钮主词 2~6 个汉字,主词后的代价/拒因不计),
   * 但此前只有「复述动作族」那几个固定词被钉住 —— 也就是新写一枚按钮时没有任何人拦。
   * 实测现状 140 枚静态按钮全部合规(最长的是「选择存档文件」「转为镇压收益」各 6 字),
   * 这条只是把已经做到的事固定下来,防的是以后有人顺手写一句长话上去。
   *
   * 主词的取法:去掉括号拒因(全角/半角)、去掉「·」之后的代价、去掉箭头与空格。
   * 含插值({{ }})的按钮跳过 —— 那类文案由各自的 text 函数管,静态扫不到。
   */
  it('全仓静态按钮的主词都不超过 6 个汉字', () => {
    const ROOTS = ['components', 'views']
    const files: string[] = []
    const walk = (dir: string): void => {
      for (const ent of readdirSync(resolve(__dirname, '..', dir), { withFileTypes: true })) {
        const rel = `${dir}/${ent.name}`
        if (ent.isDirectory()) walk(rel)
        else if (ent.name.endsWith('.vue')) files.push(rel)
      }
    }
    for (const r of ROOTS) walk(r)
    // 防空转:扫不到文件时下面的 offenders 恒空
    expect(files.length, '一个 .vue 都没扫到,判据空转').toBeGreaterThan(50)

    const offenders: string[] = []
    let checked = 0
    for (const rel of files) {
      const src = readFileSync(resolve(__dirname, '..', rel), 'utf8')
      const tpl = src.includes('</script>') ? src.split('</script>')[0]! : src
      for (const m of tpl.matchAll(/<button[^>]*>([^<]{1,60})<\/button>/g)) {
        const raw = (m[1] ?? '').trim()
        if (!raw || raw.includes('{{')) continue
        // 主词:括号之前、圆点之前
        const main = raw.split(/[（(·|]/)[0]!.replace(/[\s→»«]/g, '')
        const n = (main.match(/[\u4e00-\u9fff]/g) ?? []).length
        if (n === 0) continue
        checked += 1
        if (n > 6) offenders.push(`${rel} 「${raw.slice(0, 20)}」主词 ${n} 字`)
      }
    }
    expect(checked, '一枚静态按钮都没量到,判据空转').toBeGreaterThan(80)
    expect(offenders, '按钮主词超过 6 汉字 —— 该拆短或把代价挪到按钮外').toEqual([])
  })

  it('复述动作族的正文都很短(它们不是句子)', () => {
    // 「连 升」4 字符、「清理化尘」4 字,都远在「按钮主词 2~6 汉字」之内
    for (const [rel, word] of BATCH_FAMILY) {
      expect(word.replace(/\s/g, '').length, `${rel} 的「${word}」超过 6 字,该重新措辞`).toBeLessThanOrEqual(6)
    }
  })

  /**
   * 复述动作**整族都带字间空格**。
   *
   * 空格是排版的一部分(AGENTS.md 第 9 条:按汉字计,「应 战」中间的空格不算字数)。
   * 这一族原本只在两字动词上写了空格:连 升 / 连 投 / 连 炼 / 开 炉 / 收 炉 / 收 下 …
   * 而 `BrewingDialog` 的「连炼 ×5」漏了 —— 同一个动词在两页之间是两种写法,
   * 且它右边紧挨着写对了的「炼 满 ×N」,同屏就不一致。
   *
   * 判据:凡是带「连」「开 炉」这类批处理动词的按钮正文,动词内部必须有空格。
   * 故障注入:把「连 炼 ×5」改回「连炼 ×5」,本条红。
   */
  it('批处理动词的字间空格不缺(连 炼 / 开 炉 / 炼 满)', () => {
    const VERBS = ['连炼', '开炉', '炼满', '连升', '连投']
    const files = ['components/inventory/BrewingDialog.vue', 'components/inventory/ArtifactPanel.vue', 'components/dongfu/BuildingCard.vue', 'components/equipment/UpgradePanel.vue', 'components/dongfu/VeinInvestCard.vue']
    const bad: string[] = []
    for (const rel of files) {
      const src = read(rel)
      for (const v of VERBS) {
        // 只查按钮正文里的写法;说明性文字(「连炼结果与连点一致」)是散文,不管
        for (const m of src.matchAll(new RegExp(`>([^<>]*${v}[^<>]*)</button>`, 'g'))) {
          bad.push(`${rel}: «${m[1]!.trim()}» 应为「${v[0]} ${v[1]}…」`)
        }
      }
    }
    expect(bad, `这些按钮的动词缺字间空格:\n${bad.join('\n')}`).toEqual([])
  })
})
