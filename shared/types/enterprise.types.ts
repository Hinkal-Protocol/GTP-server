import type {
  ENTERPRISE_REQUIRED_FIELDS,
  ENTERPRISE_TIMELINES,
  ENTERPRISE_VOLUMES,
} from '../constants/enterprise.constants';

export type EnterpriseVolume = (typeof ENTERPRISE_VOLUMES)[number]['value'];

export type EnterpriseTimeline = (typeof ENTERPRISE_TIMELINES)[number]['value'];

export interface EnterpriseOption<T extends string> {
  value: T;
  label: string;
}

export interface EnterpriseRequestBody {
  name: string;
  email: string;
  company: string;
  website: string;
  useCase: string;
  volume: EnterpriseVolume | null;
  timeline: EnterpriseTimeline | null;
}

export type EnterpriseField = (typeof ENTERPRISE_REQUIRED_FIELDS)[number];

export type EnterpriseTextField = Exclude<EnterpriseField, 'volume'>;
