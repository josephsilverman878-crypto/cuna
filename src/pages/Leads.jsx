import LeadInbox from '../components/LeadInbox'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { DEST } from '../lib/nav'
import '../styles/pages/poster.css'

// /leads: the poster's lead inbox. This page is the only place the list is
// shown; the dashboard links here (its old ?tab=leads address redirects).
export default function Leads() {
  const { side } = useShell()
  return (
    <div className="pd-page">
      <PageHeader title={DEST.leads.label} subtitle="Tour requests and questions on your listings" back={!side} fallback={DEST.dashboard.path} />
      <div className="pd-body pd-body-wide">
        <LeadInbox />
      </div>
    </div>
  )
}
