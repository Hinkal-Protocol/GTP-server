import type { Request } from 'express';
import { callerOf, sessionFromRequest } from '@/middlewares/requireSession';
import { RequestModel } from '@/models';
import type { RequestDocument } from '@/types';
import { spaceTeamIdOf } from '@/services/teams/space';
import { memberOf } from '@/services/teams/teams';
import { ipPayer, teamPayer } from './spend';

const spacePayerOf = async (req: Request): Promise<string | null> => {
  const teamId = spaceTeamIdOf(req);
  const session = teamId ? await sessionFromRequest(req) : null;
  return teamId && session && (await memberOf(teamId, session.googleSub)) ? teamPayer(teamId) : null;
};

export const callerPayerOf = async (req: Request): Promise<string> => {
  const spacePayer = await spacePayerOf(req);
  if (spacePayer) return spacePayer;
  const caller = await callerOf(req);
  return caller?.email?.toLowerCase() ?? ipPayer(req.ip ?? '');
};

export const askerPayerOf = ({ teamId, requesterEmail }: Pick<RequestDocument, 'teamId' | 'requesterEmail'>) =>
  (teamId && teamPayer(teamId)) || (requesterEmail || '').toLowerCase() || null;

// Calls made for a request count for the person who asked it, even when the answerer's check makes them
export const payerOf = async (req: Request): Promise<string> => {
  const { requestId } = req.params;
  if (requestId) {
    const request = await RequestModel.findOne(
      { requestId: String(requestId) },
      { requesterEmail: 1, teamId: 1 },
    ).lean();
    const asker = request && askerPayerOf(request);
    if (asker) return asker;
  }
  return callerPayerOf(req);
};
