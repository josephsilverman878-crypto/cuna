import { useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, MapPin, Compass, CalendarCheck, Building2, ArrowRight } from 'lucide-react'
import { groupsFor, defaultGroup, tabForKey, cardLabel, PROMPTS_LABEL, MORE_LINK } from '../../lib/examplePrompts'
import { OUTSIDE_ON } from '../../lib/outside'
import { WHAT_CUNA_DOES_READY } from '../../lib/nav'
import '../../styles/example-prompts.css'

// Example prompts for the empty chat, in groups. Tabs switch the group;
// each prompt is a card with an icon. Pressing one hands its text to
// onPick, which sends it (or, for a prompt ending in "\n", fills the
// message box so the person can add to it).
//
//   <ExamplePrompts onPick={pick} role={role} />
//
//   role      'poster' | 'renter' | 'visitor'. A poster sees the "For
//             agents and owners" group first; nobody else sees it.
//   disabled  true while an answer is being written
//   moreLink  false leaves out the "What can Cuna do?" link (it also stays
//             away until that page exists: WHAT_CUNA_DOES_READY in nav.js)
//   onNavigate  called when that link is pressed (the side panel closes itself)
//
// A prompt that needs messages to agents on other sites ("Found a place
// somewhere else?") shows only while that switch is on in this build.
const OUTSIDE = { outside: OUTSIDE_ON === true }
const ICONS = { search: Search, pin: MapPin, compass: Compass, calendar: CalendarCheck, building: Building2 }

export default function ExamplePrompts({ onPick, role = 'visitor', disabled = false, moreLink = true, onNavigate, className = '' }) {
  const groups = groupsFor(role, OUTSIDE)
  const [picked, setPicked] = useState(null)
  const uid = useId()
  const tabs = useRef([])
  if (groups.length === 0) return null

  // Until the person chooses, follow the role (it can arrive after the first
  // paint, when the sign-in finishes loading).
  const activeId = groups.some(g => g.id === picked) ? picked : defaultGroup(role, OUTSIDE)
  const index = Math.max(0, groups.findIndex(g => g.id === activeId))
  const active = groups[index]
  const Icon = ICONS[active.icon] || Search
  const tabId = (g) => `${uid}-tab-${g.id}`
  const panelId = `${uid}-panel`

  // Left, Right, Home and End move along the row of tabs. Any other key,
  // Up and Down included, is left alone, so it still scrolls the page.
  const onKeyDown = (e, i) => {
    const to = tabForKey(e.key, i, groups.length)
    if (to === null) return
    e.preventDefault()
    setPicked(groups[to].id)
    tabs.current[to]?.focus()
  }

  return (
    <div className={('xp ' + className).trim()}>
      <div className="xp-tabs" role="tablist" aria-label={PROMPTS_LABEL}>
        {groups.map((g, i) => (
          <button
            key={g.id} type="button" role="tab" className="xp-tab"
            id={tabId(g)} aria-selected={i === index ? 'true' : 'false'} aria-controls={panelId}
            tabIndex={i === index ? 0 : -1}
            ref={el => { tabs.current[i] = el }}
            onClick={() => setPicked(g.id)}
            onKeyDown={e => onKeyDown(e, i)}
          >{g.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(active)}>
      <ul className="xp-list">
        {active.prompts.map(p => (
          <li key={p.text}>
            <button type="button" className="xp-card" disabled={disabled} onClick={() => onPick?.(p.text)}>
              <span className="xp-icon" aria-hidden="true"><Icon size={18} /></span>
              <span className="xp-text">{cardLabel(p)}</span>
            </button>
          </li>
        ))}
      </ul>
      </div>
      {moreLink && WHAT_CUNA_DOES_READY && (
        <p className="xp-more">
          <Link to={MORE_LINK.to} onClick={onNavigate}>{MORE_LINK.label} <ArrowRight size={14} aria-hidden="true" /></Link>
        </p>
      )}
    </div>
  )
}
