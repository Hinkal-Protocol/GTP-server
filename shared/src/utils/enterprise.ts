import { EMAIL_PATTERN, ENTERPRISE_REQUIRED_FIELDS, ENTERPRISE_TEXT_MIN } from '../constants';
import type { EnterpriseField, EnterpriseRequestBody } from '../types';

export const enterpriseFieldValid = (request: EnterpriseRequestBody, field: EnterpriseField): boolean => {
  if (field === 'volume') return request.volume !== null;
  const value = request[field].trim();
  if (field === 'email') return EMAIL_PATTERN.test(value);
  return value.length >= ENTERPRISE_TEXT_MIN;
};

export const enterpriseProblems = (request: EnterpriseRequestBody): EnterpriseField[] =>
  ENTERPRISE_REQUIRED_FIELDS.filter((field) => !enterpriseFieldValid(request, field));
