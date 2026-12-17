import { Link } from 'react-router-dom'
import { FOOTER_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, FOOTER_QUESTIONS, CONTACT_EMAIL } from '../../lib/landingContent'

// The footer of the landing page and /for-brokers. The links come from
// landingContent.js, which adds "What can Cuna do?" once that page exists.
export default function SiteFooter() {
  return (
    <footer className="lp-footer">
      <p className="lp-footer-ask">{FOOTER_QUESTIONS} <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a>.</p>
      <div className="lp-footer-in">
        <p>{FOOTER_COPYRIGHT}</p>
        <nav aria-label="Footer">
          {FOOTER_LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          <a href={'mailto:' + CONTACT_EMAIL}>{FOOTER_CONTACT}</a>
        </nav>
      </div>
    </footer>
  )
}
