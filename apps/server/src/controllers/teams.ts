import {
  API_ERROR_CODES,
  HttpStatus,
  type MyRestorableTeam,
  type MyTeam,
  type MyTeamInvites,
  PROFILE_PICTURE_TYPES,
  TEAM_ROLE,
  type TeamDeleteInput,
  type TeamJoinInput,
  type UploadedPicture,
} from '@gtp/shared';
import type { Request, Response } from 'express';
import type { HydratedDocument } from 'mongoose';
import { profilePictureUrl, saveProfilePicture } from '@/API';
import { BLOG_IMAGE_SIGNATURES, CHARACTER_ERRORS, ERROR_MESSAGES, TEAM_ERRORS } from '@/constants';
import { Logger, nameFromEmail } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import {
  acceptInvite,
  cleanInvites,
  declineInvite,
  inviteMembers,
  inviteRefusal,
  inviteThrottle,
  joinTeam,
  openTeamInvite,
  pendingInvitesFor,
  resendInvite,
  resendThrottle,
  undeliverableInvite,
} from '@/services/teams/invites';
import {
  cleanTeamName,
  deleteTeam,
  invitedMemberOf,
  leaveTeam,
  removeMember,
  renameTeam,
  replaceTeamPicture,
  restoreTeam,
  sameTeamName,
  setMemberRole,
  teammateOf,
} from '@/services/teams/manage';
import { isAdminRole, liveTeam, memberOf, membershipOf, restorableTeamOf, teamView } from '@/services/teams/teams';
import type { AccountDocument, TeamDocument, TeamMemberDocument } from '@/types';

interface TeamCaller {
  session: HydratedDocument<AccountDocument>;
  team: TeamDocument;
  member: TeamMemberDocument;
}

type Need = 'member' | 'admin' | 'owner';

const NEED_ERRORS: Record<Exclude<Need, 'member'>, string> = {
  admin: TEAM_ERRORS.adminOnly,
  owner: TEAM_ERRORS.ownerOnly,
};

const allowed = (member: TeamMemberDocument, need: Need): boolean =>
  need === 'member' || (need === 'admin' ? isAdminRole(member.role) : member.role === TEAM_ROLE.owner);

const teamCallerOf = async (req: Request, res: Response, need: Need): Promise<TeamCaller | null> => {
  const session = await requireSession(req, res);
  if (!session) return null;
  const teamId = String(req.params.teamId ?? '');
  const [member, team] = await Promise.all([memberOf(teamId, session.googleSub), liveTeam(teamId)]);
  if (!member || !team) {
    res.status(HttpStatus.NotFound).json({ error: TEAM_ERRORS.notMember, code: API_ERROR_CODES.notTeamMember });
    return null;
  }
  if (need !== 'member' && !allowed(member, need)) {
    res.status(HttpStatus.Forbidden).json({ error: NEED_ERRORS[need] });
    return null;
  }
  return { session, team, member };
};

const inviterOf = ({ session }: TeamCaller) => ({
  email: session.email,
  name: session.displayName || nameFromEmail(session.email),
});

const sendTeam = async (res: Response, team: TeamDocument, member: TeamMemberDocument) => {
  const fresh = (await liveTeam(team.teamId)) ?? team;
  const mine: MyTeam = { team: await teamView(fresh, member) };
  return res.status(HttpStatus.Ok).json(mine);
};

const failed = (res: Response, what: string, error: unknown) => {
  Logger.error(`${what} failed:`, error);
  return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
};

export const getMyTeam = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const member = await membershipOf(session);
    const team = member ? await liveTeam(member.teamId) : null;
    const mine: MyTeam = { team: member && team ? await teamView(team, member) : null };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'loading the team', error);
  }
};

export const updateTeam = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    const cleaned = cleanTeamName(req.body?.name);
    if ('error' in cleaned) return res.status(HttpStatus.BadRequest).json({ error: cleaned.error });
    await renameTeam(caller.team.teamId, cleaned.name);
    return sendTeam(res, caller.team, caller.member);
  } catch (error) {
    return failed(res, 'renaming a team', error);
  }
};

const isPicture = (mimeType: string, data: unknown): data is Buffer =>
  Buffer.isBuffer(data) && PROFILE_PICTURE_TYPES.includes(mimeType) && Boolean(BLOG_IMAGE_SIGNATURES[mimeType]?.(data));

export const uploadTeamPicture = async (req: Request, res: Response) => {
  const mimeType = req.get('content-type')?.split(';')[0].trim() ?? '';
  const data: unknown = req.body;
  if (!isPicture(mimeType, data)) return res.status(HttpStatus.BadRequest).json({ error: CHARACTER_ERRORS.badPicture });
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    const name = await saveProfilePicture(mimeType, data);
    await replaceTeamPicture(caller.team.teamId, name);
    const uploaded: UploadedPicture = { picture: profilePictureUrl(name) };
    return res.status(HttpStatus.Ok).json(uploaded);
  } catch (error) {
    return failed(res, 'saving a team picture', error);
  }
};

export const removeTeamPicture = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    await replaceTeamPicture(caller.team.teamId, null);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    return failed(res, 'removing a team picture', error);
  }
};

export const inviteToTeam = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    const invites = cleanInvites(req.body?.invites);
    if (typeof invites === 'string') return res.status(HttpStatus.BadRequest).json({ error: invites });
    const unreachable = await undeliverableInvite(invites);
    if (unreachable) return res.status(HttpStatus.BadRequest).json({ error: unreachable });
    const throttled = await inviteThrottle(caller.team.teamId, invites.length);
    if (throttled) return res.status(HttpStatus.TooManyRequests).json({ error: throttled });
    const refusal = await inviteRefusal(caller.team.teamId, invites);
    if (refusal) return res.status(HttpStatus.Conflict).json({ error: refusal });
    await inviteMembers(caller.team, inviterOf(caller), invites);
    return sendTeam(res, caller.team, caller.member);
  } catch (error) {
    return failed(res, 'inviting to a team', error);
  }
};

