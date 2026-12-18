import { supabase } from './supabase'

// Demand dashboard for verified posters (demand_buckets(), 46-wave4-broker-tools.sql).
// Counts of saved searches by neighborhood, bedrooms and price band. The
// database keeps only buckets with 3 or more searches and returns no
// identities; nothing about who searches reaches the browser.
export async function demandBuckets() {
  return supabase.rpc('demand_buckets')
}

// The bedroom label (bedsLabel) is pure and lives in src/lib/landingContent.js.
