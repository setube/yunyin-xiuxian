/**
 * 源码文本剥离:审计用例读 `.vue` / `.ts` 原文时,先去掉注释与脚本块再下断言。
 *
 * 只剥一次不够:删掉的片段可能拼出新的记号 —— `<!--<!--x-->` 去掉一次仍留 `<!--`,
 * 于是注释里的旧写法会被当成代码读,`toContain` 被注释满足、`not.toContain` 被注释误伤。
 * 故这里的剥离一律重复到文本不再变化。
 *
 * 这些正则只读本仓自己的源码,不解析任意外部 HTML。
 */

const HTML_COMMENT = /<!--[\s\S]*?-->/g
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g
const HTML_TAG = /<[^>]+>/g
const SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi
/** 行注释;`https://` 这类冒号后的双斜杠不算 */
const LINE_COMMENT = /(^|[^:])\/\/[^\n]*/g

/** 反复剥离直到文本不再变化(单次 replace 可能留下重新拼出的记号) */
function stripUntilStable(src: string, pattern: RegExp): string {
  let out = src
  for (;;) {
    const next = out.replace(pattern, '')
    if (next === out) return out
    out = next
  }
}

/** 去掉模板注释 `<!-- -->` */
export function stripHtmlComments(src: string): string {
  return stripUntilStable(src, HTML_COMMENT)
}

/** 去掉块注释 `/* *\/` */
export function stripBlockComments(src: string): string {
  return stripUntilStable(src, BLOCK_COMMENT)
}

/** 去掉行注释 `//`,冒号后的双斜杠不算 */
export function stripLineComments(src: string): string {
  return src.replace(LINE_COMMENT, '$1')
}

/**
 * 三种注释一起去掉:模板注释 + 块注释 + 行注释。
 *
 * 三者要**轮着剥到整轮无变化**,而不是各剥一次:一次剥离会拼出另一种注释的开头 ——
 * `<!--` 里的 `/*` 被块注释那段吃掉后留下 `-->`,行注释里写着的 `<!--` 又可能凑成块注释。
 * 各剥一次时,先剥的那一种留下后一种的残片,残片里的旧写法照样会被当成代码读。
 */
export function stripSourceComments(src: string): string {
  let out = src
  for (;;) {
    const next = stripLineComments(stripBlockComments(stripHtmlComments(out)))
    if (next === out) return out
    out = next
  }
}

/**
 * 把模板注释替换成等长空白(换行保留)。
 * 判据要报行号时用它:删掉注释会让后面的行号整体前移。
 */
export function blankHtmlComments(src: string): string {
  return src.replace(HTML_COMMENT, comment => comment.replace(/[^\n]/g, ' '))
}

/** 去掉标签,只留标签之间的文字(用于「这颗按钮自己写了什么」这类判据) */
export function stripHtmlTags(src: string): string {
  return stripUntilStable(src, HTML_TAG)
}

/** `.vue` 的 `<script>` 块正文;非 `.vue` 原样返回 */
export function scriptBlockOf(path: string, text: string): string {
  if (!path.endsWith('.vue')) return text
  return /<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/i.exec(text)?.[1] ?? ''
}

/** `.vue` 去掉 `<script>` 块后剩下的部分(模板);非 `.vue` 原样返回 */
export function templateOf(path: string, text: string): string {
  if (!path.endsWith('.vue')) return text
  return stripUntilStable(text, SCRIPT_BLOCK)
}
