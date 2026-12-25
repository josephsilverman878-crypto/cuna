import { Link } from 'react-router-dom'
import { FOOTER_LINKS, FOOTER_MORE_LINKS, FOOTER_COPYRIGHT, FOOTER_CONTACT, CONTACT_EMAIL } from '../../lib/landingContent'

// The public footer (the front page and /for-brokers): Help, Terms,
// Privacy, Contact, For agents and owners, Market, Neighborhoods. The
// links come from landingContent.js, which the static pages read too.
export default function SiteFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-in">
        <p>{FOOTER_COPYRIGHT}</p>
        <nav aria-label="Footer">
          {FOOTER_LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          <a href={'mailto:' + CONTACT_EMAIL}>{FOOTER_CONTACT}</a>
          {FOOTER_MORE_LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
        </nav>
      </div>
    </footer>
  )
}
