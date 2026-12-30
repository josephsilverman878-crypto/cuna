// Replies sent by email: the signature, the link residue and the logo come
// off before the message is saved; what the person wrote never does.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanReply, hasRealAttachment, isContactLine, isDeviceLine, isNameLine, isSignatureImage, stripMailResidue, stripSignature,
} from '../api/_reply-clean.js'

const same = (text) => assert.equal(cleanReply(text), text)

// ---------------------------------------------------------------- the live case
test('the Outlook reply from the live test keeps only what was written', () => {
  const raw = 'Hi, please available times to below\n\nBest,\nJoseph M. Silverman\n[SilverLine_Logo_Redrawn_HD_White_1.png]\nCell: (646) 270-7396\nEmail: Joseph@slrgrp.com<mailto:Joseph@slrgrp.com>\n433 Broadway\nNew York, New York 10013'
  assert.equal(cleanReply(raw), 'Hi, please available times to below')
  assert.equal(cleanReply(raw.replace(/\n/g, '\r\n')), 'Hi, please available times to below')
})

// ---------------------------------------------------------------- Outlook
test('Outlook: sign-off, name, title, company, phones, site and the quoted original', () => {
  assert.equal(cleanReply([
    'Yes, the unit is still available. I can show it Saturday at 11 or Sunday at 1.',
    '',
    'Best regards,',
    'Dana Whitfield',
    'Licensed Real Estate Salesperson',
    'Harbor & Vine Realty, LLC.',
    'O: 212-555-0142 | M: 917.555.0188',
    'dana@harborvine.com<mailto:dana@harborvine.com>',
    'www.harborvine.com<https://www.harborvine.com/>',
    '',
    '________________________________',
    'From: Cuna <messages@hellocuna.com>',
    'Sent: Monday, December 21, 2026 10:01 AM',
    'To: Dana Whitfield',
    'Subject: New lead from Cuna',
    '',
    'Is it still available?',
  ].join('\n')), 'Yes, the unit is still available. I can show it Saturday at 11 or Sunday at 1.')
})

test('Outlook: a cid picture and a confidentiality notice go with the signature', () => {
  assert.equal(cleanReply([
    'The fee is paid by the owner. First month and one month security at signing.',
    '',
    'Regards,',
    'Marcus Oyelaran',
    'Senior Associate',
    '[cid:image001.png@01DB5A2C.7F3B1A90]',
    'Direct: (212) 555-0199',
    'This email and any attachments are confidential and intended solely for the intended recipient. If you received it in error, please delete it and tell the sender.',
  ].join('\n')), 'The fee is paid by the owner. First month and one month security at signing.')
})

test('Outlook mobile: "Get Outlook for iOS" with a link left over', () => {
  assert.equal(cleanReply('Running 10 minutes late.\n\nGet Outlook for iOS<https://aka.ms/o0ukef>'), 'Running 10 minutes late.')
  assert.equal(cleanReply('Running 10 minutes late.\n\nSent from Outlook for Android'), 'Running 10 minutes late.')
})

// ---------------------------------------------------------------- Gmail
test('Gmail: the "-- " delimiter and the quoted original', () => {
  assert.equal(cleanReply('It is available.\n\n-- \nPat Poster\nLicensed salesperson\n212-555-0101'), 'It is available.')
  assert.equal(cleanReply('Sure, 2 pm works.\n\nOn Mon, Dec 21, 2026 at 10:01 AM Cuna <messages@hellocuna.com> wrote:\n> New lead from Cuna\n> text'), 'Sure, 2 pm works.')
})

test('Gmail: a signature with no delimiter and an "[image: ...]" logo', () => {
  assert.equal(cleanReply([
    'Happy to show it. Does Thursday after 5 work?',
    '',
    'Thanks,',
    'Priya Raman',
    '[image: Raman Group logo]',
    '(718) 555-0133',
    'priya@ramangroup.nyc',
  ].join('\n')), 'Happy to show it. Does Thursday after 5 work?')
})

