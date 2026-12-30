import { PAY_AS_YOU_GO, PLAN_PRICE_USD } from '@gtp/shared';
import { trusted } from 'mongoose';
import type Stripe from 'stripe';
import {
  ADMIN_ACTIVE_WINDOW_MS,
  ADMIN_DEPLOYMENTS,
  ADMIN_FREE_PLAN,
  ADMIN_INVOICES_MAX,
  ADMIN_LATE_PAYMENT_MS,
  ADMIN_LIMIT_STATE,
  ADMIN_NEAR_LIMIT_PERCENT,
  ADMIN_PLANS,
  ADMIN_SNAPSHOT_CACHE_MS,
  ADMIN_WATCH_MAX,
  CENTS_PER_USD,
  OVERDUE_SUBSCRIPTION_STATUSES,
  OWN_DEPLOYMENT_MATCH,
  PAYG_CANCELING,
  PAYG_MARKUP,
  STRIPE_LIST_MAX,
  STRIPE_SUBSCRIPTION_STATUS,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { AccountModel, GeminiUsageModel, RequestModel, TeamMemberModel, TeamModel, UsageBalanceModel } from '@/models';
import { isPaygInvoice } from '@/services/billing/invoices';
import { isPaidPlan } from '@/services/billing/prices';
import { stripe } from '@/services/billing/stripe';
import { activeMember } from '@/services/teams/teams';
import { newBalance, withDefaults } from '@/services/usage/balances';
import { COST_USD, costFields } from '@/services/usage/gemini-costs';
import {
  canStartCheck,
  checkRoomUsedPercent,
  isIpPayer,
  planUsable,
  teamPayer,
  usageLedgerOf,
} from '@/services/usage/spend';
import type {
  AdminBillingOverview,
  AdminBillingUser,
  AdminLimitState,
  AdminPlan,
  AdminRange,
  AdminRevenue,
  AdminTeamLink,
  StoredUsageBalance,
  UsageBalanceDocument,
  UsageLedger,
} from '@/types';

interface PaidInvoices {
  invoices: Stripe.Invoice[];
  truncated: boolean;
}

interface AccountRow {
  googleSub: string;
  email: string;
  displayName?: string;
  createdAt?: Date;
  accessGrantedAt?: Date | null;
}

interface TeamRow {
  teamId: string;
  ownerEmail: string;
}

interface MemberRow {
  teamId: string;
  email: string;
  role: string;
}

interface CostRow {
  _id: string;
  usd: number;
}

interface LastUsageRow {
  _id: string;
  last: Date;
}

interface AskedRow extends LastUsageRow {
  count: number;
}

interface SnapshotRows {
  accounts: AccountRow[];
  balances: UsageBalanceDocument[];
  members: MemberRow[];
  teams: TeamRow[];
  costs: CostRow[];
  lastUsage: LastUsageRow[];
  asked: AskedRow[];
  paid: PaidInvoices | null;
}

interface Snapshot {
  now: Date;
  range: AdminRange;
  accounts: AccountRow[];
  balances: Map<string, UsageBalanceDocument>;
  members: Map<string, MemberRow>;
  teams: Map<string, TeamRow>;
  costs: Map<string, number>;
  lastUsage: Map<string, Date>;
  asked: Map<string, { count: number; last: Date }>;
  paid: Map<string, number>;
  revenue: AdminRevenue | null;
}

const EMPTY_LEDGER: UsageLedger = { allocatedUsd: 0, usedUsd: 0, remainingUsd: 0, usedPercent: 0 };

const MEMBER_FIELDS = { _id: 0, teamId: 1, email: 1, role: 1 };
const TEAM_FIELDS = { _id: 0, teamId: 1, ownerEmail: 1 };

const snapshotCache = new Map<string, { at: number; value: Promise<Snapshot> }>();

const centsToUsd = (cents: number): number => cents / CENTS_PER_USD;

const sumOf = (values: number[]): number => values.reduce((total, value) => total + value, 0);

const isoOf = (date: Date | null | undefined): string | null => date?.toISOString() ?? null;

const createdMatch = (range: AdminRange) =>
  range.from || range.to
    ? {
        createdAt: {
          ...(range.from && { $gte: range.from }),
          ...(range.to && { $lte: range.to }),
        },
      }
    : {};

export const usageMatch = (range: AdminRange, payers?: string[]) => ({
  ...OWN_DEPLOYMENT_MATCH,
  ...(payers && { byHash: { $in: payers.map(lookupHash) } }),
  ...createdMatch(range),
});

const secondsOf = (date: Date): number => Math.floor(date.getTime() / 1000);

const createdAround = ({ from, to }: AdminRange): Stripe.RangeQueryParam => ({
  ...(from && { gte: secondsOf(from) - ADMIN_LATE_PAYMENT_MS / 1000 }),
  ...(to && { lte: secondsOf(to) }),
});

const paidWithin =
  ({ from, to }: AdminRange) =>
  ({ created, status_transitions: { paid_at: paidAt } }: Stripe.Invoice): boolean => {
    const at = paidAt ?? created;
    return (!from || at >= secondsOf(from)) && (!to || at <= secondsOf(to));
  };

const loadPaidInvoices = async (range: AdminRange, customer?: string): Promise<PaidInvoices | null> => {
  try {
    const invoices = await stripe.invoices
      .list({
        status: 'paid',
        limit: STRIPE_LIST_MAX,
        ...(customer && { customer }),
        ...((range.from || range.to) && { created: createdAround(range) }),
      })
      .autoPagingToArray({ limit: ADMIN_INVOICES_MAX });
    return { invoices: invoices.filter(paidWithin(range)), truncated: invoices.length >= ADMIN_INVOICES_MAX };
  } catch (error) {
    Logger.error('Listing Stripe invoices for the admin billing page failed:', error);
    return null;
  }
};

const paidInvoicesOf = async (range: AdminRange, customers: string[]): Promise<PaidInvoices | null> => {
  const lists = await Promise.all(customers.map((customer) => loadPaidInvoices(range, customer)));
  const loaded = lists.filter((list) => list !== null);
  if (loaded.length < lists.length) return null;
  return { invoices: loaded.flatMap(({ invoices }) => invoices), truncated: loaded.some(({ truncated }) => truncated) };
};

const balancesOf = async (payers?: string[]): Promise<UsageBalanceDocument[]> => {
  const filter = payers ? { payerHash: trusted({ $in: payers.map(lookupHash) }) } : { expiresAt: null };
  const balances = await UsageBalanceModel.find(filter).lean<StoredUsageBalance[]>();
  // An anonymous balance has no expiresAt until its first spend, and the encrypted payer can't be matched in the query
  return balances.map(withDefaults).filter(({ payer }) => !isIpPayer(payer));
};

const costsByPayer = (range: AdminRange, payers?: string[]) =>
  GeminiUsageModel.aggregate<CostRow>([
    { $match: usageMatch(range, payers) },
    { $group: { _id: '$byHash', ...costFields() } },
    { $project: { usd: COST_USD } },
  ]).allowDiskUse(true);

const lastUsageByPayer = (payers?: string[]) =>
  GeminiUsageModel.aggregate<LastUsageRow>([
    { $match: { ...OWN_DEPLOYMENT_MATCH, ...(payers && { byHash: { $in: payers.map(lookupHash) } }) } },
    { $sort: { byHash: 1, createdAt: -1 } },
    { $group: { _id: '$byHash', last: { $first: '$createdAt' } } },
  ]).allowDiskUse(true);

const inRangeCondition = (range: AdminRange) => ({
  $and: [
    ...(range.from ? [{ $gte: ['$createdAt', range.from] }] : []),
    ...(range.to ? [{ $lte: ['$createdAt', range.to] }] : []),
  ],
});

const askedByEmail = (range: AdminRange, email?: string) =>
  RequestModel.aggregate<AskedRow>([
    { $match: { ...OWN_DEPLOYMENT_MATCH, ...(email && { requesterEmailHash: lookupHash(email) }) } },
    {
      $group: {
        _id: '$requesterEmailHash',
        last: { $max: '$createdAt' },
        count: { $sum: { $cond: [inRangeCondition(range), 1, 0] } },
      },
    },
  ]).allowDiskUse(true);

const payerOfInvoice = (invoice: Stripe.Invoice, byCustomer: Map<string, string>): string | null => {
  const payer = invoice.parent?.subscription_details?.metadata?.payer;
  if (payer) return payer;
  const customer = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
  return (customer && byCustomer.get(customer)) ?? null;
};

const revenueOf = (paid: PaidInvoices): AdminRevenue => {
  const payg = paid.invoices.filter(isPaygInvoice);
  const sum = (invoices: Stripe.Invoice[]) =>
    invoices.reduce((total, invoice) => total + centsToUsd(invoice.amount_paid), 0);
  const totalUsd = sum(paid.invoices);
  const paygUsd = sum(payg);
  return {
    totalUsd,
    paygUsd,
    planUsd: totalUsd - paygUsd,
    invoices: paid.invoices.filter((invoice) => invoice.amount_paid > 0).length,
    truncated: paid.truncated,
  };
};

const payersByCustomer = (balances: UsageBalanceDocument[]): Map<string, string> =>
  new Map(balances.flatMap((balance) => (balance.stripeCustomerId ? [[balance.stripeCustomerId, balance.payer]] : [])));

const fromKnownPayers = (paid: PaidInvoices, balances: UsageBalanceDocument[]): PaidInvoices => {
  const known = new Set(balances.map(({ payer }) => payer));
  const byCustomer = payersByCustomer(balances);
  return { ...paid, invoices: paid.invoices.filter((invoice) => known.has(payerOfInvoice(invoice, byCustomer) ?? '')) };
};

const paidByPayer = (paid: PaidInvoices | null, balances: UsageBalanceDocument[]): Map<string, number> => {
  const byCustomer = payersByCustomer(balances);
  const totals = new Map<string, number>();
  for (const invoice of paid?.invoices ?? []) {
    const payer = payerOfInvoice(invoice, byCustomer);
    if (payer) totals.set(payer, (totals.get(payer) ?? 0) + centsToUsd(invoice.amount_paid));
  }
  return totals;
};

const snapshotFrom = (range: AdminRange, rows: SnapshotRows): Snapshot => {
  const stored = new Set(rows.balances.map(({ payer }) => payer));
  const unused = rows.accounts.map(({ email }) => email.toLowerCase()).filter((email) => !stored.has(email));
  const balances = new Map([...rows.balances, ...unused.map(newBalance)].map((balance) => [balance.payer, balance]));
  const teams = rows.teams.filter((team) => balances.has(teamPayer(team.teamId)));
  return {
    now: new Date(),
    range,
    accounts: rows.accounts,
    balances,
    members: new Map(rows.members.map((member) => [member.email, member])),
    teams: new Map(teams.map((team) => [team.teamId, team])),
    costs: new Map(rows.costs.map(({ _id, usd }) => [_id, usd])),
    lastUsage: new Map(rows.lastUsage.map(({ _id, last }) => [_id, last])),
    asked: new Map(rows.asked.map(({ _id, count, last }) => [_id, { count, last }])),
    paid: paidByPayer(rows.paid, rows.balances),
    revenue: rows.paid && revenueOf(fromKnownPayers(rows.paid, rows.balances)),
  };
};

const loadEveryone = async (range: AdminRange): Promise<Snapshot> => {
  const [accounts, balances, members, teams, costs, lastUsage, asked, paid] = await Promise.all([
    AccountModel.find(
      { deployments: trusted({ $in: ADMIN_DEPLOYMENTS }) },
      { _id: 0, googleSub: 1, email: 1, displayName: 1, createdAt: 1, accessGrantedAt: 1 },
    ).lean<AccountRow[]>(),
    balancesOf(),
    TeamMemberModel.find(activeMember, MEMBER_FIELDS).lean<MemberRow[]>(),
    TeamModel.find({ deletedAt: null }, TEAM_FIELDS).lean<TeamRow[]>(),
    costsByPayer(range),
    lastUsageByPayer(),
    askedByEmail(range),
    loadPaidInvoices(range),
  ]);
  return snapshotFrom(range, { accounts, balances, members, teams, costs, lastUsage, asked, paid });
};

const dropStaleSnapshots = (now: number): void =>
  snapshotCache.forEach(({ at }, key) => {
    if (now - at >= ADMIN_SNAPSHOT_CACHE_MS) snapshotCache.delete(key);
  });

export const loadSnapshot = (range: AdminRange): Promise<Snapshot> => {
  const now = Date.now();
  dropStaleSnapshots(now);
  const key = `${isoOf(range.from)}|${isoOf(range.to)}`;
  const cached = snapshotCache.get(key);
  if (cached) return cached.value;
  const value = loadEveryone(range).catch((error: unknown) => {
    snapshotCache.delete(key);
    throw error;
  });
  snapshotCache.set(key, { at: now, value });
  return value;
};

export const loadUserSnapshot = async (account: AccountRow, range: AdminRange): Promise<Snapshot> => {
  const email = account.email.toLowerCase();
  const members = await TeamMemberModel.find({ emailHash: lookupHash(email), ...activeMember }, MEMBER_FIELDS).lean<
    MemberRow[]
  >();
  const teamIds = members.map(({ teamId }) => teamId);
  const payers = [email, ...teamIds.map(teamPayer)];
  const [balances, teams, costs, lastUsage, asked] = await Promise.all([
    balancesOf(payers),
    TeamModel.find({ teamId: trusted({ $in: teamIds }), deletedAt: null }, TEAM_FIELDS).lean<TeamRow[]>(),
    costsByPayer(range, payers),
    lastUsageByPayer(payers),
    askedByEmail(range, email),
  ]);
  const customers = balances.flatMap(({ stripeCustomerId }) => stripeCustomerId ?? []);
  const paid = await paidInvoicesOf(range, customers);
  return snapshotFrom(range, { accounts: [account], balances, members, teams, costs, lastUsage, asked, paid });
};

export const ownPayersOf = ({ members, teams }: Snapshot, email: string): string[] => {
  const team = teams.get(members.get(email)?.teamId ?? '');
  return team?.ownerEmail === email ? [email, teamPayer(team.teamId)] : [email];
};

const teamBalanceOf = (snapshot: Snapshot, member: MemberRow | undefined): UsageBalanceDocument | undefined =>
  member && snapshot.teams.has(member.teamId) ? snapshot.balances.get(teamPayer(member.teamId)) : undefined;

const paygSpentUsd = (balance: UsageBalanceDocument | undefined): number =>
  balance?.paygSubscriptionId ? balance.paygUsedUsd : 0;

const isPaidPlanFor = (balance: UsageBalanceDocument): boolean =>
  Boolean(balance.subscriptionId) && isPaidPlan(balance.plan);

const isOverdue = (status: string | null): boolean => OVERDUE_SUBSCRIPTION_STATUSES.includes(status);

const isPaymentOverdue = (balance: UsageBalanceDocument): boolean =>
  (isPaidPlanFor(balance) && isOverdue(balance.status)) ||
  (Boolean(balance.paygSubscriptionId) && isOverdue(balance.paygStatus));

const chargedBalancesOf = (snapshot: Snapshot, email: string): UsageBalanceDocument[] => {
  const personal = snapshot.balances.get(email);
  const team = teamBalanceOf(snapshot, snapshot.members.get(email));
  const paid = [personal, team].filter((balance) => balance !== undefined).filter(isPaidPlanFor);
  if (!paid.length) return personal ? [personal] : [];
  const payers = ownPayersOf(snapshot, email);
  return paid.filter(({ payer }, index) => index === 0 || payers.includes(payer));
};

const ledgerSumOf = (balances: UsageBalanceDocument[], now: Date): UsageLedger => {
  const ledgers = balances.map((balance) => usageLedgerOf(balance, now));
  const allocatedUsd = sumOf(ledgers.map((ledger) => ledger.allocatedUsd));
  const usedUsd = sumOf(ledgers.map((ledger) => ledger.usedUsd));
  return {
    allocatedUsd,
    usedUsd,
    remainingUsd: sumOf(ledgers.map((ledger) => ledger.remainingUsd)),
    usedPercent: allocatedUsd > 0 ? (usedUsd / allocatedUsd) * 100 : 0,
  };
};

const planOf = (balance: UsageBalanceDocument | undefined, team: UsageBalanceDocument | undefined) => {
  if (balance?.subscriptionId && isPaidPlan(balance.plan)) return balance.plan;
  if (team?.subscriptionId && isPaidPlan(team.plan)) return 'team';
  if (balance?.paygSubscriptionId) return PAY_AS_YOU_GO;
  return ADMIN_FREE_PLAN;
};

const limitOf = (balance: UsageBalanceDocument, now: Date): AdminLimitState => {
  if (!canStartCheck(balance, now)) return ADMIN_LIMIT_STATE.over;
  return checkRoomUsedPercent(balance, now) >= ADMIN_NEAR_LIMIT_PERCENT ? ADMIN_LIMIT_STATE.near : ADMIN_LIMIT_STATE.ok;
};

const worstLimitOf = (balances: UsageBalanceDocument[], now: Date): AdminLimitState => {
  const limits = balances.map((balance) => limitOf(balance, now));
  if (limits.includes(ADMIN_LIMIT_STATE.over)) return ADMIN_LIMIT_STATE.over;
  return limits.includes(ADMIN_LIMIT_STATE.near) ? ADMIN_LIMIT_STATE.near : ADMIN_LIMIT_STATE.ok;
};

const latestOf = (dates: (Date | undefined)[]): Date | null =>
  dates.reduce<Date | null>((latest, date) => (date && (!latest || date > latest) ? date : latest), null);

const teamLinkOf = (
  snapshot: Snapshot,
  member: MemberRow | undefined,
  balance: UsageBalanceDocument | undefined,
): AdminTeamLink | null => {
  const team = member && snapshot.teams.get(member.teamId);
  if (!member || !team) return null;
  return {
    teamId: team.teamId,
    ownerEmail: team.ownerEmail,
    role: member.role,
    plan: balance?.plan ?? null,
    status: balance?.status ?? null,
  };
};

export const userOf = (snapshot: Snapshot, account: AccountRow): AdminBillingUser => {
  const { now } = snapshot;
  const email = account.email.toLowerCase();
  const personal = snapshot.balances.get(email);
  const member = snapshot.members.get(email);
  const team = teamBalanceOf(snapshot, member);
  const plan = planOf(personal, team);
  const balances = chargedBalancesOf(snapshot, email);
  const [charged] = balances;
  const payers = ownPayersOf(snapshot, email);
  const teamShared = charged !== undefined && !payers.includes(charged.payer);
  const ledger = ledgerSumOf(balances, now);
  const ownBalances = payers.flatMap((payer) => snapshot.balances.get(payer) ?? []);
  const paygs = ownBalances.filter(({ paygSubscriptionId }) => paygSubscriptionId);
  const paygUsedUsd = sumOf(ownBalances.map(paygSpentUsd));
  const overUsd = sumOf(ownBalances.map((balance) => balance.overUsd));
  const overdueStatus = [
    ...balances.filter(isPaidPlanFor).map(({ status }) => status),
    ...paygs.map(({ paygStatus }) => paygStatus),
  ].find(isOverdue);
  const asked = snapshot.asked.get(lookupHash(email));
  return {
    id: account.googleSub,
    email,
    name: account.displayName ?? '',
    createdAt: isoOf(account.createdAt),
    accessGrantedAt: isoOf(account.accessGrantedAt),
    lastActiveAt: isoOf(latestOf([...payers.map((payer) => snapshot.lastUsage.get(lookupHash(payer))), asked?.last])),
    plan,
    status: overdueStatus ?? (plan === PAY_AS_YOU_GO ? personal?.paygStatus : charged?.status) ?? null,
    canceling: Boolean(charged?.cancelsAt) || paygs.some(({ paygStatus }) => paygStatus === PAYG_CANCELING),
    renewsAt: isoOf((plan === PAY_AS_YOU_GO ? personal?.paygPeriodEnd : charged?.periodEnd) ?? null),
    team: teamLinkOf(snapshot, member, team),
    teamShared,
    ledger: teamShared ? { ...EMPTY_LEDGER, usedPercent: ledger.usedPercent } : ledger,
    paygOn: paygs.some(({ paygStatus }) => paygStatus !== PAYG_CANCELING),
    paygLimitUsd: paygs.length
      ? sumOf(paygs.map(({ paygLimitUsd }) => paygLimitUsd ?? 0))
      : (personal?.paygLimitUsd ?? null),
    paygUsedUsd,
    overUsd,
    overageUsd: paygUsedUsd + overUsd * PAYG_MARKUP,
    limit: worstLimitOf(balances, now),
    costUsd: sumOf(payers.map((payer) => snapshot.costs.get(lookupHash(payer)) ?? 0)),
    paidUsd: sumOf(payers.map((payer) => snapshot.paid.get(payer) ?? 0)),
    requestsAsked: asked?.count ?? 0,
  };
};

export const usersOf = (snapshot: Snapshot): AdminBillingUser[] =>
  snapshot.accounts.map((account) => userOf(snapshot, account));

const isActive = (user: AdminBillingUser, snapshot: Snapshot): boolean => {
  if (!user.lastActiveAt) return false;
  const at = new Date(user.lastActiveAt);
  const from = snapshot.range.from ?? new Date(snapshot.now.getTime() - ADMIN_ACTIVE_WINDOW_MS);
  return at >= from && (!snapshot.range.to || at <= snapshot.range.to);
};

const mrrOf = (balances: UsageBalanceDocument[], now: Date): number =>
  balances
    .filter((balance) => isPaidPlanFor(balance) && planUsable(balance, now))
    .reduce((total, balance) => total + (isPaidPlan(balance.plan) ? PLAN_PRICE_USD[balance.plan] : 0), 0);

export const plansOf = ({ plan, team, email }: AdminBillingUser): AdminPlan[] =>
  plan !== 'team' && team?.plan === 'team' && team.ownerEmail === email ? [plan, 'team'] : [plan];

const onePerTeam = (users: AdminBillingUser[]): AdminBillingUser[] => {
  const byPayer = new Map<string, AdminBillingUser>();
  users.forEach((user) => {
    const key = user.team && plansOf(user).includes('team') ? teamPayer(user.team.teamId) : user.id;
    if (!byPayer.has(key) || !user.teamShared) byPayer.set(key, user);
  });
  return [...byPayer.values()];
};

export const overviewOf = (snapshot: Snapshot): AdminBillingOverview => {
  const users = usersOf(snapshot);
  const balances = [...snapshot.balances.values()];
  const subscribed = balances.filter(isPaidPlanFor);
  const byPlan = Object.fromEntries(ADMIN_PLANS.map((plan) => [plan, 0])) as Record<AdminPlan, number>;
  users.flatMap(plansOf).forEach((plan) => {
    byPlan[plan] += 1;
  });
  const charged = new Set(snapshot.accounts.flatMap(({ email }) => chargedBalancesOf(snapshot, email.toLowerCase())));
  const limits = [...charged].map((balance) => limitOf(balance, snapshot.now));
  const watched = onePerTeam(users)
    .filter((user) => user.limit !== ADMIN_LIMIT_STATE.ok)
    .sort((a, b) => b.ledger.usedPercent - a.ledger.usedPercent || b.overageUsd - a.overageUsd);
  return {
    users: {
      total: users.length,
      active: users.filter((user) => isActive(user, snapshot)).length,
      paid: users.length - byPlan[ADMIN_FREE_PLAN],
      free: byPlan[ADMIN_FREE_PLAN],
      byPlan,
    },
    teams: snapshot.teams.size,
    subscriptions: {
      active: subscribed.filter((balance) => balance.status === STRIPE_SUBSCRIPTION_STATUS.active && !balance.cancelsAt)
        .length,
      canceling: subscribed.filter((balance) => Boolean(balance.cancelsAt)).length,
      overdue: balances.filter(isPaymentOverdue).length,
    },
    revenue: snapshot.revenue,
    mrrUsd: mrrOf(balances, snapshot.now),
    costUsd: sumOf([...snapshot.costs.values()]),
    allocatedUsd: sumOf(balances.map((balance) => usageLedgerOf(balance, snapshot.now).allocatedUsd)),
    usedUsd: sumOf(balances.map((balance) => usageLedgerOf(balance, snapshot.now).usedUsd)),
    paygUsedUsd: sumOf(balances.map(paygSpentUsd)),
    overUsd: sumOf(balances.map((balance) => balance.overUsd)),
    limits: {
      near: limits.filter((limit) => limit === ADMIN_LIMIT_STATE.near).length,
      over: limits.filter((limit) => limit === ADMIN_LIMIT_STATE.over).length,
    },
    watch: watched.slice(0, ADMIN_WATCH_MAX),
  };
};
