import {
  CHAT_ACTION,
  CHAT_COPY,
  type ChatAction,
  type ChatCopy,
  type ChatFileInput,
  type ChatTurn,
  EMAIL_PATTERN,
  fillCopy,
  IDEAS_QUEUE_MAX,
  MESSAGE_INTENT,
  QUESTION_MAX_LENGTH,
  SHARED_FILES_LEAD,
  SHARPEN_KIND,
  type UnderstoodMessage,
  type UnderstoodQuestion,
} from '@gtp/shared';
import { Gemini } from '@/API';
import { isReadableFile, Logger } from '@/functions/utils';
import {
  ADDRESS_TO_YOU_MAX_TOKENS,
  ADDRESS_TO_YOU_PROMPT,
  EMAIL_ADDRESS,
  FILE_IDEAS_MAX_TOKENS,
  FILE_IDEAS_PROMPT,
  FILE_TYPE_UNREADABLE_ANSWER,
  FILE_UNREADABLE_ANSWER,
  GEMINI_MODEL,
  HELP_ANSWER_MAX_LENGTH,
  LONE_ACTIONS,
  UNDERSTAND_CHAT_INTENT,
  UNDERSTAND_FAILED_ANSWER,
  UNDERSTAND_IDEAS_MAX,
  UNDERSTAND_MAX_TOKENS,
  UNDERSTAND_PROMPT,
} from '@/constants';
import { chatCopy, languageCode } from '@/services/chat-copy/chat-copy';
import { recipientRefusal } from '../blocked-emails/blocked-emails';
import { hasUsableFiles } from '../requests/request-files';
import { askAboutFiles, readFilesForModel } from './file-content';
import { sharpenQuestion } from './sharpen-question';

interface UnderstandReply {
  intent?: unknown;
  question?: unknown;
  answerNote?: unknown;
  files?: unknown;
  lead?: unknown;
  ideas?: unknown;
  idea_files?: unknown;
  question_files?: unknown;
  only_questions?: unknown;
  answer?: unknown;
  action?: unknown;
  more_actions?: unknown;
  recipient?: unknown;
  others?: unknown;
  aboutAsker?: unknown;
  capped?: unknown;
  language?: unknown;
  asked?: unknown;
}

interface ActionReply {
  kind?: unknown;
  questions?: unknown;
  question?: unknown;
  text?: unknown;
  edits?: unknown;
  email?: unknown;
  name?: unknown;
  also?: unknown;
}

interface MessageContext {
  message: string;
  history: ChatTurn[];
  files: ChatFileInput[];
  shared?: ChatFileInput[];
  askerProfile: string;
  askerEmail: string | null;
  repeats?: string[];
  drafted?: number;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const LIST_ITEM = /^\d{1,2}\.\s/;
const INLINE_ITEM = /(^|[:?.!]\s+)(\d{1,2})\.\s/g;
const CLAUSE_BREAK = /,|\s(?:and|or)\s/g;

const inlineItems = (line: string): string[] => {
  const starts: number[] = [];
  for (const match of line.matchAll(INLINE_ITEM)) {
    if (Number(match[2]) === starts.length + 1) starts.push((match.index ?? 0) + match[1].length);
  }
  if (starts.length < 2) return [line];
  const items = starts.map((start, index) => line.slice(start, starts[index + 1]).trim());
  const last = items[items.length - 1];
  const end = last.indexOf('? ');
  const tail = end < 0 ? '' : last.slice(end + 1).trim();
  if (tail) items[items.length - 1] = last.slice(0, end + 1);
  const lead = line.slice(0, starts[0]).trim();
  return [...(lead ? [lead, ''] : []), ...items, ...(tail ? ['', tail] : [])];
};

const lines = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const split = value.split('\n').flatMap((line) => inlineItems(text(line)));
  const spaced = split.flatMap((line, index) => {
    const before = split[index - 1];
    const turns = Boolean(line && before) && LIST_ITEM.test(line) !== LIST_ITEM.test(before);
    return turns ? ['', line] : [line];
  });
  return spaced
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const comparable = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[?.!,\s]+/g, ' ')
    .trim();

