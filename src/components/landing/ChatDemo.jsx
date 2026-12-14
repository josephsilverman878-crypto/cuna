import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, BadgeCheck, CalendarCheck, Check, ExternalLink, Heart, Home, Pause, Play } from 'lucide-react'
import { Badge, Button, prefersReducedMotion } from '../ui'
import { WEB_LABEL } from '../../lib/chat'
import { DEMO, demoSteps, finalFrame, nextStep, restIndex } from '../../lib/landingDemo'

// The example chat on the landing page: a silent loop of someone asking
// Cuna for a home, about 14 seconds long.
//
// It is a picture, not a chat. It never touches ChatContext, the model, the
// database or the network; every word comes from src/lib/landingDemo.js and
// every home in it is made up. Screen readers get one sentence instead
// (the frame is aria-hidden and holds nothing that can take focus).
//
// How it moves: every piece of the finished conversation is always in the
// page, in its final place, so nothing shifts. A small timer walks through
// the steps in landingDemo.js and each step only switches classes on and
// off; the CSS (lp-demo-*, src/styles/landing.css) fades and slides with
// opacity and transform. No animation library.
//
// It starts on the finished frame, so the first paint is never half played.
// It stops while it is off screen, while the tab is hidden, and when the
// person presses Pause. With "reduce motion" on it is the finished frame
// and nothing else.

function useReducedMotion() {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    let mq
    try { mq = window.matchMedia('(prefers-reduced-motion: reduce)') } catch { return undefined }
    const onChange = () => setReduced(mq.matches)
    onChange()
    if (mq.addEventListener) { mq.addEventListener('change', onChange); return () => mq.removeEventListener('change', onChange) }
    mq.addListener?.(onChange)
    return () => mq.removeListener?.(onChange)
  }, [])
  return reduced
}

// The longest the finished frame is held before the very first loop.
const FIRST_HOLD_MS = 1800

const on = (base, yes) => (yes ? base + ' is-on' : base)

export default function ChatDemo() {
  const { steps, total, holdIndex } = useMemo(() => demoSteps(DEMO), [])
  const still = useMemo(() => finalFrame(DEMO), [])
  const words = useMemo(() => DEMO.answer.split(' '), [])
  const reduced = useReducedMotion()
  const [index, setIndex] = useState(holdIndex)
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(false)
  const [tabVisible, setTabVisible] = useState(true)
  const frameRef = useRef(null)
  const firstRun = useRef(true)

  // Off screen: stopped.
  useEffect(() => {
    const el = frameRef.current
    if (!el || typeof IntersectionObserver === 'undefined') { setInView(true); return undefined }
    const io = new IntersectionObserver(entries => setInView(entries.some(e => e.isIntersecting)), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Tab in the background: stopped.
  useEffect(() => {
    const onVisible = () => setTabVisible(document.visibilityState === 'visible')
    onVisible()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  const running = !reduced && !paused && inView && tabVisible

  // One timer at a time: wait for the next step, show it, repeat.
  useEffect(() => {
    if (!running) {
      // Never rest on a blank frame.
      const rest = restIndex(steps, index, holdIndex)
      if (rest !== index) setIndex(rest)
      return undefined
    }
    const step = nextStep(steps, total, index)
    let wait = step.wait
    if (firstRun.current) { wait = Math.min(wait, FIRST_HOLD_MS); firstRun.current = false }
    const timer = setTimeout(() => setIndex(step.next), wait)
    return () => clearTimeout(timer)
  }, [running, index, steps, total, holdIndex])

  const f = reduced ? still : steps[index].frame
  const typing = f.typed > 0
  const L = DEMO.listing, W = DEMO.web

  return (
    <div className="lp-demo">
      <p className="sr-only">{DEMO.summary}</p>
      <div ref={frameRef} className={'lp-demo-frame' + (running ? '' : ' is-paused')} aria-hidden="true">
        <div className="lp-demo-head"><span className="lp-demo-mark">c</span>{DEMO.header}</div>

        <div className={'lp-demo-thread' + (f.fading ? ' is-fading' : '')}>
          <div className={on('lp-demo-item lp-demo-user', f.sent)}><span className="lp-demo-bubble">{DEMO.question}</span></div>

          <div className="lp-demo-answer">
            <span className={on('lp-demo-item lp-demo-mark', f.status >= 0 || f.words > 0)}>c</span>
            <div className="lp-demo-answer-body">
              {DEMO.status.map((line, i) => (
                <div key={line} className={on('lp-demo-item lp-demo-status', f.status === i)}>
                  <span className="lp-demo-dots"><i /><i /><i /></span>{line}
                </div>
              ))}
              <p className="lp-demo-text">
                {words.map((w, i) => <span key={i} className={on('lp-demo-word', i < f.words)}>{w}{' '}</span>)}
              </p>
            </div>
          </div>

          <div className={on('lp-demo-item lp-demo-card', f.card1)}>
            <div className="lp-demo-photo"><Home size={22} /><span className="lp-demo-tag">{L.badge}</span></div>
            <div className="lp-demo-card-body">
              <div className="lp-demo-price-row">
                <span className="lp-demo-price">{L.price}<small>{L.per}</small></span>
                <Badge tone="success" icon={BadgeCheck}>{L.verified}</Badge>
              </div>
              <div className="lp-demo-meta">{L.meta}</div>
              <div className="lp-demo-meta">{L.place}</div>
              <div className="lp-demo-actions">
                <span className={on('lp-demo-heart', f.saved)}>
                  <Heart size={16} />
                  <Heart size={16} fill="currentColor" className="lp-demo-heart-full" />
                </span>
                <span className="lp-demo-tour-slot">
                  <span className={'lp-demo-tour' + (f.tour ? ' is-off' : '') + (f.tourPressed ? ' is-pressed' : '')}><CalendarCheck size={13} />{L.tour}</span>
                  <span className={on('lp-demo-item lp-demo-tour-done', f.tour)}><Check size={14} />{L.tourSent}</span>
                </span>
              </div>
            </div>
          </div>

          <div className={on('lp-demo-item lp-demo-web', f.card2)}>
            <div className="lp-demo-web-label">{WEB_LABEL}</div>
            <div className="lp-demo-price lp-demo-price-sm">{W.price}</div>
            <div className="lp-demo-meta">{W.meta}</div>
            <div className="lp-demo-web-foot">
              <span className="lp-demo-fine">{W.source}</span>
              <span className="lp-demo-link">{W.cta}<ExternalLink size={12} /></span>
            </div>
          </div>

          <div className={on('lp-demo-item lp-demo-note', f.saved)}><Heart size={13} fill="currentColor" />{DEMO.saved}</div>
        </div>

        <div className="lp-demo-composer">
          <span className={'lp-demo-input' + (typing ? ' is-typing' : '')}>
            {typing ? DEMO.question.slice(0, f.typed) : DEMO.placeholder}
            {typing && <i className="lp-demo-caret" />}
          </span>
          <span className={'lp-demo-send' + (typing ? ' is-ready' : '') + (f.pressed ? ' is-pressed' : '')}><ArrowUp size={16} /></span>
        </div>
      </div>

      <div className="lp-demo-foot">
        <p className="lp-demo-caption">{DEMO.caption}</p>
        {!reduced && (
          <Button
            variant="text" size="sm" className="lp-demo-toggle" icon={paused ? Play : Pause}
            aria-label={paused ? DEMO.playLabel : DEMO.pauseLabel}
            onClick={() => setPaused(p => !p)}
          >
            {paused ? DEMO.play : DEMO.pause}
          </Button>
        )}
      </div>
    </div>
  )
}
