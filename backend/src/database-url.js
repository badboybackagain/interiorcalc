export function parseDatabaseUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Invalid database URL. URL-encode the password and check the connection settings.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.hash) {
    throw new Error("Invalid database URL. URL-encode the password and check the connection settings.");
  }
  return url;
}