export const resendTeamInvite = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    const invited = await invitedMemberOf(caller.team.teamId, req.body?.email);
    if (!invited) return res.status(HttpStatus.NotFound).json({ error: TEAM_ERRORS.memberNotFound });
    const throttled = resendThrottle(invited);
    if (throttled) return res.status(HttpStatus.TooManyRequests).json({ error: throttled });
    await resendInvite(caller.team, inviterOf(caller), invited);
    return sendTeam(res, caller.team, caller.member);
  } catch (error) {
    return failed(res, 'resending a team invite', error);
  }
};

export const changeMemberRole = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    const member = await teammateOf(caller.team.teamId, req.body?.email);
    if (!member) return res.status(HttpStatus.NotFound).json({ error: TEAM_ERRORS.memberNotFound });
    const refusal = await setMemberRole(member, req.body?.role);
    if (refusal) return res.status(HttpStatus.BadRequest).json({ error: refusal });
    return sendTeam(res, caller.team, caller.member);
  } catch (error) {
    return failed(res, 'changing a team role', error);
  }
};

export const removeTeamMember = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'admin');
    if (!caller) return undefined;
    const member = await teammateOf(caller.team.teamId, req.body?.email);
    if (!member) return res.status(HttpStatus.NotFound).json({ error: TEAM_ERRORS.memberNotFound });
    const refusal = await removeMember(member);
    if (refusal) return res.status(HttpStatus.BadRequest).json({ error: refusal });
    return sendTeam(res, caller.team, caller.member);
  } catch (error) {
    return failed(res, 'removing a team member', error);
  }
};

export const leaveMyTeam = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'member');
    if (!caller) return undefined;
    const refusal = await leaveTeam(caller.member);
    if (refusal) return res.status(HttpStatus.BadRequest).json({ error: refusal });
    const mine: MyTeam = { team: null };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'leaving a team', error);
  }
};

export const deleteMyTeam = async (req: Request, res: Response) => {
  try {
    const caller = await teamCallerOf(req, res, 'owner');
    if (!caller) return undefined;
    const { name } = (req.body ?? {}) as Partial<TeamDeleteInput>;
    if (!sameTeamName(caller.team, name)) {
      return res.status(HttpStatus.BadRequest).json({ error: TEAM_ERRORS.nameMismatch });
    }
    const refusal = await deleteTeam(caller.team);
    if (refusal) return res.status(HttpStatus.BadGateway).json({ error: refusal });
    const mine: MyTeam = { team: null };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'deleting a team', error);
  }
};

const tokenOf = (req: Request): string => {
  const { token } = (req.body ?? {}) as Partial<TeamJoinInput>;
  return typeof token === 'string' ? token.trim() : '';
};

export const openInvite = async (req: Request, res: Response) => {
  try {
    const opened = await openTeamInvite(tokenOf(req));
    if (!opened) return res.status(HttpStatus.NotFound).json({ error: TEAM_ERRORS.inviteInvalid });
    return res.status(HttpStatus.Ok).json(opened);
  } catch (error) {
    return failed(res, 'opening a team invite', error);
  }
};

export const joinInvitedTeam = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const joined = await joinTeam(tokenOf(req), session);
    if ('error' in joined) return res.status(HttpStatus.Conflict).json({ error: joined.error });
    const member = await memberOf(joined.team.teamId, session.googleSub);
    if (!member) return res.status(HttpStatus.Conflict).json({ error: TEAM_ERRORS.inviteInvalid });
    return sendTeam(res, joined.team, member);
  } catch (error) {
    return failed(res, 'joining a team', error);
  }
};

export const getMyTeamInvites = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const mine: MyTeamInvites = { invites: await pendingInvitesFor(session) };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'listing team invites', error);
  }
};

export const acceptTeamInvite = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const joined = await acceptInvite(String(req.params.teamId ?? ''), session);
    if ('error' in joined) return res.status(HttpStatus.Conflict).json({ error: joined.error });
    const member = await memberOf(joined.team.teamId, session.googleSub);
    if (!member) return res.status(HttpStatus.Conflict).json({ error: TEAM_ERRORS.inviteInvalid });
    return sendTeam(res, joined.team, member);
  } catch (error) {
    return failed(res, 'accepting a team invite', error);
  }
};

export const declineTeamInvite = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    await declineInvite(String(req.params.teamId ?? ''), session);
    const mine: MyTeamInvites = { invites: await pendingInvitesFor(session) };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'declining a team invite', error);
  }
};

export const getRestorableTeam = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const restorable = (await membershipOf(session)) ? null : await restorableTeamOf(session);
    const mine: MyRestorableTeam = {
      restorable: restorable
        ? { teamId: restorable.team.teamId, name: restorable.team.name, paidUntil: restorable.paidUntil.toISOString() }
        : null,
    };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'loading the team to restore', error);
  }
};

export const restoreMyTeam = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const restored = await restoreTeam(session);
    if ('error' in restored) return res.status(HttpStatus.Conflict).json({ error: restored.error });
    const member = await memberOf(restored.team.teamId, session.googleSub);
    const mine: MyTeam = { team: member ? await teamView(restored.team, member) : null };
    return res.status(HttpStatus.Ok).json(mine);
  } catch (error) {
    return failed(res, 'restoring a team', error);
  }
};