const chatContent = (
  { message, history, repeats = [] }: MessageContext,
  sections: string[] = [],
  earlier: string[] = [],
): string =>
  [
    history.length > 0 && `HISTORY:\n${history.map((turn) => `${turn.from.toUpperCase()}: ${turn.text}`).join('\n')}`,
    sections.length > 0 && `FILES:\n${sections.join('\n\n')}`,
    earlier.length > 0 && `EARLIER FILES:\n${earlier.join('\n\n')}`,
    repeats.length > 0 && `ALREADY IN HISTORY, never offer these again: ${repeats.join(' | ')}`,
    message && `MESSAGE: ${message}`,
  ]
    .filter(Boolean)
    .join('\n\n');

// Every question asked, offered or sent so far is written out in the history.
const inHistory = (history: ChatTurn[]) => {
  const said = ` ${comparable(history.map((turn) => turn.text).join(' '))} `;
  return (value: string): boolean => said.includes(` ${comparable(value)} `);
};

// Apostrophes and spacing differ between what the model writes and what the chat shows.
const loose = (value: string): string => value.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

// An idea that opens with a question already in the chat, before a comma, "and" or "or", only adds detail to it.
const extendsAsked = (said: string, idea: string): boolean =>
  [...idea.matchAll(CLAUSE_BREAK)].some((match) => said.includes(`${loose(idea.slice(0, match.index))}?`));

const freshIdeas = (
  ideas: unknown,
  { history }: MessageContext,
  aboutNewFile: (idea: string) => boolean = () => false,
): string[] => {
  const seen = inHistory(history);
  const said = loose(history.map((turn) => turn.text).join(' '));
  return (Array.isArray(ideas) ? ideas : [])
    .map(text)
    .filter((idea) => idea && (aboutNewFile(idea) || (!seen(idea) && !extendsAsked(said, idea))))
    .slice(0, UNDERSTAND_IDEAS_MAX);
};

const fullBatch = (fresh: string[]): boolean => fresh.length >= UNDERSTAND_IDEAS_MAX;

const owedAfter = ({ capped, asked }: UnderstandReply, fresh: string[]): number =>
  capped === true && fullBatch(fresh) && typeof asked === 'number' && Number.isFinite(asked)
    ? Math.max(0, Math.min(Math.floor(asked), IDEAS_QUEUE_MAX) - fresh.length)
    : 0;

// Waited for only when a fixed line is needed; English when there's no language or it can't be translated.
const copyIn = async (language: string): Promise<ChatCopy> =>
  (language && (await chatCopy(language).catch(() => null))) || CHAT_COPY;

const leadFor = async (reply: UnderstandReply, fresh: string[], language: string): Promise<string> => {
  const { lead, ideas, capped } = reply;
  const owed = owedAfter(reply, fresh);
  if (owed > 0)
    return fillCopy((await copyIn(language)).ideasBatchLead, { next: Math.min(owed, UNDERSTAND_IDEAS_MAX) });
  if (capped === true && fullBatch(fresh)) return text(lead) || (await copyIn(language)).ideasCappedLead;
  return Array.isArray(ideas) && ideas.map(text).filter(Boolean).length === fresh.length ? text(lead) : '';
};

const situationReply = async (
  reply: UnderstandReply,
  ideas: string[],
  language = '',
  { first = [], ideaFiles = {} }: { first?: string[]; ideaFiles?: Record<string, string[]> } = {},
): Promise<UnderstoodMessage> => {
  const more = owedAfter(reply, ideas);
  const lead = await leadFor(reply, ideas, language);
  const shown = [...first.filter((idea) => !ideas.includes(idea) && ideaFiles[idea]?.length), ...ideas];
  const kept = Object.fromEntries(Object.entries(ideaFiles).filter(([idea]) => shown.includes(idea)));
  return {
    intent: MESSAGE_INTENT.situation,
    lead,
    ideas: shown,
    ...(more > 0 && { more }),
    ...(Object.keys(kept).length > 0 && { ideaFiles: kept }),
  };
};

