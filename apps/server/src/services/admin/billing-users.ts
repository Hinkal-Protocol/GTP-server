import { PAYG_CANCELING, STRIPE_SUBSCRIPTION_STATUS } from '@/constants';
import type { AdminBillingUser, AdminUserQuery, AdminUserSort } from '@/types';
import { plansOf } from './billing-snapshot';

const sortValue = (user: AdminBillingUser, sort: AdminUserSort): number | string => {
  if (sort === 'email') return user.email;
  if (sort === 'usedPercent') return user.ledger.usedPercent;
  if (sort === 'usedUsd') return user.ledger.usedUsd;
  if (sort === 'createdAt' || sort === 'lastActiveAt') return user[sort] ?? '';
  return user[sort];
};

const compareBy =
  ({ sort, direction }: Pick<AdminUserQuery, 'sort' | 'direction'>) =>
  (a: AdminBillingUser, b: AdminBillingUser): number => {
    const left = sortValue(a, sort);
    const right = sortValue(b, sort);
    const order =
      typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
    return direction === 'asc' ? order : -order;
  };

const matchesSearch = (user: AdminBillingUser, search: string): boolean =>
  !search || [user.email, user.name, user.id].some((value) => value.toLowerCase().includes(search));

const matchesStatus = (user: AdminBillingUser, status: string | null): boolean => {
  if (!status) return true;
  if (status === PAYG_CANCELING) return user.canceling;
  return user.status === status && (status !== STRIPE_SUBSCRIPTION_STATUS.active || !user.canceling);
};

const matches = (user: AdminBillingUser, query: AdminUserQuery): boolean =>
  matchesSearch(user, query.search) &&
  (!query.plan || plansOf(user).includes(query.plan)) &&
  matchesStatus(user, query.status) &&
  (!query.limit || user.limit === query.limit) &&
  (query.overage === null || user.overageUsd > 0 === query.overage) &&
  (query.minUsedPercent === null || user.ledger.usedPercent >= query.minUsedPercent) &&
  (query.maxUsedPercent === null || user.ledger.usedPercent <= query.maxUsedPercent);

export const pageOfUsers = (users: AdminBillingUser[], query: AdminUserQuery) => {
  const found = users.filter((user) => matches(user, query)).sort(compareBy(query));
  const pageSize = query.pageSize ?? found.length;
  const start = (query.page - 1) * pageSize;
  return { users: query.pageSize ? found.slice(start, start + pageSize) : found, total: found.length, pageSize };
};
