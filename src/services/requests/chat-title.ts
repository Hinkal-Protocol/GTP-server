import { RequestModel } from '@/models';
import type { AccountDocument, RequestDocument } from '@/types';
import { askerScope, chatFilter, inboxFilter } from './requests';

export const renameChatForAsker = async (found: RequestDocument, title: string | null): Promise<void> => {
  await RequestModel.updateMany(
    { ...chatFilter(found, found.subjectEmail), askerHiddenAt: null },
    { $set: { askerTitle: title } },
  );
};

export const renameChatForSubject = async (
  session: Pick<AccountDocument, 'email' | 'googleSub'>,
  found: RequestDocument,
  title: string | null,
): Promise<void> => {
  await RequestModel.updateMany({ ...askerScope(found), ...inboxFilter(session) }, { $set: { subjectTitle: title } });
};
