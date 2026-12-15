import { Router } from 'express';
import {
  acceptTeamInvite,
  changeMemberRole,
  declineTeamInvite,
  deleteMyTeam,
  getMyTeam,
  getMyTeamInvites,
  getRestorableTeam,
  inviteToTeam,
  joinInvitedTeam,
  leaveMyTeam,
  openInvite,
  removeTeamMember,
  removeTeamPicture,
  resendTeamInvite,
  restoreMyTeam,
  updateTeam,
  uploadTeamPicture,
} from '@/controllers/teams';
import { rejectUnlessSignedIn } from '@/middlewares/requireSession';

const router = Router();

router.get('/teams/mine', rejectUnlessSignedIn, getMyTeam);
router.get('/teams/restorable', rejectUnlessSignedIn, getRestorableTeam);
router.post('/teams/restore', rejectUnlessSignedIn, restoreMyTeam);
router.post('/teams/invites/open', openInvite);
router.post('/teams/join', rejectUnlessSignedIn, joinInvitedTeam);
router.get('/teams/invites/mine', rejectUnlessSignedIn, getMyTeamInvites);
router.post('/teams/:teamId/accept', rejectUnlessSignedIn, acceptTeamInvite);
router.post('/teams/:teamId/decline', rejectUnlessSignedIn, declineTeamInvite);
router.patch('/teams/:teamId', rejectUnlessSignedIn, updateTeam);
router.put('/teams/:teamId/picture', rejectUnlessSignedIn, uploadTeamPicture);
router.delete('/teams/:teamId/picture', rejectUnlessSignedIn, removeTeamPicture);
router.post('/teams/:teamId/invites', rejectUnlessSignedIn, inviteToTeam);
router.post('/teams/:teamId/invites/resend', rejectUnlessSignedIn, resendTeamInvite);
router.patch('/teams/:teamId/members/role', rejectUnlessSignedIn, changeMemberRole);
router.post('/teams/:teamId/members/remove', rejectUnlessSignedIn, removeTeamMember);
router.post('/teams/:teamId/leave', rejectUnlessSignedIn, leaveMyTeam);
router.post('/teams/:teamId/delete', rejectUnlessSignedIn, deleteMyTeam);

export default router;
