import LeadInbox from '../components/LeadInbox'
import PageHeader from '../components/shell/PageHeader'
import { useShell } from '../components/shell/ShellContext'
import { DEST } from '../lib/nav'
import '../styles/pages/poster.css'

// /leads: the poster's lead inbox on its own page (the dashboard shows the
// same list, shortened, in its Leads tab).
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