const withIdeaTexts = (reply: UnderstandReply): UnderstandReply => {
  if (!Array.isArray(reply.ideas) || !reply.ideas.some((idea) => typeof idea === 'object' && idea !== null))
    return reply;
  const ideas = reply.ideas as { text?: unknown; files?: unknown }[];
  return {
    ...reply,
    ideas: ideas.map((idea) => (typeof idea === 'string' ? idea : idea?.text)),
    idea_files: ideas.map((idea) => (typeof idea === 'object' && idea !== null ? idea.files : [])),
  };
};

const withActionIntent = (reply: UnderstandReply): UnderstandReply => {
  const { kind } = (reply.action ?? {}) as ActionReply;
  const kindAsIntent =
    typeof kind === 'string' && reply.intent === kind && Object.values<string>(CHAT_ACTION).includes(kind);
  return kindAsIntent ? { ...reply, intent: MESSAGE_INTENT.action } : reply;
};

const ideaFilesOf = (
  { ideas, idea_files: named }: UnderstandReply,
  known: (value: unknown) => string[],
): Record<string, string[]> =>
  Object.fromEntries(
    (Array.isArray(ideas) ? ideas : []).flatMap((idea, index) => {
      const files = known(Array.isArray(named) ? named[index] : []);
      return text(idea) && files.length > 0 ? [[text(idea), files]] : [];
    }),
  );

const attachedFilesOf =
  (attached: string[]) =>
  (value: unknown): string[] => [
    ...new Set((Array.isArray(value) ? value : []).map(text).filter((name) => attached.includes(name))),
  ];

// The model names questions by their text; any it didn't take from the history is made up, so it's dropped.
const chatAction = (value: unknown, { history }: MessageContext): ChatAction | null => {
  const { kind, questions, question, text: wording, edits, email, name } = (value ?? {}) as ActionReply;
  const seen = inHistory(history);
  const named = (Array.isArray(questions) ? questions : []).map(text).filter((item) => item && seen(item));
  switch (kind) {
    case CHAT_ACTION.add:
    case CHAT_ACTION.remove:
    case CHAT_ACTION.resend:
    case CHAT_ACTION.cancel:
      return named.length > 0 ? { kind, questions: named } : null;
    case CHAT_ACTION.edit: {
      const many = (Array.isArray(edits) ? edits : [])
        .map((edit: ActionReply) => ({
          question: text(edit?.question),
          text: text(edit?.text).slice(0, QUESTION_MAX_LENGTH),
        }))
        .filter((edit) => edit.text && edit.question && seen(edit.question));
      if (many.length > 1) return { kind, question: many[0].question, text: many[0].text, edits: many };
      const [only] = many;
      const reworded = text(wording).slice(0, QUESTION_MAX_LENGTH) || only?.text || '';
      const current = text(question) || only?.question || '';
      return reworded ? { kind, question: seen(current) ? current : '', text: reworded } : null;
    }
    case CHAT_ACTION.finish:
    case CHAT_ACTION.show:
      return { kind };
    case CHAT_ACTION.subject: {
      const address = text(email).toLowerCase();
      if (!EMAIL_PATTERN.test(address)) return null;
      return { kind, email: address, ...(text(name) && { name: text(name) }) };
    }
    default:
      return null;
  }
};

// Only an address MESSAGE spells out counts, and HISTORY's once MESSAGE picks people, so a guess never picks anyone.
const recipientOf = (value: unknown, { message }: MessageContext): string => {
  const email = text(value).toLowerCase();
  return EMAIL_PATTERN.test(email) && message.toLowerCase().includes(email) ? email : '';
};

const actionsOf = ({ action, more_actions: more }: UnderstandReply): ActionReply[] =>
  [action, ...(Array.isArray(more) ? more : [])].map((value) => (value ?? {}) as ActionReply);

const readAction = (raw: ActionReply, context: MessageContext): { raw: ActionReply; action: ChatAction }[] => {
  const action = chatAction(raw, context);
  return action ? [{ raw, action }] : [];
};

