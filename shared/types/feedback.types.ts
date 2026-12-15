import type { FEEDBACK_KIND, FEEDBACK_RATING } from '../constants/feedback.constants';
import type { ChatTurn } from './api.types';

export type FeedbackKind = (typeof FEEDBACK_KIND)[keyof typeof FEEDBACK_KIND];

export type FeedbackRating = (typeof FEEDBACK_RATING)[keyof typeof FEEDBACK_RATING];

export interface FeedbackBody {
  kind: FeedbackKind;
  target: string;
  text: string;
  rating: FeedbackRating | null;
  note?: string;
  chat?: ChatTurn[];
}
