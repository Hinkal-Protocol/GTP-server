export interface SlackMessage {
  ts?: string;
  text?: string;
  user?: string;
  subtype?: string;
  bot_id?: string;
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
