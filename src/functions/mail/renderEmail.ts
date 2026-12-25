import {
  EMAIL_HEADING_FONT_SOURCES,
  EMAIL_IMAGES,
  EMAIL_PREHEADER_PAD,
  EMAIL_SANS_FONT_URL,
  EMAIL_SOCIALS,
  EMAIL_WORDMARK,
  EMAIL_THEME as T,
} from '@/constants';
import type { EmailBoxSection, EmailContent, EmailCta, EmailField, EmailPerson, RenderedEmail } from '@/types';
import { escapeHtml } from '../http';

const SENDER_SIZE = 40;
const BOX_PERSON_SIZE = 36;
const PORTRAIT_SIZE = 56;
const INITIAL_SCALE = 0.47;
const SOCIAL_ICON_SIZE = 16;
const SOCIAL_GAP = 12;
const SOCIALS_WIDTH = EMAIL_SOCIALS.length * (SOCIAL_ICON_SIZE + SOCIAL_GAP) - SOCIAL_GAP;

const fullTable = (inner: string, style = ''): string =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}">${inner}</table>`;

const fitTable = (inner: string): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0">${inner}</table>`;

const keepLastWordsTogether = (text: string): string => {
  const escaped = escapeHtml(text);
  const lastSpace = escaped.lastIndexOf(' ');
  return lastSpace < 0 ? escaped : `${escaped.slice(0, lastSpace)}&nbsp;${escaped.slice(lastSpace + 1)}`;
};

const initialOf = (name: string): string => escapeHtml(name.trim().charAt(0).toUpperCase());

const initialHtml = (name: string, size: number): string =>
  fitTable(
    `<tr><td width="${size}" height="${size}" align="center" valign="middle" bgcolor="${T.initial}" style="width:${size}px;height:${size}px;border-radius:999px;background-color:${T.initial};font-family:${T.heading};font-size:${Math.round(size * INITIAL_SCALE)}px;line-height:${size}px;color:${T.ink};text-align:center;">${initialOf(name)}</td></tr>`,
  );

const avatarHtml = ({ name, picture }: EmailPerson, size: number): string =>
  picture
    ? `<img src="${escapeHtml(picture)}" width="${size}" height="${size}" alt="${initialOf(name)}" style="display:block;width:${size}px;height:${size}px;border:0;border-radius:999px;background-color:${T.initial};font-family:${T.heading};font-size:${Math.round(size * INITIAL_SCALE)}px;line-height:${size}px;color:${T.ink};text-align:center;">`
    : initialHtml(name, size);

const personDetailHtml = (detail: string | undefined): string =>
  detail ? `<div style="font-size:15px;line-height:20px;color:${T.muted};">${escapeHtml(detail)}</div>` : '';

const personHtml = (person: EmailPerson, size: number): string =>
  fitTable(
    `<tr><td width="${size}" valign="middle" style="width:${size}px;padding:0 12px 0 0;">${avatarHtml(person, size)}</td>` +
      `<td valign="middle" style="font-family:${T.sans};">` +
      `<div style="font-size:15px;line-height:20px;font-weight:600;color:${T.ink};">${escapeHtml(person.name)}</div>` +
      `${personDetailHtml(person.detail)}</td></tr>`,
  );

const paragraphHtml = (text: string, top: number): string =>
  `<p style="margin:${top}px 0 0;font-family:${T.sans};font-size:16px;line-height:26px;color:${T.body};">${escapeHtml(text)}</p>`;

const leadHtml = (text: string, index: number): string => paragraphHtml(text, index ? 14 : 0);

const codeHtml = (code: string): string =>
  fullTable(
    `<tr><td bgcolor="${T.box}" style="background-color:${T.box};border-radius:14px;padding:24px 20px;">` +
      `<p class="code" style="margin:0;text-align:center;font-family:${T.mono};font-size:36px;line-height:44px;font-weight:600;letter-spacing:0.3em;color:${T.ink};">${escapeHtml(code)}</p>` +
      `</td></tr>`,
    'margin:22px 0 0;',
  );

const dividerHtml = (): string =>
  fullTable(
    `<tr><td height="1" style="height:1px;line-height:1px;font-size:1px;background-color:${T.divider};">&nbsp;</td></tr>`,
    'margin:16px 0;',
  );

const sectionHtml = ({ label, person, text, question }: EmailBoxSection): string =>
  [
    label
      ? `<p style="margin:0 0 6px;font-family:${T.sans};font-size:15px;line-height:20px;color:${T.muted};">${escapeHtml(label)}</p>`
      : '',
    person ? personHtml(person, BOX_PERSON_SIZE) : '',
    text
      ? `<p style="margin:0;font-family:${T.sans};font-size:16px;line-height:24px;color:${T.ink};">${escapeHtml(text)}</p>`
      : '',
    question
      ? `<p class="q" style="margin:0;font-family:${T.heading};font-size:19px;line-height:27px;letter-spacing:-0.01em;color:${T.ink};">${escapeHtml(question)}</p>`
      : '',
  ].join('');

