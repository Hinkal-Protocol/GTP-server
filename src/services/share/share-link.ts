import type { AnswerShareLink } from '@gtp/shared';
import { trusted } from 'mongoose';
import { deleteShareImage, saveShareImage, shareImageUrl } from '@/API';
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

const savedLineOf = async (
  request: SharedRequest,
  question: QuestionRecord,
): Promise<{ line: string | null; written: boolean }> => {
  if (question.shareLines) return { line: question.shareLines.own, written: false };
  const lines = await writeShareLines(question, await shareNameOf(request));
  if (!lines) return { line: null, written: false };
  const { modifiedCount } = await RequestModel.updateOne(
    {
      requestId: request.requestId,
      questions: trusted({ $elemMatch: { questionId: question.questionId, shareLines: null } }),
    },
    { $set: { 'questions.$.shareLines': lines } },
  );
  const saved = await findRequest(request.requestId);
  return {
    line: (saved && findQuestion(saved, question.questionId))?.shareLines?.own ?? null,
    written: modifiedCount > 0,
  };
};

const saveImage = async (requestId: string, questionId: string, redraw: boolean): Promise<string | null> => {
  const saved = await findRequest(requestId);
  const question = saved && findQuestion(saved, questionId);
  if (!question) return null;
  if (question.shareImage && !redraw) return question.shareImage;
  const previous = question.shareImage ?? null;
  const name = await saveShareImage(await drawShareImage(question));
  const { modifiedCount } = await RequestModel.updateOne(
    { requestId, questions: trusted({ $elemMatch: { questionId, isPublic: true, shareImage: previous } }) },
    { $set: { 'questions.$.shareImage': name } },
  );
  const unused = modifiedCount ? previous : name;
  if (unused) await deleteShareImage(unused);
  return modifiedCount ? name : null;
};

export const shareLinkFor = async (request: SharedRequest, question: QuestionRecord): Promise<AnswerShareLink> => {
  const { line, written } = await savedLineOf(request, question);
  const image = await saveImage(request.requestId, question.questionId, written).catch((error: unknown) => {
    Logger.error('saving the share image failed:', error);
    return null;
  });
  const link = question.shareCode
    ? shareUrl(question.shareCode)
    : answerResultUrl(request.requestId, question.questionId);
  return { link, line, image: image && shareImageUrl(image) };
};

export const isShared = (question: QuestionRecord): boolean => question.isPublic && Boolean(question.artifact);

export const findSharedAnswer = async (requestId: string, questionId: string) => {
  const request = await findRequest(requestId);
  const question = request && findQuestion(request, questionId);
  const artifact = question?.artifact;
  return request && question && artifact && isShared(question) ? { request, question, artifact } : null;
};
