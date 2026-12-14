import { Children, isValidElement } from 'react'
import { ChevronDown } from 'lucide-react'
import { Card } from '../ui'
import PublicPage from './PublicPage'

// Long reads: Terms of Service and the Privacy Policy. One readable column
// (about 68 characters a line), a heading scale, a "Last updated" line and
// a list of sections with links: beside the text on a desktop, folded away
// above it on a phone. The Help page uses the same list (Toc).
//
// The words live in the pages (src/pages/Terms.jsx, Privacy.jsx) and are
// written with H, P and UL from this file. This file only lays them out;
// it never changes them.

// "4A. The "Verified" Badge" -> "4a-the-verified-badge"
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf(node.props.children)
  return ''
}
export function sectionId(children) {
  return textOf(children).toLowerCase().replace(/['"’“”]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section'
}

export const H = ({ children }) => <h2 id={sectionId(children)}>{children}</h2>
export const P = ({ children }) => <p>{children}</p>
export const UL = ({ children }) => <ul>{children}</ul>

function TocList({ items }) {
  return (
    <ol>
      {items.map(item => <li key={item.id}><a href={'#' + item.id}>{item.label}</a></li>)}
    </ol>
  )
}

// The list of sections. items: [{ id, label }]. fold={false} leaves out the
// phone version, for a page that has its own (Help's row of chips).
export function Toc({ items, label = 'On this page', fold = true }) {
  if (!items || items.length === 0) return null
  return (
    <div className={'pp-toc' + (fold ? '' : ' pp-toc-wide-only')}>
      {fold && (
        <details className="pp-toc-fold">
          <summary>{label}<ChevronDown size={18} aria-hidden="true" /></summary>
          <nav aria-label={label}><TocList items={items} /></nav>
        </details>
      )}
      <nav className="pp-toc-side" aria-label={label}>
        <h2 className="pp-toc-title">{label}</h2>
        <TocList items={items} />
      </nav>
    </div>
  )
}

export default function LegalPage({ title, updated, children }) {
  // The sections are the H elements the page wrote, in order.
  const items = Children.toArray(children)
    .filter(c => isValidElement(c) && c.type === H)
    .map(c => ({ id: sectionId(c.props.children), label: textOf(c.props.children) }))
  return (
    <PublicPage title={title} width="wide">
      <div className={'pp-doc' + (items.length ? ' has-toc' : '')}>
        <Toc items={items} />
        <Card as="article" className="pp-prose">
          {updated && <p className="pp-updated">Last updated: {updated}</p>}
          {children}
        </Card>
      </div>
    </PublicPage>
  )
}