const boxHtml = (sections: EmailBoxSection[]): string =>
  fullTable(
    `<tr><td class="box" bgcolor="${T.box}" style="background-color:${T.box};border-radius:14px;padding:20px 22px;">${sections.map(sectionHtml).join(dividerHtml())}</td></tr>`,
    'margin:22px 0 0;',
  );

const fieldValueHtml = ({ value, href, muted }: EmailField): string => {
  const text = escapeHtml(value);
  if (muted) return `<span style="color:${T.muted};">${text}</span>`;
  if (!href) return text;
  const decoration = href.startsWith('mailto:') ? 'none' : 'underline';
  return `<a href="${escapeHtml(href)}" target="_blank" style="color:${T.ink};text-decoration:${decoration};">${text}</a>`;
};

const fieldHtml = (field: EmailField, index: number): string =>
  `<tr><td style="${index ? `border-top:1px solid ${T.divider};padding:12px 0 12px;` : 'padding:0 0 12px;'}">` +
  `<p style="margin:0;font-family:${T.sans};font-size:13px;line-height:18px;color:${T.muted};">${escapeHtml(field.label)}</p>` +
  `<p style="margin:3px 0 0;font-family:${T.sans};font-size:16px;line-height:24px;color:${T.ink};">${fieldValueHtml(field)}</p></td></tr>`;

const fieldsHtml = (fields: EmailField[]): string =>
  fullTable(
    `<tr><td class="box" bgcolor="${T.box}" style="background-color:${T.box};border-radius:14px;padding:20px 22px 8px;">${fullTable(fields.map(fieldHtml).join(''))}</td></tr>`,
    'margin:22px 0 0;',
  );

const quoteHtml = (text: string): string =>
  `<p style="margin:12px 0 0;font-family:${T.sans};font-size:18px;line-height:26px;color:${T.ink};">${escapeHtml(text)}</p>`;

const buttonLinkHtml = ({ label, url }: EmailCta, color: string, padding: string): string =>
  `<a href="${escapeHtml(url)}" target="_blank" style="display:block;padding:${padding};font-family:${T.sans};font-size:16px;line-height:20px;font-weight:500;color:${color};text-decoration:none;text-align:center;border-radius:999px;">${escapeHtml(label)}</a>`;

const buttonHtml = (cta: EmailCta, top = 28): string =>
  fullTable(
    cta.quiet
      ? `<tr><td align="center" style="border:1px solid ${T.outline};border-radius:999px;">${buttonLinkHtml(cta, T.ink, '15px 20px')}</td></tr>`
      : `<tr><td align="center" bgcolor="${T.button}" style="background-color:${T.button};border-radius:999px;">${buttonLinkHtml(cta, T.buttonInk, '16px 20px')}</td></tr>`,
    `margin:${top}px 0 0;`,
  );

const noteHtml = (note: string): string =>
  `<p style="margin:16px 0 0;font-family:${T.sans};font-size:15px;line-height:22px;color:${T.muted};">${escapeHtml(note)}</p>`;

const warningHtml = (warning: string): string =>
  `<p style="margin:16px 0 0;font-family:${T.sans};font-size:15px;line-height:22px;color:${T.danger};">${escapeHtml(warning)}</p>`;

const socialHtml = ({ label, url, icon }: (typeof EMAIL_SOCIALS)[number], index: number): string =>
  `<td valign="middle" style="padding:0 0 0 ${index ? SOCIAL_GAP : 0}px;"><a href="${url}" target="_blank" style="text-decoration:none;"><img src="${icon}" width="${SOCIAL_ICON_SIZE}" height="${SOCIAL_ICON_SIZE}" alt="${label}" style="display:block;width:${SOCIAL_ICON_SIZE}px;height:${SOCIAL_ICON_SIZE}px;border:0;"></a></td>`;

const footerRowHtml = (): string =>
  fullTable(
    `<tr><td width="21" valign="middle" style="width:21px;padding:0 8px 0 0;"><img src="${EMAIL_IMAGES.mark}" width="21" height="18" alt="GTP" style="display:block;width:21px;height:18px;border:0;"></td>` +
      `<td valign="middle" style="font-family:${T.sans};font-size:13px;line-height:18px;color:${T.muted};">${EMAIL_WORDMARK}</td>` +
      `<td width="${SOCIALS_WIDTH}" align="right" valign="middle" style="width:${SOCIALS_WIDTH}px;padding:0 0 0 8px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="right"><tr>${EMAIL_SOCIALS.map(socialHtml).join('')}</tr></table></td></tr>`,
  );

const footerHtml = (): string =>
  fullTable(
    `<tr><td style="border-top:1px solid ${T.rule};padding:22px 0 0;">${footerRowHtml()}</td></tr>`,
    'margin:44px 0 0;',
  );