test('Gmail: name and contact details with no sign-off at all', () => {
  assert.equal(cleanReply('3 pm works for me.\n\nPriya Raman\nRaman Group\n(718) 555-0133\npriya@ramangroup.nyc\nhttps://ramangroup.nyc'), '3 pm works for me.')
})

test('times listed above a bare name and number are kept', () => {
  assert.equal(cleanReply('Monday 10 to 12\nTuesday after 4\n\nPriya\n(718) 555-0133'), 'Monday 10 to 12\nTuesday after 4')
  assert.equal(cleanReply('Monday 10 to 12\nTuesday after 4\nPriya Raman\n(718) 555-0133'), 'Monday 10 to 12\nTuesday after 4')
  assert.equal(cleanReply('Monday 10 to 12\nTuesday after 4\n\n(718) 555-0133 | priya@ramangroup.nyc'), 'Monday 10 to 12\nTuesday after 4')
})

test('Yahoo and others: a dash before the name, a title, a site', () => {
  assert.equal(cleanReply('No fee for the tenant. Available January 15.\n\nKind regards,\n- Lena Park\nPark Residential\nparkresidential.com'), 'No fee for the tenant. Available January 15.')
  assert.equal(cleanReply('No fee for the tenant.\n\nThanks, Lena\nLena Park | Park Residential\n212-555-0190'), 'No fee for the tenant.')
})

// ---------------------------------------------------------------- Apple Mail and phones
test('Apple Mail: a sign-off, a name and a number', () => {
  assert.equal(cleanReply('Pets are fine, cats and small dogs.\n\nCheers,\nTomás\n917-555-0170'), 'Pets are fine, cats and small dogs.')
  assert.equal(cleanReply('Pets are fine.\n\nWarmly,\nElena Brandt\n\n\n> On Dec 21, 2026, at 10:01 AM, Cuna <messages@hellocuna.com> wrote:\n> \n> hello'), 'Pets are fine.')
})

test('mobile lines: iPhone, Android, with and without a name above', () => {
  assert.equal(cleanReply('Come by at 5.\n\nSent from my iPhone'), 'Come by at 5.')
  assert.equal(cleanReply('Come by at 5.\n\nSent from my Verizon, Samsung Galaxy smartphone'), 'Come by at 5.')
  assert.equal(cleanReply('Come by at 5.\n\nBest,\nSam\n\nSent from my iPad'), 'Come by at 5.')
  assert.equal(cleanReply('Come by at 5.\nSent via the Samsung Galaxy S24, an AT&T 5G smartphone'), 'Come by at 5.')
})

// ---------------------------------------------------------------- Spanish and French
test('Spanish: "Saludos," and "Gracias," with a signature under them', () => {
  assert.equal(cleanReply('Sí, sigue disponible. ¿Le viene bien el sábado a las 2?\n\nSaludos,\nMaría de la Cruz\nTel: (646) 555-0111\nmaria@casasnyc.com'), 'Sí, sigue disponible. ¿Le viene bien el sábado a las 2?')
  assert.equal(cleanReply('Perfecto, nos vemos mañana.\n\nGracias,\nJosé Luis Ortega\nAgente inmobiliario\n917 555 0122'), 'Perfecto, nos vemos mañana.')
  assert.equal(cleanReply('Nos vemos a las 3.\n\nEnviado desde mi iPhone'), 'Nos vemos a las 3.')
  assert.equal(cleanReply('Muchas gracias,\nle confirmo mañana por la tarde.'), 'Muchas gracias,\nle confirmo mañana por la tarde.')
})

test('French: "Cordialement," with a signature under it', () => {
  assert.equal(cleanReply('Oui, samedi à 14 h.\n\nCordialement,\nClaire Dubois\n+1 212 555 0177'), 'Oui, samedi à 14 h.')
})

