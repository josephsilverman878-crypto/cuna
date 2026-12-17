import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Search, Globe, Scale, MapPin, Compass, Home, Map, SlidersHorizontal, Heart, BellRing, CalendarCheck, MessageCircle, BarChart3,
  PlusCircle, FileText, PenLine, ClipboardCheck, HelpCircle, Inbox, ShieldCheck, ArrowRight, Check, Sparkles, Send,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import * as ai from '../lib/ai'
import { mapsEnabled } from '../lib/mapbox'
import { MESSAGING_ON } from '../lib/messaging'
import { OUTSIDE_ON } from '../lib/outside'
import { VERIFY_ON } from '../lib/verify'
import { ROUTES } from '../lib/nav'
import {
  PAGE, POSTER_CTA, pageCopy, groupsFor, limitsFor, closingFor, isAudience, showsPrompt, showsLink, promptLabel, tryPlan,
} from '../lib/capabilities'
import { useUsage } from '../components/chat/UsageRing'
import PageHeader from '../components/shell/PageHeader'
import PublicHeader from '../components/shell/PublicHeader'
import { useShell } from '../components/shell/ShellContext'
import Card from '../components/ui/Card'
import '../styles/what-cuna-does.css'

// "What can Cuna do?" (/what-cuna-does). Public: a visitor gets the public
// header, a signed-in person sees it inside the app shell with the page
// header. Everything on it comes from src/lib/capabilities.js; this file
// only draws it, hides what is switched off, and starts a chat when an
// example is pressed.
// Every switch src/lib/ai.js has today, by name (a copy, so that asking
// for one it does not have yet is simply undefined).
const SWITCHES = { ...ai }
const { AI_ENABLED, CHAT_ENABLED, aiFeature } = SWITCHES
const ICONS = {
  search: Search, globe: Globe, scale: Scale, pin: MapPin, compass: Compass, home: Home, map: Map, list: SlidersHorizontal, heart: Heart,
  bell: BellRing, calendar: CalendarCheck, message: MessageCircle, chart: BarChart3, plus: PlusCircle, file: FileText,
  pen: PenLine, check: ClipboardCheck, help: HelpCircle, inbox: Inbox, shield: ShieldCheck, send: Send,
}

// The switches the items name, as they are in this build.
const FLAGS = { AI_ENABLED, CHAT_ENABLED, MESSAGING_ON }
// The conditions no single switch decides (NEEDS in capabilities.js).
// webSearch: the server decides whether the chat may look on the web, and
// the browser cannot see that. It counts as on only once src/lib/ai.js
// exports WEB_SEARCH_ENABLED as true; until then it is off and the card
// that promises it stays hidden.
// outsideMessaging: "Found a place somewhere else?" needs the chat and
// messages to agents on other sites (OUTSIDE_ON). Off, Cuna cannot do it,
// so the page does not say it can.
// personApproves / licenseCheck: which "Checked once" card is true. With
// agent verification off (VERIFY_ON) a person approves every account; on,
// the license is checked with New York State.
const NEEDS = { maps: mapsEnabled(), posterTools: CHAT_ENABLED || aiFeature('poster'), webSearch: CHAT_ENABLED && SWITCHES.WEB_SEARCH_ENABLED === true, outsideMessaging: CHAT_ENABLED && OUTSIDE_ON === true, personApproves: VERIFY_ON !== true, licenseCheck: VERIFY_ON === true }

// The page's own title and description while it is open; the ones the site
// came with are put back on the way out.
function usePageMeta(title, description) {
  useEffect(() => {
    const oldTitle = document.title
    document.title = title
    let tag = document.querySelector('meta[name="description"]')
    const made = !tag
    const oldDescription = tag?.getAttribute('content') ?? null
    if (!tag) {
      tag = document.createElement('meta')
      tag.setAttribute('name', 'description')
      document.head.appendChild(tag)
    }
    tag.setAttribute('content', description)
    return () => {
      document.title = oldTitle
      if (made) tag.remove()
      else if (oldDescription !== null) tag.setAttribute('content', oldDescription)
    }
  }, [title, description])
}

