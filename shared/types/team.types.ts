import type { TEAM_MEMBER_STATUS, TEAM_ROLE } from '../constants/team.constants';

export type TeamRole = (typeof TEAM_ROLE)[keyof typeof TEAM_ROLE];

export type TeamMemberStatus = (typeof TEAM_MEMBER_STATUS)[keyof typeof TEAM_MEMBER_STATUS];

export type InvitableTeamRole = Exclude<TeamRole, 'owner'>;

export interface TeamMember {
  email: string;
  name: string;
  role: TeamRole;
  status: TeamMemberStatus;
  you: boolean;
}

export interface Team {
  teamId: string;
  name: string;
  picture: string | null;
  role: TeamRole;
  members: TeamMember[];
  active: boolean;
  ownerName: string;
}

export interface MyTeam {
  team: Team | null;
}

export interface RestorableTeam {
  teamId: string;
  name: string;
  paidUntil: string;
}

export interface MyRestorableTeam {
  restorable: RestorableTeam | null;
}

export interface PendingTeamInvite {
  teamId: string;
  teamName: string;
  teamPicture: string | null;
  invitedBy: string | null;
}

export interface MyTeamInvites {
  invites: PendingTeamInvite[];
}

export interface TeamInviteInput {
  email: string;
  role: InvitableTeamRole;
}

export interface TeamInvitesInput {
  invites: TeamInviteInput[];
}

export interface TeamDeleteInput {
  name: string;
}

export interface TeamJoinInput {
  token: string;
}

export interface TeamInviteOpened {
  teamName: string;
  email: string;
}
