export const SELECTION_MAX_QUERIES = 10;
export const SELECTION_CHUNK_SIZE = 200;
export const SELECTION_CONCURRENCY = 4;

export const SELECTION_QUERY_MAX_TOKENS = 600;
export const SELECTION_PICK_MAX_TOKENS = 4000;

export const SELECTION_QUERY_SCHEMA = {
  type: 'OBJECT',
  properties: { queries: { type: 'ARRAY', items: { type: 'STRING' } } },
  required: ['queries'],
};
