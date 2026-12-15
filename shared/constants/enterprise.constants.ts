export const ENTERPRISE_VOLUMES = [
  { value: 'under-100', label: 'Under 100' },
  { value: '100-1000', label: '100 to 1,000' },
  { value: '1000-10000', label: '1,000 to 10,000' },
  { value: 'over-10000', label: 'More than 10,000' },
  { value: 'unsure', label: 'Not sure' },
] as const;

export const ENTERPRISE_TIMELINES = [
  { value: 'now', label: 'Now' },
  { value: '3-months', label: 'Within 3 months' },
  { value: 'later', label: 'Later' },
  { value: 'exploring', label: 'Just exploring' },
] as const;

export const ENTERPRISE_REQUIRED_FIELDS = ['name', 'email', 'company', 'website', 'useCase', 'volume'] as const;

export const ENTERPRISE_TEXT_MIN = 2;
export const ENTERPRISE_TEXT_MAX = 200;
export const ENTERPRISE_USE_CASE_MAX = 2000;
