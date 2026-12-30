// Builds Cuna's account emails (sign-up confirmation, password reset) from
// one layout, so they match.  Run: npm run emails
//
//   emails/templates/*.html   exactly what goes into Supabase ->
//                             Authentication -> Emails -> (template) -> body.
//                             They still hold Supabase's {{ .Variables }}.
//   emails/templates/*.txt    the plain-text version of the same email.
//   emails/templates/*.subject.txt   the subject line.
//   emails/previews/*.html    the same emails with sample values filled in,
//                             to open in a browser.
//
// Nothing here talks to Supabase. Saving a template there is Joseph's click.
//
// Layout rules these follow: tables only, inline styles, a 600px card that
// shrinks to the phone's width, a "bulletproof" button (VML for Outlook),
// colours declared for light and dark so mail apps that honour
// color-scheme keep the brand colours, and system fonts behind the two web
// fonts (most mail apps ignore web fonts; Apple Mail loads them).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const TERRACOTTA = '#C4714A'
const SAND = '#F5F0E8'
const INK = '#2C2420'
const SOFT = '#6B5E57'
const FAINT = '#9B8E88'
const LINE = '#E0D4C4'
const HEAD_FONT = "'Cormorant Garamond', Georgia, 'Times New Roman', serif"
const BODY_FONT = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
export const FOOTER_LINES = ['Cuna LLC, 433 Broadway, New York, NY 10013', 'support@hellocuna.com']

