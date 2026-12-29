// Wrote tests/fixtures/lead-email-v1.json: what every lead email looked like
// on main b91baea, BEFORE api/_lead-email.js existed and before any renderer
// was touched. It was run once, at that commit, and the result is committed.
// Do not run it again: after the redesign it would only copy today's output
// over the record it is compared with.
//   node tests/fixtures/make-lead-email-v1.mjs
import { writeFileSync } from 'node:fs'
import * as messaging from '../../api/_messaging.js'
import * as outside from '../../api/_outside.js'
import * as inquiry from '../../api/_inquiry.js'
import { renderSamples } from '../lead-email-samples.mjs'

const out = renderSamples({ messaging, outside, inquiry })
writeFileSync(new URL('./lead-email-v1.json', import.meta.url), JSON.stringify(out, null, 1) + '\n')
console.log(Object.keys(out).length + ' samples written')
