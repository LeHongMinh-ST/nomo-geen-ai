import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const FALLBACK_FILE = '200.html';
const args = process.argv.slice(2);
function getArg(name, fallback) {
	const index = args.indexOf(name);
	return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const port = Number(process.env.PORT ?? getArg('--port', '4173'));
const host = process.env.HOST ?? getArg('--host', '127.0.0.1');
const root = resolve(process.cwd(), 'build');

const contentTypes = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.webmanifest': 'application/manifest+json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp',
	'.ico': 'image/x-icon',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8',
};

function resolveFile(pathname) {
	const target = resolve(root, `.${decodeURIComponent(pathname)}`);
	if (target !== root && !target.startsWith(`${root}${sep}`)) return null;
	return target;
}

createServer(async (request, response) => {
	const url = new URL(request.url ?? '/', `http://${request.headers.host ?? host}`);
	const requestPath = url.pathname;
	const pathname = requestPath.endsWith('/') ? `${requestPath}index.html` : requestPath;

	let file = resolveFile(pathname);
	let info = file ? await stat(file).catch(() => null) : null;

	// SPA fallback cho route không có phần mở rộng; asset thiếu trả 404 thật.
	if (!info?.isFile()) {
		if (extname(requestPath) && requestPath !== '/') {
			response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
			response.end('Not found');
			return;
		}
		file = join(root, FALLBACK_FILE);
		info = await stat(file).catch(() => null);
	}

	if (!file || !info?.isFile()) {
		response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
		response.end('Not found');
		return;
	}

	const data = await readFile(file);
	response.writeHead(200, {
		'content-type': contentTypes[extname(file)] ?? 'application/octet-stream',
		'cache-control': requestPath.startsWith('/_app/immutable/')
			? 'public, max-age=31536000, immutable'
			: 'no-cache',
	});
	response.end(request.method === 'HEAD' ? undefined : data);
}).listen(port, host, () => {
	console.log(`Static preview: http://${host}:${port} (SPA fallback → ${FALLBACK_FILE})`);
});
