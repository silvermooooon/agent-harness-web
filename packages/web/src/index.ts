// Public entry point for Layer 5 (`packages/web`): zero-build HTTP handler serving the Web Console UI.

import type { IncomingMessage, ServerResponse } from "node:http";
import { renderWebConsoleHtml } from "./ui-html.ts";

export { renderWebConsoleHtml };

export interface WebConsoleHandlerOptions {
	readonly title?: string;
	readonly apiBaseUrl?: string;
}

/** Return an HTTP request handler for mounting the Web Console onto `createAgentHttpServer({ webHandler })`. */
export function createWebConsoleHandler(
	options?: WebConsoleHandlerOptions,
): (req: IncomingMessage, res: ServerResponse) => boolean {
	const html = renderWebConsoleHtml(options);
	const byteLength = String(Buffer.byteLength(html, "utf8"));

	return (req, res) => {
		const method = (req.method ?? "GET").toUpperCase();
		const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
		if (method !== "GET" || (url.pathname !== "/" && url.pathname !== "/index.html")) {
			return false;
		}
		res.writeHead(200, {
			"Content-Type": "text/html; charset=utf-8",
			"Content-Length": byteLength,
			"Cache-Control": "no-store",
		});
		res.end(html);
		return true;
	};
}
