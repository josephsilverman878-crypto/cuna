// A sentence the DATABASE wrote for a person (a bell line, an Updates line,
// an error raised by a function) still says "listing". The database is not
// changed, so the word is put right on the way to the screen: a place for
// rent or sale on Cuna is "a Cuna". Pure, no imports, runs under plain Node
// (tests/design-shared-a.test.mjs).
//
// It is careful on purpose, because the same sentences carry words a person
// typed and names from the database:
//   - anything inside quotation marks (a saved search's name) is never
//     touched, straight or curly. A name that itself holds a straight quote
//     cannot be told apart from two names, so when the text has more than
//     two straight quotes everything from the first to the last one on a
//     line is left as it came;
//   - a capitalised "Listing" in the middle of a sentence is part of a name
//     ("NYC Listings Group") and is left alone; it changes only as the first
//     word of the text or of a sentence, and not there either when the next
//     word has a capital too ("Listings Group LLC invited you");
//   - "listing agent" is a term of the trade and stays;
//   - only the whole words "listing" and "listings" change. "listed",
//     "De-listed", "Relist", "listing's" and every other word stay. A
//     sentence that says "home" stays as written.
// "a listing" becomes "a Cuna": the article does not change (never "an").

const QUOTED = /("[^"]*"|\u201C[^\u201D]*\u201D)/
const QUOTED_WIDE = /("[^\n]*"|\u201C[^\u201D]*\u201D)/
const WORD = /(?<![\p{L}\p{N}'\u2019-])(listings?|Listings?)(?![\p{L}\p{N}'\u2019-])(?!\s+agents?(?![\p{L}\p{N}]))/gu

export function cunaWords(text) {
  if (typeof text !== 'string') return text
  // split() with a capturing group: the odd parts are the quoted ones.
  const parts = text.split((text.match(/"/g) || []).length > 2 ? QUOTED_WIDE : QUOTED)
  return parts.map((part, i) => {
    if (i % 2 === 1) return part
    return part.replace(WORD, (word, _w, at) => {
      const plural = word.endsWith('s')
      if (word[0] === 'l') return plural ? 'Cunas' : 'Cuna'
      // A capital: the start of the text or of a sentence, or it is a name.
      const before = part.slice(0, at)
      const opens = (i === 0 && before.trim() === '') || /[.!?]\s+$/.test(before)
      if (!opens) return word
      if (/^\s+\p{Lu}/u.test(part.slice(at + word.length))) return word
      return plural ? 'Cunas' : 'Cuna'
    })
  }).join('')
}
