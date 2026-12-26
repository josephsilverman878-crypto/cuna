import { useEffect, useId, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { Button, EmptyState } from './ui'
import { BOROUGH_TABS, groupAreas, pickState, toggleIds } from '../lib/areaGroups'
import { findAreas } from '../lib/areaMatch'
import '../styles/pages/public.css'

// The neighborhoods as borough tabs, and inside a borough the city's own
// planning districts as headings with their neighborhoods A to Z. One
// component, two jobs:
//   mode="pick"    the "Select your neighborhood" window (AreaPicker.jsx):
//                  a checkbox per neighborhood, per group and "All Brooklyn"
//   mode="browse"  /neighborhoods: every name is a link to its own page
//
// props
//   neighborhoods  the rows of listNeighborhoods()
//   codes          the answer of listAreaCodes(), or null. With null, or when
//                  too few rows of a borough have a district, that borough is
//                  ONE list, A to Z (groupAreas decides, not this file)
//   borough        the open tab ('Brooklyn'); onBorough(name) asks for another
//   selectedIds    pick: the ticked ids. browse: the one area chosen on the map
//   onChange       (ids) => void, pick mode only
//   onHover        (id | null) => void: the pointer or the keyboard is on a name
//   query          typed text: matches from every borough replace the tabs
//   onClearQuery   () => void, for the "Clear the search" button
//   revealId       the row of this id is scrolled into view (a tap on the map)
//
// It fetches nothing and keeps nothing: the host owns the tab and the picks.
// The look is the pp-area- classes in src/styles/pages/public.css.

// A checkbox with three looks: ticked, empty, and mixed (some of its
// neighborhoods are picked). The mixed look can only be set from code.
function Tick({ state, onChange, className, children }) {
  const box = useRef(null)
  useEffect(() => { if (box.current) box.current.indeterminate = state === 'some' }, [state])
  return (
    <label className={className}>
      <input ref={box} type="checkbox" checked={state === 'all'} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

export default function AreaBrowser({
  mode = 'pick', neighborhoods = [], codes = null, borough, onBorough,
  selectedIds = [], onChange, onHover, query = '', onClearQuery, revealId = null,
}) {
  const uid = useId()
  const root = useRef(null)
  const pick = mode === 'pick'
  const boroughs = useMemo(() => groupAreas(neighborhoods, codes), [neighborhoods, codes])
  // Only a borough that has neighborhoods gets a tab, in the tabs' own order.
  const tabs = BOROUGH_TABS.map(name => boroughs.find(b => b.borough === name)).filter(Boolean)
  const open = tabs.find(b => b.borough === borough) || tabs[0] || null
  const picked = useMemo(() => new Set(selectedIds || []), [selectedIds])
  const text = String(query || '').trim()
  const matches = useMemo(() => (text ? findAreas(neighborhoods, text, { limit: 12 }) : []), [neighborhoods, text])

  // A tap on the map: bring that neighborhood's row into view.
  useEffect(() => {
    if (!revealId || !root.current) return
    const row = [...root.current.querySelectorAll('[data-area]')].find(el => el.dataset.area === String(revealId))
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [revealId, open?.borough, boroughs])

  const hover = (id) => () => onHover?.(id)
  const set = (ids, on) => onChange?.(toggleIds(selectedIds, ids, on))

  // Arrow keys move along the tabs, as a tab list does.
  function onTabKey(e) {
    const at = tabs.indexOf(open)
    let to = -1
    if (e.key === 'ArrowRight') to = (at + 1) % tabs.length
    else if (e.key === 'ArrowLeft') to = (at - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = tabs.length - 1
    if (to < 0 || to === at) return
    e.preventDefault()
    e.currentTarget.querySelectorAll('[role="tab"]')[to]?.focus()
    onBorough?.(tabs[to].borough)
  }

  // One neighborhood: a checkbox to tick, or a link to its page.
  function row(n, withBorough) {
    const on = picked.has(n.id)
    const words = <>
      <span className="pp-area-name">{n.name}</span>
      {withBorough && <span className="pp-area-sub">{n.borough}</span>}
    </>
    const common = {
      'data-area': n.id, onMouseEnter: hover(n.id), onMouseLeave: hover(null),
      className: on ? 'pp-area-row is-on' : 'pp-area-row',
    }
    return (
      <li key={n.id}>
        {pick ? (
          <label {...common}>
            <input type="checkbox" checked={on} onChange={(e) => set([n.id], e.target.checked)} onFocus={hover(n.id)} onBlur={hover(null)} />
            {words}
          </label>
        ) : (
          <Link {...common} to={'/neighborhoods/' + n.slug} onFocus={hover(n.id)} onBlur={hover(null)}>{words}</Link>
        )}
      </li>
    )
  }

  if (text) {
    return (
      <div ref={root} className="pp-area">
        <p className="sr-only" role="status">{matches.length} {matches.length === 1 ? 'neighborhood' : 'neighborhoods'} shown</p>
        {matches.length === 0 ? (
          <EmptyState compact icon={SearchX} tone="quiet" title="No neighborhood matches" text="Try a shorter name.">
            {onClearQuery && <Button variant="secondary" onClick={onClearQuery}>Clear the search</Button>}
          </EmptyState>
        ) : (
          <ul className="pp-area-list pp-area-found">{matches.map(n => row(n, true))}</ul>
        )}
      </div>
    )
  }

  if (!open) return null
  const tabId = (b) => `${uid}-tab-${b.slug}`
  const panelId = `${uid}-panel`

  return (
    <div ref={root} className="pp-area">
      <div className="pp-area-tabs" role="tablist" aria-label="Borough" onKeyDown={onTabKey}>
        {tabs.map(b => (
          <button
            key={b.slug} type="button" role="tab" id={tabId(b)} className="pp-area-tab"
            aria-selected={b === open ? 'true' : 'false'} aria-controls={panelId} tabIndex={b === open ? 0 : -1}
            onClick={() => onBorough?.(b.borough)}
          >
            {b.borough}
          </button>
        ))}
      </div>

      <div className="pp-area-panel" role="tabpanel" id={panelId} aria-labelledby={tabId(open)}>
        {pick ? (
          <Tick className="pp-area-row pp-area-all" state={pickState(selectedIds, open.ids)} onChange={(on) => set(open.ids, on)}>
            All {open.borough}
          </Tick>
        ) : (
          <p className="pp-area-all">
            <Link className="pp-link" to={'/feed?type=rent&boro=' + open.slug}>Search Cunas in all of {open.borough}</Link>
          </p>
        )}

        <div className={open.grouped ? 'pp-area-groups' : 'pp-area-groups pp-area-flat'}>
          {open.groups.map(g => (
            <div key={g.key} className="pp-area-group" role={g.label ? 'group' : undefined} aria-label={g.label || undefined}>
              {g.label && (pick ? (
                <Tick className="pp-area-row pp-area-head" state={pickState(selectedIds, g.ids)} onChange={(on) => set(g.ids, on)}>
                  {g.label}
                </Tick>
              ) : (
                <h3 className="pp-area-head">{g.label}</h3>
              ))}
              <ul className="pp-area-list">{g.areas.map(n => row(n, false))}</ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
