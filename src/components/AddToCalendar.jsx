import { CalendarPlus } from 'lucide-react'
import { Button } from './ui'
import { buildIcs, googleCalendarUrl } from '../lib/calendarFile'
import '../styles/pages/listing.css'

// "Add to calendar" for an open house or a tour time: two small text
// actions. The .ics file is made in the browser and saved from a Blob
// (Apple Calendar, Outlook, most phones open it); "Google Calendar" opens
// Google's own new-event screen, filled in, in a new tab. Nothing is
// fetched and nothing is stored by Cuna. The event text comes from
// src/lib/calendarFile.js and holds only facts about the home.
//
//   <AddToCalendar events={[openHouseEvent(listing, slot)]} fileName="cuna-open-house.ics" />
//
// `label` is the accessible name when several of these sit in one list.
export default function AddToCalendar({ events, fileName = 'cuna.ics', label, className = '' }) {
  const list = (events || []).filter(Boolean)
  const ics = buildIcs(list)
  if (!ics) return null
  const google = list.length === 1 ? googleCalendarUrl(list[0]) : ''

  function download() {
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <span className={('ld-cal ' + className).trim()} role="group" aria-label={label || 'Add to calendar'}>
      <Button variant="text" size="sm" icon={CalendarPlus} onClick={download}>Add to calendar</Button>
      {google && (
        <a className="btn-text btn-sm" href={google} target="_blank" rel="noopener noreferrer">Google Calendar</a>
      )}
    </span>
  )
}
