// Database errors in plain words (src/lib/friendlyError.js), and the pages
// that used to put raw Postgres text on screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  friendlyDbError, statusChangeError, savedSearchError, isDuplicateAddressError,
  DUPLICATE_ADDRESS_MESSAGE, SAVED_SEARCH_LIMIT_MESSAGE, NETWORK_MESSAGE, STATUS_CHANGE_FALLBACK,
} from '../src/lib/friendlyError.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

test('technical database text never reaches a person', () => {
  const rls = { code: '42501', message: 'new row violates row-level security policy for table "listings"' }
  assert.equal(friendlyDbError(rls, 'Fallback.'), 'Fallback.')
  assert.equal(friendlyDbError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 'F.'), 'F.')
  assert.equal(friendlyDbError({ code: '23514', message: 'violates check constraint' }, 'F.'), 'F.')
  assert.equal(friendlyDbError(null, 'F.'), 'F.')
})

test('sentences Cuna wrote for people are kept', () => {
  assert.equal(friendlyDbError({ code: 'P0001', message: 'That agent already belongs to a team.' }, 'F.'), 'That agent already belongs to a team.')
  assert.equal(friendlyDbError(new Error('Nothing was saved. Reload the page and try again.'), 'F.'), 'Nothing was saved. Reload the page and try again.')
  assert.equal(friendlyDbError({ code: 'P0001', message: 'STOP: 45 has not been applied.' }, 'F.'), 'F.')
  const named = new Error('The object exceeded the maximum allowed size'); named.name = 'StorageError'
  assert.equal(friendlyDbError(named, 'F.'), 'F.')
})

test('known cases get one wording everywhere', () => {
  assert.equal(friendlyDbError({ message: 'TypeError: Failed to fetch' }, 'F.'), NETWORK_MESSAGE)
  const dup = { code: '23505', message: 'duplicate key value violates unique constraint "listings_one_live_per_address_idx"' }
  assert.ok(isDuplicateAddressError(dup))
  assert.equal(statusChangeError(dup), DUPLICATE_ADDRESS_MESSAGE)
  assert.equal(statusChangeError(null), STATUS_CHANGE_FALLBACK)
  assert.match(statusChangeError({ hint: 'cuna_listing_risk:refused' }), /^Not saved/)
  const limit = { code: 'P0001', message: 'You can keep up to 20 saved searches. Delete one to add another.' }
  assert.equal(savedSearchError(limit), SAVED_SEARCH_LIMIT_MESSAGE)
  assert.match(savedSearchError({ code: '42501', message: 'permission denied' }), /didn't save/)
})

test('the pages that used to show raw database text use the helper', () => {
  const files = [
    'src/pages/PosterDashboard.jsx', 'src/pages/EditListing.jsx', 'src/pages/Team.jsx', 'src/pages/Feed.jsx',
    'src/components/LeadInbox.jsx', 'src/components/SavedSearchesCard.jsx', 'src/components/chat/ChatSidebar.jsx',
  ]
  for (const f of files) {
    const src = read(f)
    assert.ok(!/(error|err|failed)\??\.message \|\|/.test(src), f + ' prefers the raw message')
    assert.ok(!/\$\{(error|err)\.message\}/.test(src), f + ' puts the raw message in a sentence')
  }
  for (const f of ['src/pages/Feed.jsx', 'src/components/chat/ChatCards.jsx', 'src/components/AssistantPanel.jsx', 'src/pages/NeighborhoodGuide.jsx']) {
    assert.match(read(f), /savedSearchError\(error\)/, f)
    assert.ok(!/\/20\/\.test/.test(read(f)), f + ' has its own 20-searches regex')
  }
})
