import jwt from "jsonwebtoken";
import { compactVerify, createRemoteJWKSet, decodeProtectedHeader } from "jose";
import { getOidc } from "./oidc";

// Bearer tokens come from a client-controlled cookie or WebSocket header, so their
// signature must be checked before `sub` is trusted. Temporary accounts carry our own
// HS256 tokens (createTempJwt); everyone else carries an ID token from the OIDC provider.
// Expiry is deliberately not checked here: the client keeps the ID token until the
// refresh token expires, and the SessionStore enforces that via refreshExpires.

type KeyResolver = Parameters<typeof compactVerify>[1];

export type OidcVerifyOptions = {
	keys: KeyResolver;
	issuer: string;
	audience: string;
	algorithms: string[];
};

export const verifyTempToken = (token: string, secret: string): jwt.JwtPayload => {
	const payload = jwt.verify(token, secret, {
		algorithms: ["HS256"],
		issuer: "recapp",
		audience: "users",
		ignoreExpiration: true,
	});
	if (typeof payload === "string") {
		throw new Error("Unexpected token payload");
	}
	return payload;
};

export const verifyOidcToken = async (token: string, options: OidcVerifyOptions): Promise<jwt.JwtPayload> => {
	const { payload } = await compactVerify(token, options.keys, { algorithms: options.algorithms });
	const claims = JSON.parse(new TextDecoder().decode(payload)) as jwt.JwtPayload;
	const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
	if (claims.iss !== options.issuer || !audiences.includes(options.audience)) {
		throw new Error("Token issuer or audience mismatch");
	}
	return claims;
};

let oidcOptions: OidcVerifyOptions | undefined;

const getOidcOptions = async (): Promise<OidcVerifyOptions> => {
	if (!oidcOptions) {
		const { metadata } = (await getOidc()).issuer;
		const supported = (metadata.id_token_signing_alg_values_supported as string[] | undefined) ?? ["RS256"];
		oidcOptions = {
			keys: createRemoteJWKSet(new URL(metadata.jwks_uri ?? "")),
			issuer: metadata.issuer,
			audience: process.env.OID_CLIENT_ID ?? "",
			// Only asymmetric algorithms; HS* would let the client secret sign tokens
			algorithms: supported.filter(alg => alg !== "none" && !alg.startsWith("HS")),
		};
	}
	return oidcOptions;
};

/** Verifies a bearer token and returns its claims; rejects forged or foreign tokens. */
export const verifyBearerToken = async (tokenString: string): Promise<jwt.JwtPayload> => {
	const token = tokenString.replace("Authorization,", "").trim();
	if (decodeProtectedHeader(token).alg === "HS256") {
		return verifyTempToken(token, process.env.JWT_SECRET ?? "");
	}
	return verifyOidcToken(token, await getOidcOptions());
};
