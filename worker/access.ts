/**
 * Cloudflare Access JWT verification.
 *
 * Access sits in front of the Worker and injects `Cf-Access-Jwt-Assertion`.
 * Verifying it here is defence in depth: a request that reaches the Worker
 * without a valid assertion is rejected even if the Access policy is
 * misconfigured.
 *
 * NOT VERIFIED: this code has not been exercised against a live Access
 * application in this repository. Treat the first deployment as the test.
 */

type AccessEnv = {
	ACCESS_TEAM_DOMAIN?: string;
	ACCESS_AUD?: string;
	ACCESS_ENFORCEMENT?: string;
};

type Jwk = { kid: string; kty: string; n: string; e: string };

export type AccessResult =
	| { ok: true; email: string | null }
	| { ok: false; status: 401 | 503; reason: string };

let cachedKeys: { keys: Jwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000;

const decodeBase64Url = (value: string): Uint8Array => {
	const normalised = value.replace(/-/g, "+").replace(/_/g, "/");
	const padding =
		normalised.length % 4 === 0 ? "" : "=".repeat(4 - (normalised.length % 4));
	const binary = atob(normalised + padding);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return bytes;
};

const decodeJson = <T>(value: string): T =>
	JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;

const loadKeys = async (teamDomain: string): Promise<Jwk[]> => {
	const now = Date.now();
	if (cachedKeys && now - cachedKeys.fetchedAt < JWKS_TTL_MS) {
		return cachedKeys.keys;
	}
	const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
	if (!response.ok) {
		throw new Error(`JWKS fetch failed with ${response.status}`);
	}
	const body = (await response.json()) as { keys?: Jwk[] };
	const keys = Array.isArray(body.keys) ? body.keys : [];
	cachedKeys = { keys, fetchedAt: now };
	return keys;
};

export const verifyAccess = async (
	request: Request,
	env: AccessEnv,
): Promise<AccessResult> => {
	const enforcement = (env.ACCESS_ENFORCEMENT ?? "on").trim().toLowerCase();
	if (enforcement === "off") {
		return { ok: true, email: null };
	}

	const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim();
	const audience = env.ACCESS_AUD?.trim();
	if (!teamDomain || !audience) {
		return {
			ok: false,
			status: 503,
			reason: "Access is not configured on this deployment",
		};
	}

	const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
	if (!assertion) {
		return { ok: false, status: 401, reason: "Missing Access assertion" };
	}

	const parts = assertion.split(".");
	if (parts.length !== 3) {
		return { ok: false, status: 401, reason: "Malformed Access assertion" };
	}

	let header: { kid?: string; alg?: string };
	let payload: {
		aud?: string | string[];
		exp?: number;
		iss?: string;
		email?: string;
	};
	try {
		header = decodeJson(parts[0]);
		payload = decodeJson(parts[1]);
	} catch {
		return { ok: false, status: 401, reason: "Malformed Access assertion" };
	}

	if (header.alg !== "RS256" || typeof header.kid !== "string") {
		return {
			ok: false,
			status: 401,
			reason: "Unsupported Access assertion algorithm",
		};
	}

	const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
	if (!audiences.includes(audience)) {
		return {
			ok: false,
			status: 401,
			reason: "Access assertion audience mismatch",
		};
	}
	if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) {
		return { ok: false, status: 401, reason: "Access assertion expired" };
	}
	if (payload.iss !== `https://${teamDomain}`) {
		return {
			ok: false,
			status: 401,
			reason: "Access assertion issuer mismatch",
		};
	}

	let keys: Jwk[];
	try {
		keys = await loadKeys(teamDomain);
	} catch {
		return {
			ok: false,
			status: 503,
			reason: "Unable to load Access signing keys",
		};
	}

	const jwk = keys.find((key) => key.kid === header.kid);
	if (!jwk) {
		return { ok: false, status: 401, reason: "Unknown Access signing key" };
	}

	let key: CryptoKey;
	try {
		key = await crypto.subtle.importKey(
			"jwk",
			{ kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
			{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
			false,
			["verify"],
		);
	} catch {
		return { ok: false, status: 401, reason: "Unusable Access signing key" };
	}

	const valid = await crypto.subtle.verify(
		"RSASSA-PKCS1-v1_5",
		key,
		decodeBase64Url(parts[2]),
		new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
	);

	if (!valid) {
		return {
			ok: false,
			status: 401,
			reason: "Access assertion signature invalid",
		};
	}

	return {
		ok: true,
		email: typeof payload.email === "string" ? payload.email : null,
	};
};
