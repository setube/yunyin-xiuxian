/**
 * 源码文本剥离工具:`src` 下几十份审计用例都靠它把注释从断言原料里去掉。
 *
 * 故障注入:把 `stripHtmlComments` 改回单次 `replace` —— 第一条红。
 */
import { describe, expect, it } from 'vitest'
import {
  scriptBlockOf,
  stripBlockComments,
  stripHtmlComments,
  stripHtmlTags,
  stripLineComments,
  stripSourceComments,
  templateOf
} from './sourceText'

describe('源码文本剥离 · 模板注释', () => {
  it('给定嵌套写法的注释,当剥离时,则一次剥完不留残片', () => {
    expect(stripHtmlComments('<!--<!--a-->')).toBe('')
    expect(stripHtmlComments('前<!--x-->中<!--y-->后')).toBe('前中后')
  })

  it('给定没有注释的源码,当剥离时,则原文不动', () => {
    expect(stripHtmlComments('<div>a</div>')).toBe('<div>a</div>')
  })
})

describe('源码文本剥离 · 三种注释', () => {
  it('给定模板注释、块注释与行注释混排,当剥离时,则三者都不留', () => {
    const src = ['<!-- 模板 -->', '/* 块 */', 'const a = 1 // 行', 'const b = 2'].join('\n')
    expect(stripSourceComments(src)).toBe(['', '', 'const a = 1 ', 'const b = 2'].join('\n'))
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