const recipientsOf = (reply: UnderstandReply, context: MessageContext): string[] => {
  const { recipient, others } = reply;
  const subject = actionsOf(reply).find(({ kind }) => kind === CHAT_ACTION.subject);
  const named = [subject?.email, recipient, ...(Array.isArray(others) ? others : [])];
  const picksPeople = Boolean(subject) || named.some((value) => recipientOf(value, context));
  const earlier = [...context.history.slice(-1), ...context.history.filter(({ from }) => from === 'asker')];
  const turns = [...(picksPeople ? earlier.map((turn) => turn.text) : []), context.message];
  const message = turns.join('\n').toLowerCase();
  const people = new Set(named.map((value) => recipientOf(value, { ...context, message })).filter(Boolean));
  return [...people].sort((a, b) => message.lastIndexOf(a) - message.lastIndexOf(b));
};

const sharedFilesOf = (value: unknown, { history }: MessageContext): string[] => {
  const shared = history
    .filter((turn) => turn.from === 'asker' && turn.text.startsWith(SHARED_FILES_LEAD))
    .map((turn) => turn.text);
  const named = (Array.isArray(value) ? value : [])
    .map(text)
    .filter((name) => name && shared.some((line) => line.includes(name)));
  return [...new Set(named)];
};

const ownWords = (value: string, { message, history }: MessageContext): boolean =>
  comparable(message).includes(comparable(value)) || inHistory(history)(value);

// "Add" naming questions GTP never offered means the questioner wrote new ones, so they're asked as questions.
const writtenQuestion = (value: unknown, { history, message }: MessageContext): string => {
  const { kind, questions, also } = (value ?? {}) as ActionReply;
  if (kind !== CHAT_ACTION.add || !/\p{L}/u.test(message)) return '';
  const seen = inHistory(history);
  return [...(Array.isArray(questions) ? questions : []), also]
    .map(text)
    .filter((item) => item && !seen(item))
    .join(' ');
};

const withoutAddresses = async (question: string, addresses: string[]): Promise<string> => {
  const named = addresses.filter((address) => question.toLowerCase().includes(address));
  if (!named.length) return question;
  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'understand',
      max_tokens: ADDRESS_TO_YOU_MAX_TOKENS,
      system: ADDRESS_TO_YOU_PROMPT,
      content: `ADDRESSES: ${named.join(', ')}\nQUESTION: ${question}`,
      json: true,
    });
    const parsed = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as UnderstandReply;
    const written = lines(parsed.question);
    return written && !named.some((address) => written.toLowerCase().includes(address)) ? written : question;
  } catch (error) {
    Logger.error('Taking the address out of a question failed:', error);
    return question;
  }
};

const alsoAsked = async (
  value: unknown,
  action: ChatAction,
  addresses: string[],
): Promise<UnderstoodQuestion | null> => {
  const typed = text((value as ActionReply | null)?.also).slice(0, QUESTION_MAX_LENGTH);
  if (action.kind === CHAT_ACTION.finish || !typed) return null;
  const named = 'questions' in action ? action.questions : [];
  if (named.some((question) => comparable(question) === comparable(typed))) return null;
  const written = await withoutAddresses(typed, addresses);
  const sharpened = await sharpenQuestion(written, []);
  return sharpened.kind === SHARPEN_KIND.offTopic ? null : { question: text(written), sharpened };
};

const classify = async (context: MessageContext): Promise<UnderstandReply | null> => {
  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'understand',
      max_tokens: UNDERSTAND_MAX_TOKENS,
      system: UNDERSTAND_PROMPT,
      content: [context.askerProfile && `ASKER PROFILE: ${context.askerProfile}`, chatContent(context)]
        .filter(Boolean)
        .join('\n\n'),
      json: true,
    });
    return withActionIntent(
      withIdeaTexts(JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as UnderstandReply),
    );
  } catch (error) {
    Logger.error('Understanding a chat message failed:', error);
    return null;
  }
};

const situationIdeas = async (
  reply: UnderstandReply,
  context: MessageContext,
): Promise<{ ideas: string[]; ideaFiles: Record<string, string[]> }> => {
  const known = (value: unknown) => sharedFilesOf(value, context);
  const offered = (Array.isArray(reply.ideas) ? reply.ideas : []).map(text).filter(Boolean);
  const wanted = Math.min(offered.length, UNDERSTAND_IDEAS_MAX);
  const fresh = freshIdeas(offered, context);
  if (fresh.length >= wanted) return { ideas: fresh, ideaFiles: ideaFilesOf(reply, known) };
  const retry = await classify({ ...context, repeats: offered.filter((idea) => !fresh.includes(idea)) });
  const more = retry?.intent === MESSAGE_INTENT.situation ? freshIdeas(retry.ideas, context) : [];
  const added = more.filter((idea) => !fresh.some((kept) => comparable(kept) === comparable(idea)));
  return {
    ideas: [...fresh, ...added].slice(0, wanted),
    ideaFiles: { ...ideaFilesOf(reply, known), ...(retry ? ideaFilesOf(retry, known) : {}) },
  };
};

