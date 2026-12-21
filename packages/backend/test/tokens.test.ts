import { beforeAll, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { createLocalJWKSet, exportJWK, generateKeyPair, KeyLike, SignJWT } from "jose";
import { OidcVerifyOptions, verifyBearerToken, verifyOidcToken, verifyTempToken } from "../src/middlewares/tokens";

const SECRET = "test-jwt-secret";
const ISSUER = "https://keycloak.example/realms/test";
const AUDIENCE = "recapp-client";

const tempToken = (secret = SECRET, options: jwt.SignOptions = {}) =>
	jwt.sign({ sub: "temp-user", role: "TEMP" }, secret, {
		algorithm: "HS256",
		audience: "users",
		issuer: "recapp",
		expiresIn: "30d",
		...options,
	});

const unsignedToken = (claims: object) =>
	[{ alg: "none", typ: "JWT" }, claims].map(part => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".") +
	".";

describe("verifyTempToken", () => {
	it("accepts a token signed with the secret", () => {
		expect(verifyTempToken(tempToken(), SECRET).sub).toBe("temp-user");
	});

	it("accepts an expired token (expiry is enforced by the SessionStore)", () => {
		const expired = tempToken(SECRET, { expiresIn: -60 });
		expect(verifyTempToken(expired, SECRET).sub).toBe("temp-user");
	});

	it("rejects a token signed with another secret", () => {
		expect(() => verifyTempToken(tempToken("attacker"), SECRET)).toThrow();
	});

	it("rejects a token with the wrong issuer", () => {
		expect(() => verifyTempToken(tempToken(SECRET, { issuer: "evil" }), SECRET)).toThrow();
	});

	it("rejects an unsigned token", () => {
		expect(() => verifyTempToken(unsignedToken({ sub: "victim", iss: "recapp", aud: "users" }), SECRET)).toThrow();
	});
});

describe("verifyOidcToken", () => {
	let providerKey: KeyLike;
	let attackerKey: KeyLike;
	let options: OidcVerifyOptions;

	const idToken = (key: KeyLike, claims: { iss?: string; aud?: string; exp?: number } = {}) =>
		new SignJWT({ name: "Teacher" })
			.setProtectedHeader({ alg: "RS256", kid: "provider" })
			.setSubject("teacher-uid")
			.setIssuer(claims.iss ?? ISSUER)
			.setAudience(claims.aud ?? AUDIENCE)
			.setExpirationTime(claims.exp ?? "5m")
			.sign(key);

	beforeAll(async () => {
		const provider = await generateKeyPair("RS256");
		providerKey = provider.privateKey;
		attackerKey = (await generateKeyPair("RS256")).privateKey;
		const jwk = { ...(await exportJWK(provider.publicKey)), kid: "provider", alg: "RS256" };
		options = { keys: createLocalJWKSet({ keys: [jwk] }), issuer: ISSUER, audience: AUDIENCE, algorithms: ["RS256"] };
	});

	it("accepts an ID token signed by the provider", async () => {
		expect((await verifyOidcToken(await idToken(providerKey), options)).sub).toBe("teacher-uid");
	});

	it("accepts an expired ID token (expiry is enforced by the SessionStore)", async () => {
		const expired = await idToken(providerKey, { exp: Math.floor(Date.now() / 1000) - 3600 });
		expect((await verifyOidcToken(expired, options)).sub).toBe("teacher-uid");
	});

	it("rejects a token signed with a foreign key", async () => {
		await expect(verifyOidcToken(await idToken(attackerKey), options)).rejects.toThrow();
	});

	it("rejects a token for another client", async () => {
		await expect(verifyOidcToken(await idToken(providerKey, { aud: "other-client" }), options)).rejects.toThrow();
	});

	it("rejects a token from another issuer", async () => {
		await expect(verifyOidcToken(await idToken(providerKey, { iss: "https://evil.example" }), options)).rejects.toThrow();
	});

	it("rejects an unsigned token", async () => {
		const forged = unsignedToken({ sub: "teacher-uid", iss: ISSUER, aud: AUDIENCE });
		await expect(verifyOidcToken(forged, options)).rejects.toThrow();
	});

	it("rejects an HS256 token even when signed with a shared secret", async () => {
		const forged = jwt.sign({ sub: "teacher-uid", iss: ISSUER, aud: AUDIENCE }, SECRET, { algorithm: "HS256" });
		await expect(verifyOidcToken(forged, options)).rejects.toThrow();
	});
});

describe("verifyBearerToken", () => {
	beforeAll(() => {
		process.env.JWT_SECRET = SECRET;
	});

	it("accepts a temp token, also with the WebSocket protocol prefix", async () => {
		expect((await verifyBearerToken(`Authorization, ${tempToken()}`)).sub).toBe("temp-user");
	});

	it("rejects an HS256 token signed with another secret", async () => {
		await expect(verifyBearerToken(tempToken("attacker"))).rejects.toThrow();
	});

	it("rejects garbage", async () => {
		await expect(verifyBearerToken("not-a-token")).rejects.toThrow();
	});
});
