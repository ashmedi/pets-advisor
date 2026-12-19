/** Test providers have ids from here on and names starting with the prefix. */
export const TEST_ID_START = 900_000;
export const TEST_NAME_PREFIX = '[TEST] ';

export type Scope = 'real' | 'test';
/** 'mixed' and 'none' (no valid rows) cannot be imported. */
export type FileScope = Scope | 'mixed' | 'none';

export const scopeOfId = (id: number): Scope => (id >= TEST_ID_START ? 'test' : 'real');

export function fileScope(validIds: Iterable<number>): FileScope {
  const scopes = new Set([...validIds].map(scopeOfId));
  if (scopes.size > 1) return 'mixed';
  return [...scopes][0] ?? 'none';
}