// ---------------------------------------------------------------- never cut real content
test('a sign-off word inside a sentence is not a signature', () => {
  same('Thanks, see you Saturday at 2')
  same('Best time for me is after 6.\nRegards to your team for the quick answer.')
  same('Thank you for getting back to me. Sincerely appreciate it, and Saturday at 2 is fine.')
  same('Gracias, nos vemos el sábado a las 2')
})

test('a long real message that ends with "Thanks, see you Saturday at 2" is kept whole', () => {
  same([
    'Hi Dana, thank you for the quick answer. A few things before we come by.',
    '',
    'We are two people and one cat, moving from Astoria. Our lease ends January 31, so a February 1 start is ideal, but we can do mid-January if the owner prefers.',
    '',
    'Could you tell me whether the laundry is in the unit or in the basement, and whether heat and hot water are included? The listing says 9 foot ceilings, which sounds great.',
    '',
    'Thanks, see you Saturday at 2',
  ].join('\n'))
})

test('a sign-off with nothing after it is a person being polite, and stays', () => {
  same('That works for me.\n\nThanks!')
  same('That works for me.\nThank you')
  same('See you then.\n\nBest,')
  same('Great, thanks, Joseph')
})

test('words after a sign-off that read like a sentence keep everything', () => {
  same('Saturday works.\n\nThanks,\nJoseph\n\nP.S. can you also send the floor plan?')
  same('Saturday works.\n\nThanks,\nsee you at 2')
  same('Saturday works.\n\nBest,\nSee you Saturday')
  same('Saturday works.\n\nThanks,\nJoseph\nLet me know if 2 is fine')
  same('Thanks,\nI will bring the paperwork with me and we can go over the lease terms together then.')
})

test('a number or address the person chose to write is kept', () => {
  same('Sure, call me:\n646-555-0100')
  same('You can reach me at\n(646) 555-0100')
  same('My email is below.\nsam@example.com')
  same('Here is the link to the floor plan\nhttps://example.com/plan')
  same('The building is at\n433 Broadway\nNew York, New York 10013')
  same('Meet me at 433 Broadway at 2, buzz 4B.')
  same('Llámame al\n646-555-0100')
})

test('a pasted link under a sentence is not a signature', () => {
  same('Here is the floor plan\nhttps://drive.google.com/file/abc')
  same('Yes it is available.\nVideo Tour\nhttps://youtu.be/xyz')
  same('Photos:\nharborvine.com/2b\nharborvine.com/3a')
})

test('names of homes above a number are not a person\'s name', () => {
  same('Two options\nPenthouse A\nGarden Duplex\n212-555-0100')
  for (const l of ['Garden Duplex', 'Video Tour', 'Penthouse A', 'Floor Plan']) assert.equal(isNameLine(l), false, l)
})

test('someone else\'s name and number, handed over on purpose, are kept', () => {
  same('Please call my assistant to schedule:\nDana Whitfield\n212-555-0142')
  same('You can reach the super\nMarco Diaz\n718-555-0119')
})

test('a number typed straight under the last sentence stays', () => {
  // No name, no label, no gap: the person is giving their number.
  same('Saturday works for me.\n646-270-7396')
  // With a gap or a label it reads as a signature, and a signature's number is private.
  assert.equal(cleanReply('Saturday works for me.\n\n646-270-7396'), 'Saturday works for me.')
  assert.equal(cleanReply('Saturday works for me.\nCell: 646-270-7396'), 'Saturday works for me.')
})

