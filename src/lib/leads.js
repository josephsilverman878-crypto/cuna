import { supabase } from './supabase'
import { posterLeads } from './bigReads.js'
import { questionSubject, tourSubject } from './leadSubjects.js'

// The lead inbox: every tour request and question on the poster's own
// listings, with a status the poster sets (46-wave4-broker-tools.sql).
// Reads go through poster_inquiry_contacts() (SECURITY DEFINER, pinned to
// auth.uid()); the only poster-side write on inquiries is the status pair,
// which the column grant and RLS policy limit to the listing's poster.

export const LEAD_STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'replied', label: 'Replied' },
  { id: 'toured', label: 'Toured' },
  { id: 'closed', label: 'Closed' },
]

export function leadStatusLabel(id) {
  return LEAD_STATUSES.find(s => s.id === id)?.label || id
}

// Every lead, read in pages (one request stops at 1,000 rows without saying
// so). -> { data, error, truncated, count }: `truncated` is true when the
// poster has more than LEADS_MAX leads and `data` is the newest LEADS_MAX.
export async function fetchLeads() {
  return posterLeads(supabase)
}

export async function setLeadStatus(inquiryId, status) {
  return supabase
    .from('inquiries')
    .update({ status, status_changed_at: new Date().toISOString() })
    .eq('id', inquiryId)
    .select('id, status, status_changed_at')
    .maybeSingle()
}

// The email thread. The server (api/_inquiry.js) sends the agent's email with
// the subject "Tour request: <address> · <name> · <first time>" or "Question
// about <address> from <name>" and sets Reply-To to the renter, so a reply
// from the poster's mail app lands in the same thread. This link opens a
// reply with the same subject in case the original email is gone. Both
// sides take the subject from src/lib/leadSubjects.js, so they cannot drift.
export function mailtoFor(lead, address) {
  if (!lead?.renter_email) return null
  const name = (lead.renter_name || '').trim()
  const subject = 'Re: ' + (lead.kind === 'question'
    ? questionSubject({ address, name })
    : tourSubject({ address, name, times: lead.preferred_times }))
  return `mailto:${encodeURIComponent(lead.renter_email)}?subject=${encodeURIComponent(subject)}`
}
