import { AccountId } from '../types/connector.types';

export const ACCOUNT_NAMES: Record<AccountId, string> = {
  [AccountId.Gmail]: 'Gmail',
  [AccountId.Slack]: 'Slack',
  [AccountId.Github]: 'GitHub',
  [AccountId.Granola]: 'Granola',
};