export default function WhatCunaDoes() {
  const { chrome } = useShell()
  const { user, profile } = useAuth()
  const chat = useChat()
  const navigate = useNavigate()
  const usage = useUsage()
  const [pending, setPending] = useState(null)

  const chatOn = Boolean(chat?.enabled) && CHAT_ENABLED
  // 'unfinished': signed in, but the profile is not filled in yet.
  const role = profile?.role === 'poster' ? 'poster' : profile?.role === 'renter' ? 'renter' : user ? 'unfinished' : 'visitor'
  const copy = pageCopy({ aiOn: AI_ENABLED, chatOn })
  usePageMeta(copy.title, copy.description)
  const groups = groupsFor(role, FLAGS, NEEDS)
  const limits = limitsFor(FLAGS, NEEDS)
  const closing = closingFor(role, chatOn)

  // The same path the landing page's message box uses: hand the words to
  // the one shared conversation, then open the chat page.
  //
  // A signed-in person may have a saved chat open. The example then starts
  // a new chat instead of being added to the end of that one (the saved
  // chat stays in their list). The new chat is sent from the effect below,
  // one render later, because the conversation is only empty once React
  // has cleared it. A chat that is not saved anywhere (signed out, in this
  // tab only) is never cleared: the example is added to it, as on the
  // landing page.
  //
  // A prompt that needs adding to, one pressed while an answer is still
  // being written, or one pressed when today's allowance is used up waits
  // in the message box instead of being sent. The rule is tryPlan() in
  // src/lib/capabilities.js.
  function ask(prompt) {
    if (!chatOn) return
    const { fresh, how } = tryPlan(prompt, { busy: chat.busy, usedUp: Boolean(usage?.usedUp), chatId: chat.chatId, count: chat.messages.length })
    if (fresh) chat.newChat()
    if (how === 'draft') { chat.setDraft(prompt); navigate(ROUTES.ask); return }
    if (fresh) { setPending(prompt); return }
    chat.send(prompt)
    navigate(ROUTES.ask)
  }
  useEffect(() => {
    if (!pending || !chat || chat.busy || chat.chatId || chat.messages.length > 0) return
    setPending(null)
    chat.send(pending)
    navigate(ROUTES.ask)
  }, [pending, chat, navigate])

  return (
    <div className="wcd">
      {chrome ? (
        <PageHeader title={PAGE.heading} />
      ) : (
        <PublicHeader next={PAGE.path}>
          {user ? <Link className="btn-text" to={profile ? '/' : ROUTES.profile}>{profile ? 'Open Cuna' : 'Finish your profile'}</Link> : null}
        </PublicHeader>
      )}

      <main className="wcd-main">
        <section className="wcd-hero">
          <div className="wcd-eyebrow"><Sparkles size={14} aria-hidden="true" /> {copy.eyebrow}</div>
          {/* Inside the shell the page header already holds the h1. */}
          {!chrome && <h1 className="wcd-h1">{PAGE.heading}</h1>}
          <p className="wcd-intro">{copy.intro}</p>
        </section>

        {groups.map(group => {
          const mine = isAudience(group, role)
          const headingId = 'wcd-' + group.id
          return (
            <section key={group.id} className="wcd-section" aria-labelledby={headingId}>
              <h2 id={headingId} className="wcd-h2">{group.title}</h2>
              <p className="wcd-lead">{group.text}</p>
              <ul className="wcd-grid">
                {group.items.map(item => {
                  const Icon = ICONS[item.icon] || Sparkles
                  const prompt = showsPrompt(item, group, { role, chatOn })
                  const link = showsLink(item, group, { role })
                  return (
                    <Card as="li" key={item.id} variant="outline" padding="sm" className="wcd-card">
                      <div className="wcd-card-top">
                        <span className="wcd-icon" aria-hidden="true"><Icon size={18} /></span>
                        <h3 className="wcd-card-title">{item.title}</h3>
                      </div>
                      <p className="wcd-card-text">{item.text}</p>
                      {(prompt || link) && (
                        <div className="wcd-card-actions">
                          {prompt && (
                            <button type="button" className="wcd-try" disabled={pending !== null} onClick={() => ask(item.prompt)}>
                              <span className="wcd-try-label">{PAGE.tryLabel}</span>
                              <span className="wcd-try-text">{promptLabel(item.prompt)}</span>
                            </button>
                          )}
                          {link && (
                            <Link className="btn-text btn-sm wcd-link" to={item.link.to}>
                              {item.link.label} <ArrowRight size={14} aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      )}
                    </Card>
                  )
                })}
              </ul>
              {group.audience === 'poster' && !mine && (
                <div className="wcd-row">
                  {role === 'visitor' && <Link className="btn-secondary" to={POSTER_CTA.create.to}>{POSTER_CTA.create.label}</Link>}
                  <Link className="btn-text" to={POSTER_CTA.learn.to}>{POSTER_CTA.learn.label} <ArrowRight size={14} aria-hidden="true" /></Link>
                </div>
              )}
            </section>
          )
        })}

        {limits.length > 0 && (
          <section className="wcd-section" aria-labelledby="wcd-limits">
            <h2 id="wcd-limits" className="wcd-h2">{PAGE.limitsTitle}</h2>
            <p className="wcd-lead">{PAGE.limitsText}</p>
            <Card as="ul" variant="flat" padding="sm" className="wcd-limits">
              {limits.map(l => (
                <li key={l.id}><Check size={16} aria-hidden="true" /><span>{l.text}</span></li>
              ))}
            </Card>
          </section>
        )}

        <section className="wcd-section wcd-closing" aria-labelledby="wcd-closing">
          <h2 id="wcd-closing" className="wcd-h2">{closing.title}</h2>
          <p className="wcd-lead">{closing.text}</p>
          <div className="wcd-row wcd-row-center">
            <Link className="btn-primary" to={closing.primary.to}>{closing.primary.label}</Link>
            {closing.secondary && <Link className="btn-secondary" to={closing.secondary.to}>{closing.secondary.label}</Link>}
          </div>
        </section>
      </main>
    </div>
  )
}
