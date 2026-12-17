export function resolve(path: string): string {
	return path;
}

export function asset(path: string): string {
	return `/${path.replace(/^\/+/, '')}`;
}
