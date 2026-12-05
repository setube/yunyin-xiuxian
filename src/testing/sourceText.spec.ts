/**
 * 源码文本剥离工具:`src` 下几十份审计用例都靠它把注释从断言原料里去掉。
 *
 * 故障注入:把 `stripHtmlComments` 改回单次 `replace` —— 第一条红。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  blankHtmlComments,
  scriptBlockOf,
  stripBlockComments,
  stripHtmlComments,
  stripHtmlTags,
  stripLineComments,
  stripSourceComments,
  templateOf
} from './sourceText'

describe('源码文本剥离 · 模板注释', () => {
  it('给定多个注释,当剥离时,则全部去掉', () => {
    expect(stripHtmlComments('前<!--x-->中<!--y-->后')).toBe('前中后')
  })

  /*
   * 这条要的是「剥到稳定」,所以夹具必须是一条**单次替换吃不完**的写法。
   * `<!--<!--a-->` 不行:正则一路吃到唯一的结束标记,单次就把整串吃光了,
   * 把它写回单次替换这条照样绿 —— 那样的用例钉不住任何东西。
   * 这里让第一段注释的结尾直接接上第二段的开头,剥掉第一段之后才露出第二段。
   */
  it('给定剥掉一段后才露出下一段的注释,当剥离时,则残片也不留', () => {
    expect(stripHtmlComments('<<!-- 一 -->!-- 二 -->')).toBe('')
  })

  it('给定没有注释的源码,当剥离时,则原文不动', () => {
    expect(stripHtmlComments('<div>a</div>')).toBe('<div>a</div>')
  })
})

describe('源码文本剥离 · 等长留白', () => {
  it('给定注释,当留白时,则字符数不变、换行保留', () => {
    const src = 'a<!-- x -->b\nc'
    // 注释那 10 个字符原地换成空格:行号与列号都不挪
    expect(blankHtmlComments(src)).toBe('a' + ' '.repeat(10) + 'b\nc')
    expect(blankHtmlComments(src).length).toBe(src.length)
  })
})

describe('源码文本剥离 · 三种注释', () => {
  it('给定模板注释、块注释与行注释混排,当剥离时,则三者都不留', () => {
    const src = ['<!-- 模板 -->', '/* 块 */', 'const a = 1 // 行', 'const b = 2'].join('\n')
    expect(stripSourceComments(src)).toBe(['', '', 'const a = 1 ', 'const b = 2'].join('\n'))
  })

  it('给定一次剥离会拼出另一种注释的写法,当剥离时,则残片也不留', () => {
    /*
     * 模板注释那段先跑,认不出这段;块注释那段吃掉中间的 `/*x*\/` 之后,
     * 剩下的 `<!` 与 `-->` 正好拼成一个完整的模板注释 —— 只剥一轮会把它留下。
     * 故障注入:把 stripSourceComments 改回「各剥一次」,本条红。
     */
    expect(stripSourceComments('const a = 1 <!/*x*/-->旧写法-->')).toBe('const a = 1 ')
  })

  it('给定带协议头的字符串,当剥行注释时,则冒号后的双斜杠保留', () => {
    expect(stripLineComments("const u = 'https://example.com/x'")).toBe("const u = 'https://example.com/x'")
    expect(stripBlockComments('/* a */ code')).toBe(' code')
  })
})

describe('源码文本剥离 · 标签', () => {
  it('给定标签与文字交错,当剥标签时,则只留标签之间的文字', () => {
    expect(stripHtmlTags('<span>修为</span><b>未至</b>圆满')).toBe('修为未至圆满')
  })

  it('给定带属性与插值记号的标签,当剥标签时,则属性一并去掉、文字留下', () => {
    expect(stripHtmlTags('<button :disabled="ok" title="分解">分解{{ n }}</button>')).toBe('分解{{ n }}')
  })
})

describe('源码文本剥离 · 脚本块与模板', () => {
  it('给定单文件组件,当取脚本块时,则只返回脚本正文', () => {
    const vue = '<template><p>x</p></template>\n<script setup lang="ts">const a = 1</script>'
    expect(scriptBlockOf('A.vue', vue)).toBe('const a = 1')
  })

  it('给定单文件组件,当取模板时,则脚本块整块去掉', () => {
    const vue = '<template><p>x</p></template>\n<script setup>const a = 1</script>'
    expect(templateOf('A.vue', vue)).toBe('<template><p>x</p></template>\n')
  })

  it('给定非 .vue 文件,当取脚本块或模板时,则原样返回', () => {
    expect(scriptBlockOf('a.ts', 'export const a = 1')).toBe('export const a = 1')
    expect(templateOf('a.ts', 'export const a = 1')).toBe('export const a = 1')
  })
})

/**
 * 采用面:注释剥离只有这一处实现。
 *
 * 手写的那三连剥散在三十余份审计用例里时,每一份都只剥一次 ——
 * 删掉的片段可能拼出新的记号,注释里的旧写法照样被当成代码读。
 * 故障注入:在任一份 spec 里把那句单次剥模板注释写回去,本条红。
 */
describe('源码文本剥离 · 全仓只有一处实现', () => {
  const SRC = resolve(__dirname, '..')

  /*
   * **`.spec.ts` 也要扫。** 要治的正是散在三十余份审计用例里的手写剥离,
   * 而它们全都是 `.spec.ts` —— 把 spec 排除在扫描之外,这两条判据就只守着运行时源码,
   * 而运行时源码本来就不剥注释,等于守了个空集合。
   * 只排除本工具自己(它的正则里就写着这些记号)与这份 spec(注释里举着反例)。
   */
  const EXEMPT = new Set([join('testing', 'sourceText.ts'), join('testing', 'sourceText.spec.ts')])

  function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full, out)
      else if (entry.name.endsWith('.ts')) out.push(full)
    }
    return out
  }

  const scanned = (): string[] =>
    walk(SRC).filter(f => !EXEMPT.has(f.slice(SRC.length + 1).replace(/\\/g, '/')))

  it('扫描确实覆盖到了审计用例(空集合不算通过)', () => {
    const specs = scanned().filter(f => f.endsWith('.spec.ts'))
    expect(specs.length, '扫到的 spec 太少 —— 排除条件写宽了,判据在替空集合站岗').toBeGreaterThan(300)
  })

  it('src 下除本工具外,没有第二处自己剥模板注释', () => {
    const offenders = scanned()
      .filter(f => /\.replace\(\/<\!--/.test(readFileSync(f, 'utf8')))
      .map(f => f.slice(SRC.length + 1))
    expect(offenders, '这些文件自己剥注释 —— 走 @/testing/sourceText 的具名函数').toEqual([])
  })

  it('src 下除本工具外,没有第二处自己切 <script> 块', () => {
    const offenders = scanned()
      .filter(f => /<script\[\^>\]\*>/.test(readFileSync(f, 'utf8')))
      .map(f => f.slice(SRC.length + 1))
    expect(offenders, '这些文件自己切 <script> 块 —— 走 scriptBlockOf / templateOf').toEqual([])
  })
})
