import { Issuer, Client, ClientMetadata } from "openid-client";
import Container from "typedi";

const { BACKEND_URI, OID_CLIENT_ID, OPENID_PROVIDER, ISSUER, OID_CLIENT_SECRET, REDIRECT_URI } = process.env;

export const getOidc = async () => {
	if (!Container.has("oidc")) {
		await initOidc();
	}
	return Container.get<Client>("oidc");
};

const initOidc = async () => {
	const issuer = await Issuer.discover(`${OPENID_PROVIDER}/${ISSUER}/`);
	const options: ClientMetadata = {
		client_id: OID_CLIENT_ID ?? "",
		client_secret: OID_CLIENT_SECRET ?? "",
		response_types: ["code"],
	};
	if (REDIRECT_URI) {
		options.redirect_uris = [`${BACKEND_URI}${REDIRECT_URI}`];
	}
	const client = new issuer.Client(options);
	Container.set("oidc", client);
};
