import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scryptSync } from "node:crypto";
import { test } from "node:test";
import { WebSocket } from "ws";

async function getServerUrl(server) {
	for await (const chunk of server.stdout) {
		const match = /http:\/\/localhost:\d+/.exec(chunk.toString());
		if (match) return match[0];
	}
	throw new Error("Browser server exited before listening.");
}

async function opensWebSocket(url, cookie) {
	const socket = new WebSocket(url, { headers: { Cookie: cookie }, handshakeTimeout: 2000 });
	return new Promise((resolve) => {
		socket.once("error", () => resolve(false));
		socket.once("open", () => {
			socket.close();
			resolve(true);
		});
	});
}

test("Scramjet 2 assets and Wisp require a Bobert session", { timeout: 15000 }, async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "bobert-proxy-test-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const accountFile = join(dir, "accounts.json");
	const password = "test-proxy-password";
	const salt = "proxy-fixture";
	await writeFile(accountFile, JSON.stringify({
		users: [{
			id: "a".repeat(32), name: "Proxy fixture", email: "proxy@example.test", salt,
			hash: scryptSync(password, salt, 32).toString("hex"),
		}],
		usage: {},
		activity: [],
	}));

	const server = spawn(process.execPath, ["src/index.js"], {
		env: {
			...process.env,
			PORT: "0",
			ACCOUNT_DATA_FILE: accountFile,
			ADMIN_PASSWORD: "test-only-admin-password",
			SESSION_SECRET: "test-only-secret-not-used-in-production-123",
		},
		stdio: ["ignore", "pipe", "inherit"],
	});
	const exit = once(server, "exit");
	t.after(async () => {
		server.kill();
		await exit;
	});
	const origin = new URL(await getServerUrl(server));
	origin.hostname = "127.0.0.1";
	const assets = [
		["/sw.js?v=2.1.0", /javascript/],
		["/controller/controller.api.js", /javascript/],
		["/controller/controller.inject.js", /javascript/],
		["/controller/controller.sw.js", /javascript/],
		["/scramjet/scramjet.js", /javascript/],
		["/scramjet/scramjet.wasm", /application\/wasm/],
		["/libcurl/index.js", /javascript/],
	];
	for (const [path] of assets) {
		const anonymous = await fetch(new URL(path, origin), { redirect: "manual" });
		assert.equal(anonymous.status, 302, path);
		assert.equal(anonymous.headers.get("location"), "/login");
	}

	const login = await fetch(new URL("/login", origin), {
		method: "POST",
		body: new URLSearchParams({ email: "proxy@example.test", password }),
		redirect: "manual",
	});
	assert.equal(login.status, 302);
	const cookie = login.headers.get("set-cookie").split(";")[0];

	for (const [path, contentType] of assets) {
		const response = await fetch(new URL(path, origin), { headers: { Cookie: cookie } });
		assert.equal(response.status, 200, path);
		assert.match(response.headers.get("content-type"), contentType);
		assert.equal(response.headers.get("cross-origin-embedder-policy"), "require-corp");
		assert.equal(response.headers.get("cross-origin-opener-policy"), "same-origin");
		await response.body.cancel();
	}

	const wisp = new URL("/wisp/", origin);
	wisp.protocol = "ws:";
	assert.equal(await opensWebSocket(wisp, ""), false);
	assert.equal(await opensWebSocket(wisp, cookie), true);
	assert.equal(await opensWebSocket(new URL("/other/wisp/", wisp), cookie), false);
});
