import { TEAM_SPACE_HEADER, TEAM_SPACE_PERSONAL } from '@gtp/shared';
import type { Request } from 'express';
import type { AccountDocument } from '@/types';
import { memberOf } from './teams';

export interface Space {
  teamId: string | null;
}

export const PERSONAL_SPACE: Space = { teamId: null };

export const spaceTeamIdOf = (req: Request): string | null => {
  const value = req.get(TEAM_SPACE_HEADER)?.trim() ?? '';
  return value && value !== TEAM_SPACE_PERSONAL ? value : null;
};

// The space header only names a team; membership is checked on every call, so a removed member loses it at once.
export const spaceOf = async (req: Request, session: Pick<AccountDocument, 'googleSub'>): Promise<Space | null> => {
  const teamId = spaceTeamIdOf(req);
  if (!teamId) return PERSONAL_SPACE;
  return (await memberOf(teamId, session.googleSub)) ? { teamId } : null;
};
