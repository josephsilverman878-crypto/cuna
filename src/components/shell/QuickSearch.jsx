import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { QS_COPY, QS_DEBOUNCE_MS, QS_MIN_ADDRESS, cunaRows, findCunasByAddress, hoodRows, shortcutRows } from '../../lib/quickSearch'
import IconButton from '../ui/IconButton'
import Sheet from '../ui/Sheet'
import { useMediaQuery } from './ShellContext'

// The header's quick search: a neighborhood by name, or a live Cuna by its
// address. ONE component drawn two ways from the same rows and the same
// words (src/lib/quickSearch.js):
//   variant "bar"    a box in the desktop top bar, 1100px and wider; under
//                    that there is no room, so it is the icon below
//   variant "sheet"  a search icon that opens the shared Sheet (the phone
//                    visitor header)
// Where it is drawn is decided by quickSearchSpot() in src/lib/nav.js.
// It reads only, and works signed out. The neighborhood list is asked for
// on the first focus or the first open, not when the header is drawn.

// The database client and the neighborhood list are asked for the first
// time somebody searches, not when the header is drawn. This saves no size
// (both are in the app's main code already; the build says so): what waits
// is the READ, and a header drawn in a test needs no database client.
const db = () => import('../../lib/supabase').then(m => m.supabase)
const hoodList = () => import('../../lib/areas').then(m => m.listNeighborhoods())

