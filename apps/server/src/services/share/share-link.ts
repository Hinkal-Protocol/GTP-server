import type { AnswerSharePost } from '@gtp/shared';
import { trusted } from 'mongoose';
import { deleteShareImage, saveShareImage, shareImageUrl } from '@/API';
import { SHARE_LINES_MAX_TRIES } from '@/constants';
import { answerResultUrl, shareUrl } from '@/functions/http';
import { firstNameFromNames, Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import type { QuestionRecord, RequestDocument } from '@/types';
import { findQuestion, findRequest, subjectNameOf } from '../requests/requests';
import { drawShareImage } from './share-image';
import { writeShareLines } from './share-lines';

type SharedRequest = Pick<RequestDocument, 'requestId' | 'subjectEmail' | 'subjectGoogleSub'>;

export const shareNameOf = async (request: SharedRequest): Promise<string | undefined> =>
  firstNameFromNames([await subjectNameOf(request)]);

const savedOwnLineOf = async (requestId: string, questionId: string): Promise<string | null> => {
  const saved = await findRequest(requestId);
  return (saved && findQuestion(saved, questionId))?.shareLines?.own ?? null;
};

const claimShareLinesTry = async (requestId: string, questionId: string): Promise<boolean> => {
  const { modifiedCount } = await RequestModel.updateOne(
    {
      requestId,
      questions: trusted({
        $elemMatch: { questionId, shareLines: null, shareLinesTries: { $not: { $gte: SHARE_LINES_MAX_TRIES } } },
      }),
    },
    { $inc: { 'questions.$.shareLinesTries': 1 } },
  );
  return modifiedCount > 0;
};

const savedLineOf = async (
  request: SharedRequest,
  question: QuestionRecord,
): Promise<{ line: string | null; written: boolean }> => {
  if (question.shareLines) return { line: question.shareLines.own, written: false };
  const { requestId } = request;
  const { questionId } = question;
  if (!(await claimShareLinesTry(requestId, questionId))) {
    return { line: await savedOwnLineOf(requestId, questionId), written: false };
  }
  const lines = await writeShareLines(question, await shareNameOf(request));
  if (!lines) return { line: null, written: false };
  const { modifiedCount } = await RequestModel.updateOne(
    { requestId, questions: trusted({ $elemMatch: { questionId, shareLines: null } }) },
    { $set: { 'questions.$.shareLines': lines } },
  );
  return { line: await savedOwnLineOf(requestId, questionId), written: modifiedCount > 0 };
};

const isSharedWith = async (requestId: string, questionId: string, image: string): Promise<boolean> =>
  Boolean(
    await RequestModel.exists({
      requestId,
      questions: trusted({ $elemMatch: { questionId, isPublic: true, shareImage: image } }),
    }),
  );

const redrawImage = async (requestId: string, question: QuestionRecord, image: string): Promise<string | null> => {
  await saveShareImage(await drawShareImage(question), image);
  if (await isSharedWith(requestId, question.questionId, image)) return image;
  await deleteShareImage(image);
  return null;
};

const saveImage = async (requestId: string, questionId: string, redraw: boolean): Promise<string | null> => {
  const saved = await findRequest(requestId);
  const question = saved && findQuestion(saved, questionId);
  if (!question) return null;
  if (question.shareImage) return redraw ? redrawImage(requestId, question, question.shareImage) : question.shareImage;
  const name = await saveShareImage(await drawShareImage(question));
  const { modifiedCount } = await RequestModel.updateOne(
    { requestId, questions: trusted({ $elemMatch: { questionId, isPublic: true, shareImage: null } }) },
    { $set: { 'questions.$.shareImage': name } },
  );
  if (modifiedCount) return name;
  await deleteShareImage(name);
  return null;
};

export const prepareShareImage = (requestId: string, questionId: string): Promise<string | null> =>
  saveImage(requestId, questionId, false).catch((error: unknown) => {
    Logger.error('saving the share image failed:', error);
    return null;
  });

export const shareLinkOf = ({ requestId }: Pick<RequestDocument, 'requestId'>, question: QuestionRecord): string =>
  question.shareCode ? shareUrl(question.shareCode) : answerResultUrl(requestId, question.questionId);

export const sharePostFor = async (request: SharedRequest, question: QuestionRecord): Promise<AnswerSharePost> => {
  const { line, written } = await savedLineOf(request, question);
  const image = await saveImage(request.requestId, question.questionId, written).catch((error: unknown) => {
    Logger.error('saving the share image failed:', error);
    return null;
  });
  return { line, image: image && shareImageUrl(image) };
};

export const isShared = (question: QuestionRecord): boolean => question.isPublic && Boolean(question.artifact);

export const findSharedAnswer = async (requestId: string, questionId: string) => {
  const request = await findRequest(requestId);
  const question = request && findQuestion(request, questionId);
  const artifact = question?.artifact;
  return request && question && artifact && isShared(question) ? { request, question, artifact } : null;
};
