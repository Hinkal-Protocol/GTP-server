import type { WorkHistoryReader } from '@/types';

export const TREG_PEOPLE_ENRICH_URL = 'https://treg.to/call/treg.people.enrich';
export const TREG_MAX_COST_USD = '0.05';
// Without a preferred provider treg stops after its five cheapest, which never reach the ones that return work history.
export const TREG_PREFERRED_PROVIDER = 'apollo';
export const WORK_HISTORY_MAX = 15;
export const WORK_PERIOD_MONTH = /^\d{4}(?:-\d{2})?/;
export const PEOPLE_LOOKUPS_MAX = 25;
export const PEOPLE_LOOKUP_CONCURRENCY = 5;
export const PEOPLE_LOOKUP_TIMEOUT_MS = 15_000;
export const PEOPLE_CHECK_TTL_DAYS = 7;
export const PEOPLE_CHECK_KEY_LABEL = 'people-check:';
export const PUBLIC_PROFILE_TEXT_MAX = 120;

export const TREG_LOG_NAME = /^[\w.-]{1,40}$/;
export const WORK_HISTORY_READERS: Record<string, WorkHistoryReader> = {
  'blitzapi.people.email.reverse': {
    list: ['person', 'experiences'],
    title: [['job_title']],
    organization: [['company_name']],
    domain: [['company_domain']],
    from: [['job_start_date']],
    to: [['job_end_date']],
  },
  'getleadsio.people.enrich.from_email': {
    list: ['results'],
    title: [['data', 'current_title']],
    organization: [['data', 'current_company_name']],
    domain: [['data', 'current_company_website']],
    from: [['data', 'current_role_start_date']],
    to: [['data', 'current_role_end_date']],
  },
  'companyenrich.people.lookup': {
    list: ['experiences'],
    title: [['position']],
    organization: [['company', 'name']],
    domain: [['company', 'domain']],
    from: [['startDate']],
    to: [['endDate']],
  },
  'leadocean.people.enrich': {
    list: ['data', 'resume_data', 'experiences'],
    title: [['job_title'], ['title']],
    organization: [['company_name']],
    domain: [['company_domain']],
    from: [['job_start_date'], ['start_date']],
    to: [['job_end_date'], ['end_date']],
  },
  'apollo.people.enrich': {
    list: ['person', 'employment_history'],
    title: [['title']],
    organization: [['organization_name']],
    domain: [],
    from: [['start_date']],
    to: [['end_date']],
  },
  'pdl.people.enrich': {
    list: ['data', 'experience'],
    title: [['title', 'name']],
    organization: [['company', 'name']],
    domain: [['company', 'website']],
    from: [['start_date']],
    to: [['end_date']],
  },
};