test('"Sent via ..." and "Sent with ..." are only cut when they name a device or a mail app', () => {
  same('Application is done.\nSent via the StreetEasy link you gave me')
  same('I paid the deposit.\nSent with Zelle this morning')
  same('Sent from my office, so excuse the typos. Saturday works.')
  for (const l of ['Sent from my iPhone', 'Sent from my Verizon, Samsung Galaxy smartphone', 'Get Outlook for iOS',
    'Sent from Outlook for Android', 'Sent from Mail for Windows', 'Enviado desde mi iPhone', 'Envoyé de mon iPhone',
    'Sent from Yahoo Mail on Android', 'Sent from my phone']) assert.equal(isDeviceLine(l), true, l)
  for (const l of ['Sent with Zelle this morning', 'Sent via the StreetEasy link you gave me', 'Sent from my office',
    'Sent from my iPhone. Call me after 5', 'Sent it from my phone number', '']) assert.equal(isDeviceLine(l), false, l)
})

test('a device line goes, and what was written under it stays', () => {
  assert.equal(cleanReply('Great.\nSent from my iPhone\nAlso, is parking included?'), 'Great.\nAlso, is parking included?')
  assert.equal(cleanReply('Sent from my iPhone'), '')
})

test('lines after a sign-off and a name that say something keep everything', () => {
  same('Saturday works.\n\nThanks,\nJoseph\nTuesday at 3 is also fine')
  same('Saturday works.\n\nThanks,\nJoseph\nBring ID and two pay stubs')
  // "Thanks, Dana" is said to Dana.
  same('Got it.\nThanks, Dana\nSaturday at 2 works for us')
})

// ---------------------------------------------------------------- signatures that used to stay
test('a corporate signature with no sign-off and a legal footer is cut', () => {
  assert.equal(cleanReply('OK.\n\nJoseph Silverman\nCell: 646-555-0100\nThis email is confidential and intended solely for the person it names.'), 'OK.')
  assert.equal(cleanReply('OK.\n\nJoseph Silverman\nCell: 646-555-0100\nThis email is confidential and intended solely for the person it names.\nIf you got it in error, delete it and tell the sender.'), 'OK.')
})

test('name, title, company and licence line above the details all go', () => {
  assert.equal(cleanReply('Works.\n\nJoseph M. Silverman\nManaging Partner\nSilverLine Realty Group\nLicensed Real Estate Broker\n[logo.png]\nCell: (646) 555-0100\nEmail: j@example.com<mailto:j@example.com>\n433 Broadway\nNew York, New York 10013'), 'Works.')
})

test('"Name | Company" under a sign-off with no comma', () => {
  assert.equal(cleanReply('I can do 2pm.\n\nRegards\n\nJoseph Silverman | SilverLine Realty\nM 646 555 0100'), 'I can do 2pm.')
})

test('Outlook quote headers in Spanish and French, and as Gmail shows them', () => {
  assert.equal(cleanReply('Sí, mañana a las 3.\n\nDe: Cuna <messages@hellocuna.com>\nEnviado: lunes, 21 de diciembre de 2026\nPara: Dana\nAsunto: Nuevo mensaje\n\nhola'), 'Sí, mañana a las 3.')
  assert.equal(cleanReply('Oui.\n\nDe : Cuna <messages@hellocuna.com>\nEnvoyé : lundi\nÀ : Dana\nObjet : Nouveau message\n\nbonjour'), 'Oui.')
  assert.equal(cleanReply('Yes.\n\n*From:* Cuna <messages@hellocuna.com>\n*Sent:* Monday\n*To:* Dana\n*Subject:* New lead\n\nhi'), 'Yes.')
  same('De: la oficina, sí puede.\nNos vemos.')
})

test('a message that would be empty keeps its first lines', () => {
  assert.equal(cleanReply('Thanks,\nJoseph'), 'Thanks,\nJoseph')
  assert.equal(cleanReply('646-555-0100'), '646-555-0100')
  assert.equal(cleanReply('Best,\nJoseph M. Silverman\nCell: (646) 555-0100\nEmail: j@example.com<mailto:j@example.com>'), 'Best,\nJoseph M. Silverman\nCell: (646) 555-0100')
  assert.equal(cleanReply('Saturday Works\n\nCell: (646) 555-0100'), 'Saturday Works')
})

