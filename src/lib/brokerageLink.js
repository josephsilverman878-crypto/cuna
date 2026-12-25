import { isBrokerageId } from './brokerages.js'

// The link from a person to their verified brokerage's public page: on the
// agent page's brokerage line and on a listing's "Listed by" line. Pure: it
// reads one row of the brokerages lib (useBrokerageOf / getBrokeragesOf) and
// asks nothing.
//
// The database decides who has a row (a live brokerage, and the person is
// its broker or chose to be shown under it). No row, or a row this file
// cannot make a safe link from, is null, and the caller draws exactly what
// it drew before.

export const BROKERAGE_PATH = '/brokerage/'
export const BROKER_PREFIX = 'Broker at '

// null, or { to, name, prefix, label }:
//   to      '/brokerage/<id>'
//   name    the State's business name, the words inside the link
//   prefix  'Broker at ' for the brokerage's own broker, '' for an agent
//           (plain words in front of the link, used by the agent page)
//   label   prefix + name, the whole line as read aloud
export function brokerageLink(row) {
  if (!row || typeof row !== 'object') return null
  if (!isBrokerageId(row.brokerage_id)) return null
  const name = typeof row.brokerage_name === 'string' ? row.brokerage_name.trim() : ''
  if (!name) return null
  const prefix = row.is_broker === true ? BROKER_PREFIX : ''
  return { to: BROKERAGE_PATH + row.brokerage_id, name, prefix, label: prefix + name }
}
