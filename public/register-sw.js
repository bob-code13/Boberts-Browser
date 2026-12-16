"use strict";

async function registerSW() {
	const workers = navigator.serviceWorker;
	if (!workers) {
		throw new Error("Browsing requires service worker support and a secure context (HTTPS or localhost).");
	}

	// Use the same root scope as 1.x, but wait for this worker to replace it.
	const scriptURL = new URL("/sw.js?v=2.1.2-frame-safety", location.href).href;
	const registration = await workers.register(scriptURL, { updateViaCache: "none" });
	const worker = [registration.installing, registration.waiting, registration.active]
		.find((candidate) => candidate?.scriptURL === scriptURL);
	if (!worker) throw new Error("Scramjet service worker was not installed.");

	await new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			cleanup();
			reject(new Error("Scramjet service worker activation timed out."));
		}, 15000);
		function cleanup() {
			clearTimeout(timeout);
			worker.removeEventListener("statechange", check);
			workers.removeEventListener("controllerchange", check);
		}
		function check() {
			if (worker.state === "activated" && workers.controller === worker) {
				cleanup();
				resolve();
			} else if (worker.state === "redundant") {
				cleanup();
				reject(new Error("Scramjet service worker activation failed."));
			}
		}
		worker.addEventListener("statechange", check);
		workers.addEventListener("controllerchange", check);
		check();
	});
	return worker;
}

