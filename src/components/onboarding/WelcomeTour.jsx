import { useEffect, useRef, useState } from 'react'
import { Sheet, Button } from '../ui'
import { tourScreens, tourFinish, tourAlternate, stepLabel, TOUR_LABEL, TOUR_BUTTONS } from '../../lib/tourContent'
import TourArt from './TourArt'
import '../../styles/onboarding.css'

// The welcome tour: one screen for a renter (no picture; its button opens
// Browse's filters, "Just browse" skips them), three or four short ones for
// a poster (the words are in src/lib/tourContent.js). It is a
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
  const alternate = tourAlternate(role)
  const [at, setAt] = useState(0)
  const main = useRef(null)

  // Always start from the first screen.
  useEffect(() => { if (open) setAt(0) }, [open, role])

  if (!open || screens.length === 0) return null
  const index = Math.min(at, screens.length - 1)
  const screen = screens[index]
  const last = index === screens.length - 1
  const skip = () => onClose?.('skipped')
  // Back disappears on the first screen. Move the keyboard to the main
  // button first, so focus is never left on a button that is gone.
  const back = () => {
    if (index - 1 === 0) main.current?.focus()
    setAt(index - 1)
  }

  const footer = (
    <>
      {!last && <Button variant="text" onClick={skip}>{TOUR_BUTTONS.skip}</Button>}
      {last && alternate && <Button variant="text" onClick={() => onFinish?.(alternate.path)}>{alternate.label}</Button>}
      {index > 0 && <Button variant="secondary" onClick={back}>{TOUR_BUTTONS.back}</Button>}
      {last
        ? <Button ref={main} data-autofocus onClick={() => onFinish?.(finish.path)}>{finish.label}</Button>
        : <Button ref={main} data-autofocus onClick={() => setAt(index + 1)}>{TOUR_BUTTONS.next}</Button>}
    </>
  )

  return (
    <Sheet open onClose={skip} title={TOUR_LABEL} hideTitle footer={footer} className="ob-tour-sheet">
      <div className="ob-tour">
        {screen.art && <div className="ob-tour-art"><TourArt name={screen.art} /></div>}
        <div className="ob-tour-words" aria-live="polite" aria-atomic="true">
          <div className="ob-tour-step" key={index}>
            {screens.length > 1 && <p className="sr-only">{stepLabel(index + 1, screens.length)}</p>}
            <h3 className="ob-tour-title">{screen.title}</h3>
            <p className="ob-tour-text">{screen.text}</p>
          </div>
        </div>
        {screens.length > 1 && (
          <ol className="ob-dots" aria-hidden="true">
            {screens.map((s, i) => <li key={s.title} className={'ob-dot' + (i === index ? ' is-on' : '')} />)}
          </ol>
        )}
      </div>
    </Sheet>
  )
}
