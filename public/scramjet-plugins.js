"use strict";

function browserFramePlugins() {
	const { ManagedPlugin } = $scramjetController;

	class SiteStorage extends ManagedPlugin {
		install(frame) {
			this.tap(frame.hooks.init.post, ({ client }) => {
				// Scramjet 2.1.0 already scopes open() and unwraps IDBDatabase.name.
				client.Proxy("IDBFactory.prototype.deleteDatabase", {
					apply(ctx) {
						if (ctx.args.length) ctx.args[0] = `${client.url.origin}@${ctx.args[0]}`;
					},
				});
				client.Proxy("IDBFactory.prototype.databases", {
					apply(ctx) {
						const prefix = `${client.url.origin}@`;
						ctx.return(ctx.call().then((databases) => databases
							.filter(({ name }) => name.startsWith(prefix))
							.map(({ name, version }) => ({ name: name.slice(prefix.length), version }))));
					},
				});
			});
		}
	}

	class YouTubeViewTransitions extends ManagedPlugin {
		install(frame) {
			this.tap(frame.hooks.init.post, ({ client, window }) => {
				// https://github.com/MercuryWorkshop/scramjet/issues/222
				// Chromium fixed the crash in 161.0.8196.0. Its reduced UA
				// omits build numbers, so retain the workaround through major 161.
				const chromium = /\b(?:Chrome|Chromium)\/(\d+)/.exec(navigator.userAgent);
				const host = client.url.hostname;
				if (!chromium || Number(chromium[1]) > 161 ||
					(host !== "youtube.com" && !host.endsWith(".youtube.com")) ||
					!window.Document.prototype.startViewTransition) return;

				client.Proxy("Document.prototype.startViewTransition", {
					apply(ctx) {
						ctx.call().skipTransition();
					},
				});
			});
		}
	}

	return [new SiteStorage("bobert-site-storage", []), new YouTubeViewTransitions("youtube-view-transitions", [])];
}
