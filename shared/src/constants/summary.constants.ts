export const SUMMARY_REF = /\s*\{(\d+)\}/g;
export const SUMMARY_REF_GROUP = /\{(\d+(?:\s*,\s*\d+)+)\}/g;
export const SUMMARY_LEADING_REFS = /^(?:\s*\{\d+(?:\s*,\s*\d+)*\})+/;
export const SUMMARY_LEAD_MIN_WORDS = 3;
export const SUMMARY_ALWAYS_JOIN_END = /(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|e\.g|i\.e|vs|[A-Z])\.\s*$/;
export const SUMMARY_SUFFIX_END = /(?:^|[\s(])(?:Inc|Ltd|LLC|LLP|PLC|Corp|Co|Bros|U\.S|U\.K|etc)\.\s*$/;
export const SUMMARY_CONTINUATION = /^[([{/,;:&\-–—]/;
export const SUMMARY_REF_BEFORE_STOP = /\.((?:\s*\{\d+\})+)\./g;

export const HIDDEN_CODE = '[hidden code]';
