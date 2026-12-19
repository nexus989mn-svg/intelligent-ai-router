/** Shared-secret check for public integration routes. Missing configuration fails closed. */
export function bearerCredentialOk(
  headers: Headers,
  token: string | undefined,
  allowApiKey = false,
) {
  if (!token) return false;
  const authorization = headers.get("authorization") ?? "";
  return authorization === `Bearer ${token}` || (allowApiKey && headers.get("x-api-key") === token);
}
