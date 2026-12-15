import { CHECK_STAGE, CHECK_STATE, QUESTION_DECISION, type QuestionDecision, REQUEST_STATUS } from '@gtp/shared';
import { trusted } from 'mongoose';
import { ASKER_OUTCOME, CHECK_STALE_MS } from '@/constants';
import { DraftModel, RequestModel } from '@/models';
import type { AccountDocument, RequestDocument } from '@/types';
import { touched } from './activity';
import { checkStatusOf } from './check-state';
import { hasOpenQuestions } from './invite';
import { sendAskerEmail } from './notifications';
import { askerScope, chatFilter, inboxFilter } from './requests';

export const idleUnanswered = (questionId: string) => ({
  questionId,
  decision: { $in: [QUESTION_DECISION.pending, QUESTION_DECISION.accepted] },
  artifact: null,
  $or: [
    { 'check.state': { $ne: CHECK_STATE.running } },
    { 'check.stage': CHECK_STAGE.proving },
    { 'check.aliveAt': { $not: { $gte: new Date(Date.now() - CHECK_STALE_MS) } } },
  ],
});

const closeOpen = async (row: RequestDocument, decision: QuestionDecision): Promise<RequestDocument | null> => {
  let latest: RequestDocument | null = null;
  for (const question of row.questions) {
    const updated = await RequestModel.findOneAndUpdate(
      {
        requestId: row.requestId,
        status: trusted({ $ne: REQUEST_STATUS.completed }),
        questions: trusted({ $elemMatch: idleUnanswered(question.questionId) }),
      },
      {
        $set: {
          'questions.$.decision': decision,
          ...(decision === QUESTION_DECISION.cancelled && { cancelledAt: new Date() }),
          ...touched(),
        },
      },
      { new: true },
    );
    if (updated) latest = updated;
  }
  if (latest && !hasOpenQuestions(latest)) {
    await RequestModel.updateOne({ requestId: latest.requestId }, { $set: { status: REQUEST_STATUS.completed } });
    latest.status = REQUEST_STATUS.completed;
  }
  return latest;
};

// A running check can't be stopped, so its answer would still land after the delete. Proving still can be.
const checking = (rows: RequestDocument[]): boolean =>
  rows.some((row) =>
    row.questions.some((question) => {
      const status = checkStatusOf(question);
      return status?.state === CHECK_STATE.running && status.stage !== CHECK_STAGE.proving;
    }),
  );

export const hideChatForAsker = async (found: RequestDocument, owner: string): Promise<boolean> => {
  const rows = await RequestModel.find({
    ...chatFilter(found, found.subjectEmail),
    askerHiddenAt: null,
  });
  if (checking(rows)) return false;
  for (const row of rows) await closeOpen(row, QUESTION_DECISION.cancelled);
  await RequestModel.updateMany(
    { requestId: trusted({ $in: rows.map((row) => row.requestId) }) },
    { $set: { askerHiddenAt: new Date(), answerUnseen: false } },
  );
  await DraftModel.deleteMany(
    found.teamId
      ? { teamId: found.teamId, subjectEmail: found.subjectEmail }
      : { owner, teamId: null, subjectEmail: found.subjectEmail },
  );
  return true;
};

export const hideTeamChats = async (teamId: string): Promise<void> => {
  const rows = await RequestModel.find({ teamId, askerHiddenAt: null });
  for (const row of rows) await closeOpen(row, QUESTION_DECISION.cancelled);
  await RequestModel.updateMany(
    { teamId, askerHiddenAt: null },
    { $set: { askerHiddenAt: new Date(), answerUnseen: false } },
  );
};

const receivedFrom = (session: Pick<AccountDocument, 'email' | 'googleSub'>, from: Record<string, unknown>) =>
  RequestModel.find({ ...from, ...inboxFilter(session) });

const declineAll = async (rows: RequestDocument[]): Promise<void> => {
  for (const row of rows) {
    const declined = await closeOpen(row, QUESTION_DECISION.declined);
    if (declined) {
      await RequestModel.updateOne(
        { requestId: declined.requestId },
        { $set: { answerUnseen: true, answerSeenBy: [], decidedAt: new Date() } },
      );
      const standing = declined.questions.filter((question) => question.decision !== QUESTION_DECISION.cancelled);
      if (!declined.askerHiddenAt && standing.every((question) => question.decision === QUESTION_DECISION.declined)) {
        await sendAskerEmail(declined, ASKER_OUTCOME.declined);
      }
    }
  }
};

export const declineOpenFrom = async (
  session: Pick<AccountDocument, 'email' | 'googleSub'>,
  requesterEmail: string,
): Promise<void> => declineAll(await receivedFrom(session, { requesterEmail }));

export const hideChatForSubject = async (
  session: Pick<AccountDocument, 'email' | 'googleSub'>,
  found: RequestDocument,
): Promise<boolean> => {
  const rows = await receivedFrom(session, askerScope(found));
  if (checking(rows)) return false;
  await declineAll(rows);
  await RequestModel.updateMany(
    { requestId: trusted({ $in: rows.map((row) => row.requestId) }) },
    {
      $set: {
        'questions.$[].isPublic': false,
        'questions.$[].shares': [],
        subjectHiddenAt: new Date(),
        questionUnseen: false,
      },
    },
  );
  return true;
};
