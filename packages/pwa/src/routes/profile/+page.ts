import { redirect } from '@sveltejs/kit';

/** Hồ sơ vườn là trang hồ sơ chính; giữ route cũ chuyển sang /farm. */
export function load() {
	redirect(307, '/farm');
}
