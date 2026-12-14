import { useEffect, useState } from 'react'
import { Sheet, Button } from '../ui'
import { tourScreens, tourFinish, stepLabel, TOUR_LABEL, TOUR_BUTTONS } from '../../lib/tourContent'
import TourArt from './TourArt'
import '../../styles/onboarding.css'

// The welcome tour: three or four short screens, one set for renters and
// one for posters (the words are in src/lib/tourContent.js). It is a
// ui/Sheet, so it is a bottom sheet on a phone and a centered dialog on a
// desktop, keeps the keyboard inside it and closes on Escape.
//
// It can be left at every step: Skip, the Close button, Escape, or a press
// outside. All of those call onClose('skipped'). The last screen's button
// calls onFinish(path) and starts the real thing.
//
// OnboardingHost decides WHEN this shows. This file only shows it.
//   <WelcomeTour open role="renter" chat messaging verified onClose={...} onFinish={...} />
export default function WelcomeTour({ open, role, chat = false, messaging = false, verified = false, onClose, onFinish }) {
  const screens = tourScreens(role, { chat, messaging })
  const finish = tourFinish(role, { chat, verified })
  const [at, setAt] = useState(0)

  // Always start from the first screen.
  useEffect(() => { if (open) setAt(0) }, [open, role])

  if (!open || screens.length === 0) return null
  const index = Math.min(at, screens.length - 1)
  const screen = screens[index]
  const last = index === screens.length - 1
  const skip = () => onClose?.('skipped')

  const footer = (
    <>
      {!last && <Button variant="text" onClick={skip}>{TOUR_BUTTONS.skip}</Button>}
      {index > 0 && <Button variant="secondary" onClick={() => setAt(index - 1)}>{TOUR_BUTTONS.back}</Button>}
      {last
        ? <Button data-autofocus onClick={() => onFinish?.(finish.path)}>{finish.label}</Button>
        : <Button data-autofocus onClick={() => setAt(index + 1)}>{TOUR_BUTTONS.next}</Button>}
    </>
  )

  return (
    <Sheet open onClose={skip} title={TOUR_LABEL} hideTitle footer={footer} className="ob-tour-sheet">
      <div className="ob-tour">
        <div className="ob-tour-art"><TourArt name={screen.art} /></div>
        <div className="ob-tour-words" aria-live="polite" aria-atomic="true">
          <div className="ob-tour-step" key={index}>
            <p className="sr-only">{stepLabel(index + 1, screens.length)}</p>
            <h3 className="ob-tour-title">{screen.title}</h3>
            <p className="ob-tour-text">{screen.text}</p>
          </div>
        </div>
        <ol className="ob-dots" aria-hidden="true">
          {screens.map((s, i) => <li key={s.title} className={'ob-dot' + (i === index ? ' is-on' : '')} />)}
        </ol>
      </div>
    </Sheet>
  )
}
