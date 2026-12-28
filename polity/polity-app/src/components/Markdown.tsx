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
      // three columns or more beside the number: too wide for a phone, so there each row becomes a block in
      // which every cell carries its heading
      const stacks = !blankHead && token.header.length > 3
      const label = token.header.map((c) => c.text.replace(/<[^>]+>/g, '').replace(/[*_`]/g, '').replace(/&/g, '&amp;').replace(/"/g, '&quot;'))
      const rows = token.rows
        .map((r) => '<tr>' + r.map((c, i) => `<td${stacks && i ? ` data-label="${label[i]}"` : ''}>${this.parser.parseInline(c.tokens)}</td>`).join('') + '</tr>')
        .join('')
      return `<div class="table-wrap"><table${stacks ? ' class="stacks"' : ''}>${blankHead ? '' : `<thead><tr>${head}</tr></thead>`}<tbody>${rows}</tbody></table></div>`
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
