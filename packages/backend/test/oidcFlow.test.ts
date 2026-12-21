import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import koa from "koa";
import { AddressInfo } from "net";
import { Server } from "http";
import { authLogin, authProviderCallback } from "../src/middlewares/authRoutes";

const client = {
	authorizationUrl: vi.fn((params: Record<string, string>) => `https://idp.example/auth?${new URLSearchParams(params)}`),
	callbackParams: vi.fn((url: string) => Object.fromEntries(new URL(url, "http://x").searchParams)),
	// Rejects like openid-client does on a failed check; the route must turn that into a redirect
	callback: vi.fn(async () => {
		throw new Error("stop after checks");
	}),
};

vi.mock("../src/middlewares/oidc", () => ({ getOidc: async () => client }));

describe("OIDC login flow (state/nonce)", () => {
	let server: Server;
	let base: string;

	beforeAll(async () => {
		process.env.FRONTEND_URI = "https://frontend.example";
		const app = new koa();
		app.keys = ["test-key"];
		app.use(async ctx => {
			if (ctx.path === "/auth/login") await authLogin(ctx);
			else if (ctx.path === "/auth/callback") await authProviderCallback(ctx);
		});
		server = app.listen(0);
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterAll(() => {
		server.close();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	const login = async () => {
		const res = await fetch(`${base}/auth/login`, { redirect: "manual" });
		const cookies = res.headers.getSetCookie().map(c => c.split(";")[0] ?? "");
		const authUrl = new URL(res.headers.get("location") ?? "");
		return { cookies, state: authUrl.searchParams.get("state"), nonce: authUrl.searchParams.get("nonce") };
	};

	const callback = (state: string, cookies: string[]) =>
		fetch(`${base}/auth/callback?code=abc&state=${state}`, {
			redirect: "manual",
			headers: { cookie: cookies.join("; ") },
		});

	it("sends a fresh state and nonce to the provider and remembers them in a signed cookie", async () => {
		const first = await login();
		const second = await login();
		expect(first.state).toBeTruthy();
		expect(first.nonce).toBeTruthy();
		expect(first.state).not.toBe(second.state);
		expect(first.cookies.some(c => c.startsWith("oidc_flow="))).toBe(true);
		expect(first.cookies.some(c => c.startsWith("oidc_flow.sig="))).toBe(true);
	});

	it("checks the callback against the state and nonce of this browser's login", async () => {
		const { cookies, state, nonce } = await login();
		const res = await callback(state ?? "", cookies);
		expect(client.callback).toHaveBeenCalledWith(expect.any(String), expect.anything(), { state, nonce });
		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe("https://frontend.example/");
	});

	it("rejects a callback without a login flow cookie", async () => {
		const res = await callback("attacker-state", []);
		expect(client.callback).not.toHaveBeenCalled();
		expect(res.headers.get("location")).toBe("https://frontend.example/");
	});

	it("rejects a planted flow cookie without a valid signature", async () => {
		const res = await callback("known", ["oidc_flow=known.nonce"]);
		expect(client.callback).not.toHaveBeenCalled();
		expect(res.headers.get("location")).toBe("https://frontend.example/");
	});
});
