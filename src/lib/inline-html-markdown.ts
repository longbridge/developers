/** 网页文案里夹带的少量行内 HTML（链接、行内代码）转成 Markdown；其他标签去掉，换行压成空格。 */
export function inlineHtmlToMarkdown(html: string): string {
  return html
    .replace(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href: string, text: string) => {
      return `[${stripTags(text).trim()}](${href})`
    })
    .replace(/<code>([\s\S]*?)<\/code>/g, (_, code: string) => `\`${stripTags(code)}\``)
    .replace(/<[^>]+>/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '')
}
