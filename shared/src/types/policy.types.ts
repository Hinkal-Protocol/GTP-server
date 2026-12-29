export interface Predicate {
  subject: string;
  question: string;
  answerWith?: string;
}

export interface MethodCard {
  label: string;
  reads: string;
  threshold: string;
  answers: string;
}
