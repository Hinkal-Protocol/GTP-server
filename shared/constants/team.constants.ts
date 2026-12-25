export const TEAM_ROLE = {
  owner: 'owner',
  admin: 'admin',
  member: 'member',
} as const;

export const TEAM_ROLE_VALUES = Object.values(TEAM_ROLE);

export const TEAM_MEMBER_STATUS = {
  invited: 'invited',
  joined: 'joined',
} as const;

export const TEAM_MEMBER_STATUS_VALUES = Object.values(TEAM_MEMBER_STATUS);

export const TEAM_SPACE_HEADER = 'x-gtp-space';
export const TEAM_SPACE_PERSONAL = 'personal';

export const TEAM_NAME_MAX_LENGTH = 60;
export const TEAM_INVITES_PER_SEND = 20;
export const TEAM_INVITE_TTL_DAYS = 14;

export const teamAlreadyInvited = (email: string): string =>
  `${email} is already invited. To send the invite again, click their role in the list and choose Resend invite.`;

export const PUBLIC_EMAIL_DOMAINS = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|aol)$/i;
