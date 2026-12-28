import type { SLACK_FILE_IMAGE_THUMBS } from '../constants';
import type { GmailFileType } from './gmail.types';

export type SlackFileThumb = (typeof SLACK_FILE_IMAGE_THUMBS)[number];

export interface SlackFileShare {
  ts?: string;
  thread_ts?: string;
}

export type SlackFileShares = Partial<Record<'public' | 'private', Record<string, SlackFileShare[]>>>;

export type SlackFile = Partial<Record<SlackFileThumb, string>> & {
  id?: string;
  name?: string;
  title?: string;
  mimetype?: string;
  filetype?: string;
  pretty_type?: string;
  size?: number;
  mode?: string;
  is_external?: boolean;
  file_access?: string;
  is_hidden_by_limit?: boolean;
  url_private?: string;
  url_private_download?: string;
  user?: string;
  created?: number;
  channels?: string[];
  groups?: string[];
  ims?: string[];
  user_team?: string;
  source_team?: string;
  shares?: SlackFileShares;
};

export type SlackFileType = GmailFileType | 'image';

export interface SlackAttachment {
  from_url?: string;
  title?: string;
  text?: string;
  author_name?: string;
  author_subname?: string;
  is_msg_unfurl?: boolean;
  is_reply_unfurl?: boolean;
}

export interface SlackMessage {
  ts?: string;
  text?: string;
  user?: string;
  subtype?: string;
  bot_id?: string;
  files?: SlackFile[];
  attachments?: SlackAttachment[];
}

export interface SlackSharedFile {
  file: SlackFile;
  conversationId: string;
  message: SlackMessage;
  threadTs: string;
}

export interface SlackSearchedFile {
  file: SlackFile;
  conversationId: string;
}

export interface SlackFileInfo extends SlackPage {
  file?: SlackFile;
}

export interface SlackFileSearchPage extends SlackPage {
  files?: { matches?: SlackFile[] };
}

export interface SlackConversation {
  id: string;
  name?: string;
  is_im?: boolean;
  is_mpim?: boolean;
  is_ext_shared?: boolean;
  context_team_id?: string;
  user?: string;
  created?: number;
}

export interface SlackPage {
  ok: boolean;
  error?: string;
  response_metadata?: { next_cursor?: string };
}

export interface SlackConversationsPage extends SlackPage {
  channels?: SlackConversation[];
}

export interface SlackMembersPage extends SlackPage {
  members?: string[];
}

export interface SlackSearchMatch extends SlackMessage {
  team?: string;
  channel?: SlackConversation;
  permalink?: string;
}

export interface SlackSearchPage extends SlackPage {
  messages?: { matches?: SlackSearchMatch[]; paging?: { pages?: number } };
}

export interface SlackUser {
  id: string;
  real_name?: string;
  is_bot?: boolean;
  profile?: { real_name?: string; display_name?: string; email?: string; title?: string };
}

export interface SlackUserInfo extends SlackPage {
  user?: SlackUser;
}

export interface SlackPerson {
  name: string | null;
  email: string | null;
  title: string | null;
}

export interface SlackAuthTest extends SlackPage {
  user_id?: string;
  user?: string;
  team?: string;
  team_id?: string;
}
