import { Request, Response } from 'express';
import { HttpStatus } from '@gtp/shared';
import {
  ADMIN_BILLING_ERRORS,
  ADMIN_LIMIT_STATE,
  ADMIN_PLANS,
  ADMIN_SORT_DIRECTIONS,
  ADMIN_USER_SORTS,
  ADMIN_USERS_PAGE_MAX,
  ADMIN_USERS_PAGE_SIZE,
  ERROR_MESSAGES,
} from '@/constants';
import { Logger } from '@/functions/utils';
import { userDetailOf } from '@/services/admin/billing-detail';
import { loadSnapshot, overviewOf, usersOf } from '@/services/admin/billing-snapshot';
import { pageOfUsers } from '@/services/admin/billing-users';
import type { AdminRange, AdminUserPage, AdminUserQuery } from '@/types';

const LIMIT_STATES: readonly string[] = Object.values(ADMIN_LIMIT_STATE);

const dateOf = (value: unknown): Date | null | undefined => {
  if (value === undefined || value === '') return null;
  const date = typeof value === 'string' ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
};

const rangeOf = (req: Request): AdminRange | null => {
  const from = dateOf(req.query.from);
  const to = dateOf(req.query.to);
  if (from === undefined || to === undefined || (from && to && from > to)) return null;
  return { from, to };
};

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | null | undefined => {
  const text = textOf(value);
  if (!text) return null;
  return allowed.includes(text as T) ? (text as T) : undefined;
};

const numberOf = (value: unknown): number | null | undefined => {
  const text = textOf(value);
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
};

const pageSizeOf = (value: unknown): number | null | undefined => {
  if (textOf(value) === 'all') return null;
  const size = numberOf(value) ?? ADMIN_USERS_PAGE_SIZE;
  return Number.isInteger(size) && size > 0 && size <= ADMIN_USERS_PAGE_MAX ? size : undefined;
};

const overageOf = (value: unknown): boolean | null | undefined => {
  const text = textOf(value);
  if (!text) return null;
  if (text === 'yes') return true;
  return text === 'no' ? false : undefined;
};

const queryOf = (req: Request): AdminUserQuery | null => {
  const { query } = req;
  const plan = oneOf(query.plan, ADMIN_PLANS);
  const limit = oneOf(query.limit, LIMIT_STATES) as AdminUserQuery['limit'] | undefined;
  const sort = oneOf(query.sort, ADMIN_USER_SORTS);
  const direction = oneOf(query.direction, ADMIN_SORT_DIRECTIONS);
  const overage = overageOf(query.overage);
  const minUsedPercent = numberOf(query.minUsedPercent);
  const maxUsedPercent = numberOf(query.maxUsedPercent);
  const page = numberOf(query.page) ?? 1;
  const pageSize = pageSizeOf(query.pageSize);
  const parsed = [plan, limit, sort, direction, overage, minUsedPercent, maxUsedPercent, pageSize];
  if (parsed.includes(undefined) || !Number.isInteger(page) || page < 1) return null;
  return {
    search: textOf(query.search).toLowerCase(),
    plan: plan ?? null,
    status: textOf(query.status) || null,
    limit: limit ?? null,
    overage: overage ?? null,
    minUsedPercent: minUsedPercent ?? null,
    maxUsedPercent: maxUsedPercent ?? null,
    sort: sort ?? 'createdAt',
    direction: direction ?? 'desc',
    page,
    pageSize: pageSize ?? null,
  };
};

export const getAdminBillingOverview = async (req: Request, res: Response) => {
  const range = rangeOf(req);
  if (!range) return res.status(HttpStatus.BadRequest).json({ error: ADMIN_BILLING_ERRORS.badRange });
  try {
    return res.status(HttpStatus.Ok).json(overviewOf(await loadSnapshot(range)));
  } catch (error) {
    Logger.error('Loading the admin billing overview failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listAdminBillingUsers = async (req: Request, res: Response) => {
  const range = rangeOf(req);
  if (!range) return res.status(HttpStatus.BadRequest).json({ error: ADMIN_BILLING_ERRORS.badRange });
  const query = queryOf(req);
  if (!query) return res.status(HttpStatus.BadRequest).json({ error: ADMIN_BILLING_ERRORS.badQuery });
  try {
    const snapshot = await loadSnapshot(range);
    const { users, total, pageSize } = pageOfUsers(usersOf(snapshot), query);
    const page: AdminUserPage = {
      users,
      total,
      page: query.page,
      pageSize,
      billingAvailable: Boolean(snapshot.revenue),
    };
    return res.status(HttpStatus.Ok).json(page);
  } catch (error) {
    Logger.error('Listing admin billing users failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getAdminBillingUser = async (req: Request, res: Response) => {
  const range = rangeOf(req);
  if (!range) return res.status(HttpStatus.BadRequest).json({ error: ADMIN_BILLING_ERRORS.badRange });
  try {
    const detail = await userDetailOf(String(req.params.id), range);
    if (!detail) return res.status(HttpStatus.NotFound).json({ error: ADMIN_BILLING_ERRORS.userNotFound });
    return res.status(HttpStatus.Ok).json(detail);
  } catch (error) {
    Logger.error('Loading an admin billing user failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
