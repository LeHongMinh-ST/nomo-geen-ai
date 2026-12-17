/** Tiny bridge so auth/session code can clear the query cache without importing TanStack Query. */
type QueryCacheClearer = () => void;

let clearer: QueryCacheClearer = () => {};

export function registerQueryCacheClearer(clear: QueryCacheClearer): void {
	clearer = clear;
}

export function clearQueryCache(): void {
	clearer();
}
