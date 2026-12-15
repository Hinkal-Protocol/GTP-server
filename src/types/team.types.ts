import type { InvitableTeamRole } from '@gtp/shared';

export interface Inviter {
  email: string;
  name: string;
}

export interface CleanInvite {
  email: string;
  role: InvitableTeamRole;
}