const ideasFromFiles = async (
  context: MessageContext,
  attached: ChatFileInput[] = context.files,
): Promise<{ understood: UnderstoodMessage; recipients?: string[]; language?: string }> => {
  if (!context.files.some(isReadableFile)) {
    return { understood: { intent: MESSAGE_INTENT.help, answer: FILE_TYPE_UNREADABLE_ANSWER } };
  }
  try {
    const earlier = context.shared ?? [];
    const read = await readFilesForModel([...context.files, ...earlier]);
    const reply = await askAboutFiles(read, (sections, files) =>
      new Gemini().chat({
        model: GEMINI_MODEL,
        feature: 'file-ideas',
        max_tokens: FILE_IDEAS_MAX_TOKENS,
        system: FILE_IDEAS_PROMPT,
        content: chatContent(context, sections.slice(0, context.files.length), sections.slice(context.files.length)),
        files,
        json: true,
      }),
    );
    const parsed = withIdeaTexts(
      JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as UnderstandReply,
    );
    const { lead, ideas } = parsed;
    const recipients = recipientsOf(parsed, context);
    const language = languageCode(parsed.language);
    const proposed = text(parsed.question);
    const ownQuestion = text(context.message.replace(EMAIL_ADDRESS, ''));
    const typed =
      parsed.intent === MESSAGE_INTENT.question &&
      proposed &&
      ownQuestion &&
      !comparable(context.message).includes(comparable(proposed)) &&
      !inHistory(context.history)(proposed);
    const cleaned = typed ? text((await withoutAddresses(context.message, recipients)).replace(EMAIL_ADDRESS, '')) : '';
    const own = cleaned && ownWords(cleaned, context) ? cleaned : ownQuestion;
    const known = attachedFilesOf([...context.files, ...earlier].filter(isReadableFile).map((file) => file.name));
    const named = known(parsed.question_files);
    const namedFiles = ideaFilesOf(parsed, known);
    const suggested = (Array.isArray(ideas) ? ideas : []).map(text).filter(Boolean);
    const repeatsIdea =
      named.length === 0 && suggested.some((idea) => comparable(idea) === comparable(proposed) && !namedFiles[idea]);
    const nothingToConfirm = parsed.only_questions === true && suggested.length > 0;
    const question = repeatsIdea || nothingToConfirm ? '' : (typed ? own : proposed).slice(0, QUESTION_MAX_LENGTH);
    const files = named.length > 0 ? named : known(context.files.map((file) => file.name));
    const questionFiles = [...context.files, ...earlier].filter(
      (file) => isReadableFile(file) && files.includes(file.name),
    );
    const checked =
      question && questionFiles.length > 0 ? hasUsableFiles(question, questionFiles) : Promise.resolve(true);
    if (parsed.intent === MESSAGE_INTENT.question && question) {
      const [sharpened, checkable] = await Promise.all([sharpenQuestion(question, files), checked]);
      if (!checkable) {
        return { understood: { intent: MESSAGE_INTENT.help, answer: FILE_UNREADABLE_ANSWER }, recipients, language };
      }
      const understood: UnderstoodMessage =
        sharpened.kind === SHARPEN_KIND.offTopic
          ? { intent: MESSAGE_INTENT.offTopic }
          : { intent: MESSAGE_INTENT.question, question, sharpened, files };
      return { understood, recipients, language };
    }
    const newNames = attached
      .filter((file) => !earlier.some((shared) => shared.data === file.data))
      .map((file) => file.name);
    const namesNewFile = (names: string[] = []): boolean => names.some((name) => newNames.includes(name));
    const fresh = freshIdeas(ideas, context, (idea) => namesNewFile(namedFiles[idea]));
    const checkable = await checked;
    const whole = checkable ? freshIdeas([question], context, () => namesNewFile(files)) : [];
    const ideaFiles = { ...namedFiles, ...(whole[0] && { [whole[0]]: files }) };
    if (fresh.length > 0 || whole.length > 0) {
      const understood = await situationReply(parsed, fresh, language, { first: whole, ideaFiles });
      return { understood, recipients, language };
    }
    return {
      understood: {
        intent: MESSAGE_INTENT.help,
        answer: (checkable && text(lead).slice(0, HELP_ANSWER_MAX_LENGTH)) || FILE_UNREADABLE_ANSWER,
      },
      recipients,
      language,
    };
  } catch (error) {
    Logger.error('Reading shared files failed:', error);
    return { understood: { intent: MESSAGE_INTENT.help, answer: FILE_UNREADABLE_ANSWER } };
  }
};

