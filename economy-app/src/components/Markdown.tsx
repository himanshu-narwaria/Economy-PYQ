import { Marked } from 'marked'
import { memo } from 'react'

const md = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    table(token) {
      // wrap tables so wide ones scroll inside the card instead of the page
      const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join('')
      const blankHead = token.header.every((c) => !c.text.trim())
      const rows = token.rows
        .map((r) => '<tr>' + r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join('') + '</tr>')
        .join('')
      return `<div class="table-wrap"><table>${blankHead ? '' : `<thead><tr>${head}</tr></thead>`}<tbody>${rows}</tbody></table></div>`
    },
  },
})

interface Props {
  text: string
  inline?: boolean
  className?: string
}

/** Renders question-bank Markdown. The content is our own data file, not user input. */
export const Markdown = memo(function Markdown({ text, inline, className }: Props) {
  const html = inline
    ? (md.parseInline(text, { async: false }) as string)
    : (md.parse(text, { async: false }) as string)
  const Tag = inline ? 'span' : 'div'
  return <Tag className={'md ' + (className ?? '')} dangerouslySetInnerHTML={{ __html: html }} />
})