const coverHtml = (): string =>
  `<tr><td style="padding:0;line-height:0;font-size:0;"><img src="${EMAIL_IMAGES.cover}" width="600" height="240" alt="${EMAIL_WORDMARK}" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;background-color:${T.canvas};color:${T.ink};font-family:${T.sans};font-size:16px;"></td></tr>`;

const wordmarkHtml = (): string =>
  `<img src="${EMAIL_IMAGES.wordmark}" width="184" height="22" alt="${EMAIL_WORDMARK}" style="display:block;width:184px;height:22px;border:0;margin:0 0 36px;">`;

const cardBodyHtml = (content: EmailContent): string =>
  [
    content.cover ? '' : wordmarkHtml(),
    content.sender ? `<div style="margin:0 0 20px;">${personHtml(content.sender, SENDER_SIZE)}</div>` : '',
    content.portrait ? `<div style="margin:0 0 22px;">${avatarHtml(content.portrait, PORTRAIT_SIZE)}</div>` : '',
    content.kicker
      ? `<p style="margin:0 0 8px;font-family:${T.sans};font-size:13px;line-height:18px;color:${T.muted};">${escapeHtml(content.kicker)}</p>`
      : '',
    `<h1 class="t" style="margin:0 0 12px;font-family:${T.heading};font-size:34px;line-height:40px;font-weight:400;letter-spacing:-0.02em;color:${T.ink};">${keepLastWordsTogether(content.title)}</h1>`,
    content.paragraphs.map(leadHtml).join(''),
    content.code ? codeHtml(content.code) : '',
    content.box ? boxHtml(content.box) : '',
    content.fields ? fieldsHtml(content.fields) : '',
    (content.quotes ?? []).map(quoteHtml).join(''),
    content.closing ? paragraphHtml(content.closing, 20) : '',
    content.cta ? buttonHtml(content.cta) : '',
    content.secondCta ? buttonHtml(content.secondCta, 12) : '',
    content.note ? noteHtml(content.note) : '',
    content.warning ? warningHtml(content.warning) : '',
    footerHtml(),
  ].join('');

const cardHtml = (content: EmailContent): string =>
  content.cover
    ? `${coverHtml()}<tr><td class="card" bgcolor="${T.card}" style="background-color:${T.card};border-radius:0 0 16px 16px;padding:36px 48px 40px;">${cardBodyHtml(content)}</td></tr>`
    : `<tr><td class="card" bgcolor="${T.card}" style="background-color:${T.card};border-radius:16px;padding:44px 48px 40px;">${cardBodyHtml(content)}</td></tr>`;

const htmlFor = (content: EmailContent): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escapeHtml(content.title)}</title>
<link href="${escapeHtml(EMAIL_SANS_FONT_URL)}" rel="stylesheet">
<style>
@font-face { font-family: 'Apfel Grotezk'; src: ${EMAIL_HEADING_FONT_SOURCES}; font-weight: 400; font-style: normal; }
@media (max-width: 480px) {
  .wrap { padding: 12px 10px 28px !important; }
  .card { padding: 28px 22px 28px !important; }
  .t { font-size: 28px !important; line-height: 33px !important; }
  .q { font-size: 18px !important; line-height: 25px !important; }
  .box { padding: 18px 16px !important; }
  .code { font-size: 30px !important; letter-spacing: 0.2em !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${T.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(content.preheader)}${EMAIL_PREHEADER_PAD}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${T.canvas}" style="background-color:${T.canvas};">
<tr><td align="center" class="wrap" style="padding:40px 16px 48px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
${cardHtml(content)}
</table>
</td></tr>
</table>
</body>
</html>`;

const personText = ({ name, detail }: EmailPerson): string => (detail ? `${name} (${detail})` : name);

const sectionText = ({ label, person, text, question }: EmailBoxSection): string => {
  const lines = [person ? personText(person) : '', text ?? '', question ?? ''].filter(Boolean).join('\n');
  return label ? `${label}: ${lines}` : lines;
};

const textFor = (content: EmailContent): string =>
  [
    content.sender ? personText(content.sender) : '',
    content.kicker ?? '',
    content.title,
    ...content.paragraphs,
    content.code ?? '',
    ...(content.box ?? []).map(sectionText),
    ...(content.fields ?? []).map(({ label, value }) => `${label}: ${value}`),
    ...(content.quotes ?? []).map((quote) => `“${quote}”`),
    content.closing ?? '',
    content.cta ? `${content.cta.label}: ${content.cta.url}` : '',
    content.secondCta ? `${content.secondCta.label}: ${content.secondCta.url}` : '',
    content.note ?? '',
    content.warning ?? '',
    EMAIL_WORDMARK,
  ]
    .filter(Boolean)
    .join('\n\n');

export const renderEmail = (content: EmailContent): RenderedEmail => ({
  html: htmlFor(content),
  text: textFor(content),
});
