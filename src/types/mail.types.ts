export interface EmailCta {
  label: string;
  url: string;
  quiet?: boolean;
}

export interface EmailPerson {
  name: string;
  detail?: string;
  picture: string | null;
}

export interface EmailBoxSection {
  label?: string;
  person?: EmailPerson;
  text?: string;
  question?: string;
}

export interface EmailField {
  label: string;
  value: string;
  href?: string;
  muted?: boolean;
}

export interface EmailContent {
  preheader: string;
  cover?: boolean;
  sender?: EmailPerson;
  portrait?: EmailPerson;
  kicker?: string;
  title: string;
  paragraphs: string[];
  code?: string;
  box?: EmailBoxSection[];
  fields?: EmailField[];
  quotes?: string[];
  closing?: string;
  cta?: EmailCta;
  note?: string;
  warning?: string;
}

export interface RenderedEmail {
  html: string;
  text: string;
}

export interface AccessInviter {
  name: string;
  email: string;
  picture: string | null;
}
