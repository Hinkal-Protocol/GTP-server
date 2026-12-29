import { Request, Response } from 'express';
import {
  ENTERPRISE_TEXT_MAX,
  ENTERPRISE_TIMELINES,
  ENTERPRISE_USE_CASE_MAX,
  ENTERPRISE_VOLUMES,
  enterpriseProblems,
  type EnterpriseRequestBody,
  type EnterpriseTimeline,
  type EnterpriseVolume,
  HttpStatus,
} from '@gtp/shared';
import { ENTERPRISE_ERRORS, ERROR_MESSAGES } from '@/constants';
import { Logger } from '@/functions/utils';
import { sendEnterpriseRequest } from '@/services/enterprise/enterprise';

const VOLUMES: readonly unknown[] = ENTERPRISE_VOLUMES.map(({ value }) => value);
const TIMELINES: readonly unknown[] = ENTERPRISE_TIMELINES.map(({ value }) => value);

const trimmed = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export const requestApiAccess = async (req: Request, res: Response) => {
  const { name, email, company, website, useCase, volume, timeline } = (req.body ?? {}) as Record<string, unknown>;
  const request: EnterpriseRequestBody = {
    name: trimmed(name, ENTERPRISE_TEXT_MAX),
    email: trimmed(email, ENTERPRISE_TEXT_MAX),
    company: trimmed(company, ENTERPRISE_TEXT_MAX),
    website: trimmed(website, ENTERPRISE_TEXT_MAX),
    useCase: trimmed(useCase, ENTERPRISE_USE_CASE_MAX),
    volume: VOLUMES.includes(volume) ? (volume as EnterpriseVolume) : null,
    timeline: TIMELINES.includes(timeline) ? (timeline as EnterpriseTimeline) : null,
  };
  if (enterpriseProblems(request).length)
    return res.status(HttpStatus.BadRequest).json({ error: ENTERPRISE_ERRORS.invalid });

  try {
    await sendEnterpriseRequest(request);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('sending an API access request failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