export const EMAILS = {
  'confirm-signup': {
    subject: 'Confirm your email for Cuna',
    preheader: 'One tap and you\'re in.',
    heading: 'Confirm your email',
    lines: ['Welcome to Cuna. One tap and you\'re in.'],
    button: 'Confirm my email',
    // Our own page, not Supabase's default link: nothing is verified until
    // the person presses the button there. .Data.signup_next is the page
    // they were on when they signed up; the {{ if }} leaves it out when
    // there is none (most people), so the link never shows an empty value.
    url: 'https://hellocuna.com/auth/confirm?token_hash={{ .TokenHash }}&type=email&email={{ .Email }}{{ if .Data.signup_next }}&next={{ .Data.signup_next }}{{ end }}',
    sampleUrl: 'https://hellocuna.com/auth/confirm?token_hash=3f9c1e5b7a2d4c6e8f0a1b3c5d7e9f1a3b5c7d9e1f3a5b7c9d1e3f5a&type=email&email=rae@example.com',
    after: 'If you didn\'t create a Cuna account, you can ignore this email.',
  },
  'reset-password': {
    subject: 'Reset your Cuna password',
    preheader: 'Choose a new password for Cuna.',
    heading: 'Reset your password',
    lines: ['We got a request to reset the password for your Cuna account. Tap the button to choose a new one. The link works once and expires in an hour.'],
    button: 'Choose a new password',
    // The existing flow, unchanged: Supabase's own link, which lands on /reset-password.
    url: '{{ .ConfirmationURL }}',
    sampleUrl: 'https://hellocuna.com/reset-password#sample',
    after: 'If you didn\'t ask for this, you can ignore this email. Your password stays the same.',
  },
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// A URL inside an HTML attribute: & must be &amp;, and Supabase's {{ }} stay as they are.
const attr = (u) => u.replace(/&/g, '&amp;')

export function renderHtml(e, url = e.url) {
  const href = attr(url)
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(e.subject)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
  @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=DM+Sans:wght@400;500;700&display=swap');
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  body { margin: 0; padding: 0; width: 100% !important; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table { border-collapse: collapse; mso-table-lspace: 0; mso-table-rspace: 0; }
  a { color: ${TERRACOTTA}; }
  @media only screen and (max-width: 620px) {
    .cuna-card { width: 100% !important; }
    .cuna-pad { padding: 28px 22px !important; }
    .cuna-h1 { font-size: 30px !important; }
    .cuna-btn a { display: block !important; }
  }
  @media (prefers-color-scheme: dark) {
    .cuna-page { background-color: #1F1A17 !important; }
    .cuna-box { background-color: #2B2420 !important; border-color: #4A3F38 !important; }
    .cuna-ink { color: #F5F0E8 !important; }
    .cuna-soft { color: #CFC4B8 !important; }
    .cuna-faint { color: #A89C92 !important; }
    .cuna-rule { border-color: #4A3F38 !important; }
    .cuna-word, .cuna-link { color: #E08A62 !important; }
  }
  [data-ogsc] .cuna-ink { color: #F5F0E8 !important; }
  [data-ogsc] .cuna-soft { color: #CFC4B8 !important; }
  [data-ogsc] .cuna-word, [data-ogsc] .cuna-link { color: #E08A62 !important; }
</style>
</head>
<body class="cuna-page" style="margin:0;padding:0;background-color:${SAND};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${SAND};">${esc(e.preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" class="cuna-page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${SAND}" style="background-color:${SAND};">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" class="cuna-card" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;border-collapse:separate;">
        <tr>
          <td align="center" style="padding:4px 0 22px;">
            <a href="https://hellocuna.com" class="cuna-word" style="font-family:${HEAD_FONT};font-size:38px;line-height:40px;font-weight:600;color:${TERRACOTTA};text-decoration:none;letter-spacing:0.5px;">cuna</a>
          </td>
        </tr>
        <tr>
          <td class="cuna-box cuna-pad" bgcolor="#FFFFFF" align="center" style="background-color:#FFFFFF;border:1px solid ${LINE};border-radius:16px;padding:40px 40px 36px;">
            <h1 class="cuna-h1 cuna-ink" style="margin:0 0 14px;font-family:${HEAD_FONT};font-size:34px;line-height:38px;font-weight:600;color:${INK};">${esc(e.heading)}</h1>
${e.lines.map(l => `            <p class="cuna-soft" style="margin:0 0 26px;font-family:${BODY_FONT};font-size:17px;line-height:26px;color:${SOFT};">${esc(l)}</p>`).join('\n')}
            <table role="presentation" class="cuna-btn" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
              <tr>
                <td align="center" bgcolor="${TERRACOTTA}" style="background-color:${TERRACOTTA};border-radius:12px;">
                  <!--[if mso]>
                  <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:54px;v-text-anchor:middle;width:280px;" arcsize="22%" stroke="f" fillcolor="${TERRACOTTA}">
                    <w:anchorlock/>
                    <center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:18px;font-weight:bold;">${esc(e.button)}</center>
                  </v:roundrect>
                  <![endif]-->
                  <!--[if !mso]><!-- -->
                  <a href="${href}" style="display:inline-block;padding:16px 40px;font-family:${BODY_FONT};font-size:18px;line-height:22px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;background-color:${TERRACOTTA};">${esc(e.button)}</a>
                  <!--<![endif]-->
                </td>
              </tr>
            </table>
            <p class="cuna-faint" style="margin:26px 0 6px;font-family:${BODY_FONT};font-size:13px;line-height:20px;color:${FAINT};">If the button doesn't work, copy this link into your browser:</p>
            <p style="margin:0 0 24px;font-family:${BODY_FONT};font-size:13px;line-height:20px;word-break:break-all;"><a href="${href}" class="cuna-link" style="color:${TERRACOTTA};text-decoration:underline;">${href}</a></p>
            <p class="cuna-soft" style="margin:0;font-family:${BODY_FONT};font-size:14px;line-height:22px;color:${SOFT};">${esc(e.after)}</p>
          </td>
        </tr>
        <tr>
          <td align="center" class="cuna-rule" style="padding:24px 16px 8px;">
${FOOTER_LINES.map((l, i) => `            <p class="cuna-faint" style="margin:0${i ? '' : ''};font-family:${BODY_FONT};font-size:12px;line-height:19px;color:${FAINT};">${l.includes('@') ? `<a href="mailto:${l}" class="cuna-faint" style="color:${FAINT};text-decoration:underline;">${l}</a>` : esc(l)}</p>`).join('\n')}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`
}

export function renderText(e, url = e.url) {
  return [
    e.heading, '', ...e.lines, '',
    `${e.button}:`, url, '',
    e.after, '', '--', ...FOOTER_LINES, '',
  ].join('\n')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(join(here, 'templates'), { recursive: true })
  mkdirSync(join(here, 'previews'), { recursive: true })
  for (const [name, e] of Object.entries(EMAILS)) {
    writeFileSync(join(here, 'templates', `${name}.html`), renderHtml(e))
    writeFileSync(join(here, 'templates', `${name}.txt`), renderText(e))
    writeFileSync(join(here, 'templates', `${name}.subject.txt`), e.subject + '\n')
    writeFileSync(join(here, 'previews', `${name}.html`), renderHtml(e, e.sampleUrl))
    console.log('built', name)
  }
}