// What was typed -> the rows to show. Neighborhoods match at once; the
// address read waits for the third letter and for a pause in the typing,
// and an older answer never replaces a newer one.
function useQuickSearch() {
  const [text, setText] = useState('')
  const [hoods, setHoods] = useState(null)
  const [cunas, setCunas] = useState([])
  const [waiting, setWaiting] = useState(false)
  const [hoodsFailed, setHoodsFailed] = useState(false)
  const [cunasFailed, setCunasFailed] = useState(false)
  const asked = useRef(false)
  const turn = useRef(0)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  // Called on focus, on open and on every key: a list that did not load is
  // asked for again the next time.
  function loadHoods() {
    if (asked.current) return
    asked.current = true
    hoodList()
      .then(list => { if (alive.current) { setHoods(list); setHoodsFailed(false) } })
      .catch(() => { asked.current = false; if (alive.current) setHoodsFailed(true) })
  }

  const typed = text.trim()
  useEffect(() => {
    const mine = ++turn.current
    if (typed.length < QS_MIN_ADDRESS) { setCunas([]); setCunasFailed(false); setWaiting(false); return undefined }
    setWaiting(true)
    const timer = setTimeout(async () => {
      const found = await findCunasByAddress(await db().catch(() => null), typed)
      if (!alive.current || turn.current !== mine) return
      setCunas(cunaRows(found.rows))
      setCunasFailed(found.failed)
      setWaiting(false)
    }, QS_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const hoodFound = typed ? hoodRows(hoods || [], typed) : []
  const cunaList = typed.length >= QS_MIN_ADDRESS ? cunas : []
  const rows = [...hoodFound, ...cunaList]
  const loading = waiting || (Boolean(typed) && hoods === null && !hoodsFailed)
  const failed = Boolean(typed) && (hoodsFailed || cunasFailed)
  // "Nothing matches" is only said once the address was looked up too.
  const none = typed.length >= QS_MIN_ADDRESS && rows.length === 0 && !loading && !failed
  return {
    text, typed, hoodList: hoodFound, cunaList, rows, loading, failed, none, loadHoods,
    type: (value) => { loadHoods(); setText(value) },
    clear: () => setText(''),
  }
}

export default function QuickSearch({ variant = 'sheet' }) {
  const wide = useMediaQuery('(min-width: 1100px)')
  return variant === 'bar' && wide ? <QuickSearchBar /> : <QuickSearchSheet />
}

// The box in the desktop top bar, with its list under it.
function QuickSearchBar() {
  const qs = useQuickSearch()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [lit, setLit] = useState(-1)
  const form = useRef(null)
  // Return pressed while the rows are still on their way: what was typed
  // then. The first row opens when the rows for those same words arrive.
  const wantGo = useRef(null)
  const listId = useId()
  // With nothing found the one row left is the way to Browse.
  const extra = qs.none ? [shortcutRows()[0]] : []
  const options = [...qs.rows, ...extra]
  const shown = open && Boolean(qs.typed) && (options.length > 0 || qs.failed)
  const optionId = (i) => `${listId}-${i}`

  useEffect(() => { setLit(-1) }, [qs.typed])
  useEffect(() => {
    if (wantGo.current === null) return
    if (wantGo.current !== qs.typed) { wantGo.current = null; return }
    if (qs.loading) return
    wantGo.current = null
    if (qs.rows[0]) go(qs.rows[0])
  })
  // A press anywhere else closes the list.
  useEffect(() => {
    if (!shown) return undefined
    const onDown = (e) => { if (!form.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [shown])

  function go(row) {
    if (!row) return
    setOpen(false)
    qs.clear()
    navigate(row.to)
  }
  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (options.length === 0) return
      e.preventDefault()
      setOpen(true)
      const step = e.key === 'ArrowDown' ? 1 : -1
      setLit(at => (at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (shown) go(options[lit] || options[0])
      else if (qs.typed && qs.loading) wantGo.current = qs.typed
    } else if (e.key === 'Escape' && shown) {
      e.preventDefault()
      setOpen(false)
    }
  }

  const option = (row, i) => (
    <li
      key={row.key} id={optionId(i)} role="option" aria-selected={lit === i}
      className={'qs-row' + (lit === i ? ' is-lit' : '')}
      onMouseEnter={() => setLit(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => go(row)}
    >
      <span className="qs-row-title">{row.title}</span>
      {row.sub && <span className="qs-row-sub">{row.sub}</span>}
    </li>
  )

  return (
    <form role="search" className="qs qs-bar" ref={form} onSubmit={(e) => e.preventDefault()}>
      <Search className="qs-glass" size={18} aria-hidden="true" />
      <input
        type="search" role="combobox" className="qs-input" autoComplete="off" spellCheck={false}
        aria-label={QS_COPY.label} placeholder={QS_COPY.placeholder}
        aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={shown && lit >= 0 ? optionId(lit) : undefined}
        value={qs.text}
        onFocus={() => { qs.loadHoods(); setOpen(true) }}
        onBlur={() => { wantGo.current = null; setOpen(false) }}
        onChange={(e) => { qs.type(e.target.value); setOpen(true) }}
        onKeyDown={onKeyDown}
      />
      <span className="sr-only" aria-live="polite">{qs.failed ? QS_COPY.failed : qs.none ? QS_COPY.none : ''}</span>
      <ul role="listbox" id={listId} className="qs-list" aria-label={QS_COPY.title} hidden={!shown}>
        {qs.failed && <li role="presentation" className="qs-note">{QS_COPY.failed}</li>}
        {qs.none && <li role="presentation" className="qs-note">{QS_COPY.none}</li>}
        {qs.hoodList.length > 0 && <li role="presentation" className="qs-head">{QS_COPY.hoods}</li>}
        {qs.hoodList.map((row, i) => option(row, i))}
        {qs.cunaList.length > 0 && <li role="presentation" className="qs-head">{QS_COPY.cunas}</li>}
        {qs.cunaList.map((row, i) => option(row, qs.hoodList.length + i))}
        {extra.map((row, i) => option(row, qs.rows.length + i))}
      </ul>
    </form>
  )
}

// The search icon, and the same search in the shared Sheet.
function QuickSearchSheet() {
  const qs = useQuickSearch()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const shortcuts = shortcutRows()

  function close() {
    setOpen(false)
    qs.clear()
  }
  // Return on the keyboard opens the first row. Never a page load.
  function onSubmit(e) {
    e.preventDefault()
    const first = qs.rows[0]
    if (!first) return
    close()
    navigate(first.to)
  }
  const link = (row) => (
    <li key={row.key}>
      <Link className="qs-row" to={row.to} onClick={close}>
        <span className="qs-row-title">{row.title}</span>
        {row.sub && <span className="qs-row-sub">{row.sub}</span>}
      </Link>
    </li>
  )
  // Nothing typed, or nothing to show yet: the two ways in.
  const idle = qs.rows.length === 0 && !qs.none && !qs.failed

  return (
    <>
      <IconButton className="qs qs-icon" label={QS_COPY.title} icon={Search} onClick={() => { qs.loadHoods(); setOpen(true) }} />
      <Sheet open={open} onClose={close} title={QS_COPY.title}>
        <form role="search" className="qs qs-sheet" onSubmit={onSubmit}>
          <input
            type="search" className="qs-input" autoComplete="off" spellCheck={false} enterKeyHint="search"
            aria-label={QS_COPY.label} placeholder={QS_COPY.placeholder}
            value={qs.text} onChange={(e) => qs.type(e.target.value)}
          />
          <div aria-live="polite">
            {qs.failed && <p className="qs-note">{QS_COPY.failed}</p>}
            {qs.none && <p className="qs-note">{QS_COPY.none}</p>}
          </div>
          {qs.hoodList.length > 0 && (
            <>
              <p className="qs-head">{QS_COPY.hoods}</p>
              <ul className="qs-links">{qs.hoodList.map(link)}</ul>
            </>
          )}
          {qs.cunaList.length > 0 && (
            <>
              <p className="qs-head">{QS_COPY.cunas}</p>
              <ul className="qs-links">{qs.cunaList.map(link)}</ul>
            </>
          )}
          {idle && <ul className="qs-links">{shortcuts.map(link)}</ul>}
          {qs.none && <ul className="qs-links">{link(shortcuts[0])}</ul>}
        </form>
      </Sheet>
    </>
  )
}