const fixedReply = async (
  language: string,
  key: keyof typeof CHAT_COPY,
  values: Record<string, string> = {},
): Promise<UnderstoodMessage> => ({
  intent: MESSAGE_INTENT.help,
  answer: fillCopy((await copyIn(language))[key], values),
});

const replyTo = async (
  reply: UnderstandReply | null,
  context: MessageContext,
  language: string,
): Promise<UnderstoodMessage> => {
  const answer = lines(reply?.answer).slice(0, HELP_ANSWER_MAX_LENGTH);

  if (reply?.intent === MESSAGE_INTENT.offTopic) return { intent: MESSAGE_INTENT.offTopic, ...(answer && { answer }) };

  if (reply?.intent === MESSAGE_INTENT.action) {
    const read = actionsOf(reply).flatMap((raw) => readAction(raw, context));
    const changes = read.filter(({ action }) => !LONE_ACTIONS.includes(action.kind));
    const kept = read.length > 1 && changes.length > 0 ? changes : read.slice(0, 1);
    const [lead, ...rest] = kept;
    if (lead) {
      const { raw, action } = lead;
      const also = await alsoAsked(raw, action, recipientsOf(reply, context));
      return {
        intent: MESSAGE_INTENT.action,
        action,
        answer,
        ...(rest.length > 0 && { more: rest.map((later) => later.action) }),
        ...(also && { also }),
      };
    }
    const { kind, name } = (reply.action ?? {}) as ActionReply;
    if (kind === CHAT_ACTION.subject) {
      const first = text(name).split(/\s+/)[0];
      const copy = await copyIn(language);
      const one = context.drafted === 1;
      const named = one ? copy.emailNeededNamedOne : copy.emailNeededNamedMany;
      const unnamed = one ? copy.emailNeededOne : copy.emailNeededMany;
      return {
        intent: MESSAGE_INTENT.help,
        answer: first ? fillCopy(named, { name: first }) : unnamed,
        asksEmail: true,
      };
    }
    const written = writtenQuestion(reply.action, context);
    if (!written) return fixedReply(language, 'actionUnclear');
    return replyTo(
      { intent: MESSAGE_INTENT.question, question: written, recipient: reply.recipient },
      context,
      language,
    );
  }

  const answers = reply?.intent === MESSAGE_INTENT.help || reply?.intent === UNDERSTAND_CHAT_INTENT;
  if (answers && answer) return { intent: MESSAGE_INTENT.help, answer };

  if (reply?.intent === MESSAGE_INTENT.situation) {
    const { ideas, ideaFiles } = await situationIdeas(reply, context);
    if (ideas.length > 0) return situationReply(reply, ideas, language, { ideaFiles });
    if (Array.isArray(reply.ideas) && reply.ideas.length > 0) return fixedReply(language, 'ideasExhausted');
  }

  const asked = lines(reply?.question);
  const own = Boolean(asked) && ownWords(asked, context);
  const written = own ? asked : lines(context.message);
  const answerNote = own ? text(reply?.answerNote) : '';
  const files = sharedFilesOf(reply?.files, context);
  const kept = await withoutAddresses(written, reply ? recipientsOf(reply, context) : []);
  const question = text(kept);
  const sharpened = await sharpenQuestion(kept, files, answerNote);
  // An off-topic question would wait for an edit that never comes, so it gets the off-topic reply instead.
  if (sharpened.kind === SHARPEN_KIND.offTopic) return { intent: MESSAGE_INTENT.offTopic };
  return { intent: MESSAGE_INTENT.question, question, sharpened, ...(files.length > 0 && { files }) };
};