test('nothing in, nothing out', () => {
  assert.equal(cleanReply(''), '')
  assert.equal(cleanReply(null), '')
  assert.equal(cleanReply('> only quoted'), '')
  assert.equal(cleanReply('[image001.png]\n\n'), '')
  assert.equal(cleanReply('x'.repeat(5000)).length, 4000)
})

test('plain messages come through untouched', () => {
  same('Yes.')
  same('Is the apartment on the 3rd floor a walk-up?\nAnd is there a dishwasher?')
  same('Monday 10 to 12\nTuesday after 4\nSaturday any time')
  same('1. Is heat included?\n2. Is there laundry?\n3. Are dogs ok?')
  same('Rent is $4,200. Owner pays the broker fee.')
})

// ---------------------------------------------------------------- residue
test('link residue and image file names are removed anywhere in the text', () => {
  assert.equal(stripMailResidue('Write to dana@harborvine.com<mailto:dana@harborvine.com> today'), 'Write to dana@harborvine.com today')
  assert.equal(stripMailResidue('See harborvine.com<https://harborvine.com/> for photos'), 'See harborvine.com for photos')
  assert.equal(stripMailResidue('Floor plan [plan-2B.PNG] is attached'), 'Floor plan  is attached')
  assert.equal(stripMailResidue('[cid:image002.jpg@01DB5A2C.7F3B1A90]'), '')
  assert.equal(stripMailResidue('logo cid:ii_m4x1@mail.gmail.com here'), 'logo  here')
  // A link with nothing in front of it is the link itself, so it stays.
  assert.equal(stripMailResidue('The plan: <https://example.com/plan>'), 'The plan: https://example.com/plan')
  assert.equal(stripMailResidue('Write <mailto:sam@example.com?subject=Hi>'), 'Write sam@example.com')
  // Square brackets with ordinary words are left alone.
  assert.equal(stripMailResidue('[2B] is the corner unit [see photos]'), '[2B] is the corner unit [see photos]')
  assert.equal(cleanReply('Photos are at harborvine.com<https://harborvine.com/p/2b>, the 2B set.\nDoes 4 work?'), 'Photos are at harborvine.com, the 2B set.\nDoes 4 work?')
})

// ---------------------------------------------------------------- the pieces
test('what counts as a contact line and a name line', () => {
  for (const l of ['Cell: (646) 270-7396', 'M 917.555.0188', '+1 212 555 0142', 'O: 212-555-0142 | M: 917-555-0188',
    'Email: joseph@slrgrp.com', 'joseph@slrgrp.com', 'www.slrgrp.com', 'https://slrgrp.com/team', 'slrgrp.com',
    'Tel: 212-555-0142 x 12', '212.555.0142 • dana@harborvine.com']) assert.equal(isContactLine(l), true, l)
  for (const l of ['Call me at 646-270-7396', 'Rent is 4200', 'Saturday at 2', 'Unit 4B, 2 beds', '', 'Email me any time',
    'I am at 212-555-0142 until 5']) assert.equal(isContactLine(l), false, l)
  for (const l of ['Joseph M. Silverman', 'María de la Cruz', 'Dana', 'J. Silverman, Esq.', '- Sam']) assert.equal(isNameLine(l), true, l)
  for (const l of ['See you Saturday', 'Yes', 'Unit 4B', 'see you then', 'Sounds Good', 'What time?', '']) assert.equal(isNameLine(l), false, l)
})

test('stripSignature leaves the quoted-reply work to stripQuotedReply and only cuts signatures', () => {
  assert.equal(stripSignature('Ok.\n-- \nPat'), 'Ok.')
  assert.equal(stripSignature('Ok.\n--\nPat'), 'Ok.')
  assert.equal(stripSignature('A -- B is the route.\nOk?'), 'A -- B is the route.\nOk?')
})

