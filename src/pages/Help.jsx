import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Mail, Search, SearchX } from 'lucide-react'
import { CONTACT, helpSections } from '../lib/helpContent.js'
import { MESSAGING_ON } from '../lib/messaging'
import { Button, Card, Field, EmptyState } from '../components/ui'
import PublicPage from '../components/public/PublicPage'
import { Toc } from '../components/public/LegalPage'
import { Link, useLocation } from 'react-router-dom'
import { ROUTES } from '../lib/nav'
import { PAGE_META } from '../lib/landingContent'

// /help: plain-language answers for renters, buyers and posters, and the
// one address to write to. Static: nothing here reads the database.
// The questions are grouped, each opens on a press, and the box at the top
// searches all of them. The words are src/lib/helpContent.js.
const SECTIONS = helpSections({ messagingOn: MESSAGING_ON })
const TOC = SECTIONS.map(s => ({ id: s.id, label: s.title }))

export default function Help() {
  const [q, setQ] = useState('')
  // A link to one topic (/help#posters, from the agents page) opens there.
  // The page arrives after the browser looked for the anchor, so look again.
  const { hash } = useLocation()
  useEffect(() => { document.title = PAGE_META['/help'].title }, [])
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView()
  }, [hash])
  const needle = q.trim().toLowerCase()

  const sections = useMemo(() => {
    if (!needle) return SECTIONS
    return SECTIONS
      .map(s => ({ ...s, items: s.items.filter(([question, answer]) => (question + ' ' + answer).toLowerCase().includes(needle)) }))
      .filter(s => s.items.length > 0)
  }, [needle])

  const found = sections.reduce((sum, s) => sum + s.items.length, 0)

  return (
    <PublicPage title="Help" subtitle="Answers for renters, buyers, agents and owners" width="wide">
      <div className="pp-doc has-toc">
        <Toc items={TOC} label="Topics" fold={false} />

        <div className="pp-stack">
          <div className="pp-tools">
            <div className="pp-search">
              <Field label="Search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Broker fee, deposit, tour..." autoComplete="off" />
              <Search size={17} className="pp-search-icon" aria-hidden="true" />
            </div>
            {!needle && (
              <nav className="pp-chips pp-only-narrow" aria-label="Topics">
                {SECTIONS.map(s => <a key={s.id} className="chip" href={'#' + s.id}>{s.title}</a>)}
              </nav>
            )}
          </div>

          {needle && <p className="sr-only" role="status">{found} {found === 1 ? 'answer' : 'answers'} found</p>}

          {sections.length === 0 ? (
            <EmptyState icon={SearchX} tone="quiet" title="No match" text="Try one or two plain words, or write to us.">
              <Button variant="secondary" onClick={() => setQ('')}>Clear</Button>
              <a className="btn-text" href={`mailto:${CONTACT}`}>Email {CONTACT}</a>
            </EmptyState>
          ) : sections.map(s => (
            <Card as="section" key={s.id} id={s.id} className="pp-faq" aria-labelledby={s.id + '-title'}>
              <h2 className="pp-h2" id={s.id + '-title'}>{s.title}</h2>
              {s.items.map(([question, answer]) => (
                // While searching, every match is open; the key makes a fresh
                // element so clearing the search closes them again.
                <details key={(needle ? 'open:' : '') + question} className="pp-q" open={needle ? true : undefined}>
                  <summary>{question}<ChevronDown size={18} aria-hidden="true" /></summary>
                  <p>{answer}</p>
                </details>
              ))}
            </Card>
          ))}

          <Card className="pp-contact">
            <Mail size={20} aria-hidden="true" />
            <p>Can’t find it here? Write to <a className="pp-link" href={`mailto:${CONTACT}`}>{CONTACT}</a>. A person reads every message.</p>
          </Card>
          <p className="pp-more">
            See also: <Link className="pp-link" to={ROUTES.whatCunaDoes}>What can Cuna do?</Link>
          </p>
        </div>
      </div>
    </PublicPage>
  )
}