// aboutAsker stays server-side: it only tells the controller whether the message is worth saving to the asker's profile.
// Several addresses send the same questions to each; "others" are the ones besides the person picked or named first.
const withRecipient = async (
  understood: UnderstoodMessage,
  askerEmail: string | null,
  recipients: string[] = [],
): Promise<UnderstoodMessage> => {
  const actions = understood.intent === MESSAGE_INTENT.action ? [understood.action, ...(understood.more ?? [])] : [];
  const subject = actions.find((action) => action.kind === CHAT_ACTION.subject);
  const picked = subject?.kind === CHAT_ACTION.subject ? subject.email : '';
  const [listed = ''] = recipients;
  const named = [...new Set([...recipients, picked].filter(Boolean))];
  const refusals = await Promise.all(named.map((email) => recipientRefusal(email, askerEmail)));
  const reasons = refusals.map(({ reason }) => reason);
  const blocked = named.filter((_, index) => refusals[index].blocked);
  const unreachable = [...new Set(refusals.filter((refusal) => !refusal.blocked).map(({ reason }) => reason))]
    .filter(Boolean)
    .join(' ');
  const [first = '', ...others] = named.filter((_, index) => !reasons[index]);
  if (picked && !first)
    return {
      intent: MESSAGE_INTENT.help,
      answer: '',
      ...(unreachable && { unreachable }),
      ...(blocked.length > 0 && { blocked }),
    };
  const explained =
    understood.intent === MESSAGE_INTENT.help &&
    named.some((email, index) => reasons[index] && understood.answer.includes(email.split('@')[1]));
  const recipient = listed ? first : '';
  const repicked = (action: ChatAction): ChatAction =>
    action === subject ? { kind: CHAT_ACTION.subject, email: first } : action;
  const kept =
    understood.intent === MESSAGE_INTENT.action && picked && picked !== first
      ? {
          ...understood,
          action: repicked(understood.action),
          ...(understood.more && { more: understood.more.map(repicked) }),
        }
      : understood;
  return {
    ...kept,
    ...(recipient && { recipient }),
    ...(others.length > 0 && { others }),
    ...(unreachable && !explained && { unreachable }),
    ...(blocked.length > 0 && !explained && { blocked }),
  };
};

export const understandMessage = async (
  context: MessageContext,
  loadShared: () => Promise<ChatFileInput[]> = async () => [],
): Promise<{ understood: UnderstoodMessage; aboutAsker: boolean }> => {
  if (context.files.length > 0) {
    const { understood, recipients, language } = await ideasFromFiles({ ...context, shared: await loadShared() });
    return {
      understood: {
        ...(await withRecipient(understood, context.askerEmail, recipients)),
        ...(language && { language }),
      },
      aboutAsker: false,
    };
  }
  const reply = await classify(context);
  if (!reply)
    return { understood: { intent: MESSAGE_INTENT.help, answer: UNDERSTAND_FAILED_ANSWER }, aboutAsker: false };
  const shared = reply.intent === MESSAGE_INTENT.situation ? await loadShared() : [];
  if (shared.length > 0) {
    const fromFiles = await ideasFromFiles({ ...context, files: shared, shared: [] }, []);
    if (fromFiles.understood.intent !== MESSAGE_INTENT.help) {
      return {
        understood: {
          ...(await withRecipient(fromFiles.understood, context.askerEmail, fromFiles.recipients)),
          ...(fromFiles.language && { language: fromFiles.language }),
        },
        aboutAsker: reply.aboutAsker === true,
      };
    }
  }
  const recipients = recipientsOf(reply, context);
  const language = languageCode(reply.language);
  const understood = await replyTo(reply, context, language);
  return {
    understood: { ...(await withRecipient(understood, context.askerEmail, recipients)), ...(language && { language }) },
    aboutAsker: reply.aboutAsker === true,
  };
};