// ---------------------------------------------------------------- attachments
test('a logo or an inline signature picture is not an attachment worth a line', () => {
  assert.equal(isSignatureImage({ filename: 'image001.png', content_type: 'image/png', size: 8123 }), true)
  assert.equal(isSignatureImage({ filename: 'SilverLine_Logo_Redrawn_HD_White_1.png', content_type: 'image/png', size: 40211 }), true)
  assert.equal(isSignatureImage({ filename: 'signature.jpg' }), true)
  assert.equal(isSignatureImage({ filename: 'Outlook-abc123.png', content_type: 'image/png' }), true)
  assert.equal(isSignatureImage({ filename: 'anything.gif', content_type: 'image/gif', content_disposition: 'inline', content_id: '<ii_1>', size: 5000 }), true)
  assert.equal(hasRealAttachment([{ filename: 'image001.png', size: 900 }, { filename: 'logo.png' }]), false)
  assert.equal(hasRealAttachment([]), false)
  assert.equal(hasRealAttachment(undefined), false)
})

test('a real file still gets the line', () => {
  // Apple Mail sends every photo inline: small or unsized, it is still a photo.
  assert.equal(isSignatureImage({ filename: 'IMG_2291.jpeg', content_type: 'image/jpeg', content_disposition: 'inline' }), false)
  assert.equal(isSignatureImage({ filename: 'IMG_2291.jpeg', content_type: 'image/jpeg', content_disposition: 'inline', size: 90000 }), false)
  assert.equal(isSignatureImage({ filename: 'image0.jpeg', content_type: 'image/jpeg', content_disposition: 'inline' }), false)
  // Names that only look like a logo's.
  assert.equal(isSignatureImage({ filename: 'x-ray.jpg', size: 50000 }), false)
  assert.equal(isSignatureImage({ filename: 'lease-signature-page.png', size: 50000 }), false)

  assert.equal(isSignatureImage({ filename: 'lease.pdf', content_type: 'application/pdf' }), false)
  assert.equal(isSignatureImage({ filename: 'logo.pdf', content_type: 'application/pdf', content_disposition: 'inline' }), false)
  assert.equal(isSignatureImage({ filename: 'photo.jpg' }), false)
  assert.equal(isSignatureImage({ filename: 'IMG_2291.jpeg', content_type: 'image/jpeg', size: 2400000 }), false)
  // A big picture pasted into the email is a photo, not a logo.
  assert.equal(isSignatureImage({ filename: 'IMG_2291.jpeg', content_type: 'image/jpeg', content_disposition: 'inline', size: 2400000 }), false)
  // A "logo" too big to be one.
  assert.equal(isSignatureImage({ filename: 'logo.png', content_type: 'image/png', size: 1900000 }), false)
  // A logo saved large is still a logo (Outlook's image001.png is often several hundred KB).
  assert.equal(isSignatureImage({ filename: 'image001.png', content_type: 'image/png', content_disposition: 'inline', size: 600000 }), true)
  // ...but only inside the message and as a PNG or GIF: Outlook names every pasted picture image001.
  assert.equal(isSignatureImage({ filename: 'logo.png', content_type: 'image/png', size: 900000 }), false)
  assert.equal(isSignatureImage({ filename: 'image001.png', content_type: 'image/png', content_disposition: 'attachment', size: 600000 }), false)
  assert.equal(isSignatureImage({ filename: 'image002.jpg', content_type: 'image/jpeg', content_disposition: 'inline', size: 800000 }), false)
  assert.equal(isSignatureImage({ filename: 'image001.png', content_type: 'image/png', content_disposition: 'inline', size: 1900000 }), false)
  assert.equal(isSignatureImage(null), false)
  assert.equal(isSignatureImage('image001.png'), false)
  assert.equal(hasRealAttachment([{ filename: 'image001.png' }, { filename: 'plan.pdf' }]), true)
  assert.equal(hasRealAttachment([{}]), true)
})
