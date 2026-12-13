// One-time Gmail sign-in for the send-applications function.
//
//   node scripts/gmail-auth.mjs <path to the client JSON downloaded from Google>
//
// Asks for "send email on your behalf" only: it cannot read your mail. The
// result goes to .env.gmail (gitignored), never to the terminal.
import { createHash, randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";

const OUT = new URL("../.env.gmail", import.meta.url);
const SCOPE = "https://www.googleapis.com/auth/gmail.send";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/gmail-auth.mjs <client_secret_....json>");
  process.exit(1);
}
const client = JSON.parse(await readFile(file, "utf8")).installed;
if (!client) {
  console.error('That is not a "Desktop app" client. Create one of that type and download its JSON.');
  process.exit(1);
}

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const address = (await prompt.question("Gmail address that will send the emails: ")).trim();
prompt.close();

const verifier = randomBytes(32).toString("base64url");
const state = randomBytes(16).toString("hex");
const server = createServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const redirect = `http://127.0.0.1:${server.address().port}`;

const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
url.search = new URLSearchParams({
  client_id: client.client_id,
  redirect_uri: redirect,
  response_type: "code",
  scope: SCOPE,
  access_type: "offline",
  prompt: "consent",
  login_hint: address,
  state,
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  code_challenge_method: "S256",
}).toString();
console.log(`\nOpen this link, choose ${address}, and allow sending:\n\n${url}\n`);

const code = await new Promise((resolve, reject) => {
  server.on("request", (req, res) => {
    const query = new URL(req.url, redirect).searchParams;
    if (query.get("state") !== state) return res.writeHead(404).end();
    res.end(query.get("code") ? "Done. You can close this tab." : "Google did not allow it. See the terminal.");
    if (query.get("code")) resolve(query.get("code"));
    else reject(new Error(`Google said: ${query.get("error")}`));
  });
});
server.close();
server.closeAllConnections();

const res = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  body: new URLSearchParams({
    client_id: client.client_id,
    client_secret: client.client_secret,
    code,
    code_verifier: verifier,
    redirect_uri: redirect,
    grant_type: "authorization_code",
  }),
});
const token = await res.json();
if (!token.refresh_token) throw new Error(`Google gave no refresh token: ${token.error ?? res.status}`);
if (!token.scope?.includes("gmail.send")) throw new Error("The send permission was not ticked. Run this again and tick it.");

await writeFile(
  OUT,
  [
    `GMAIL_CLIENT_ID=${client.client_id}`,
    `GMAIL_CLIENT_SECRET=${client.client_secret}`,
    `GMAIL_REFRESH_TOKEN=${token.refresh_token}`,
    `GMAIL_ADDRESS=${address}`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);
console.log("Saved to .env.gmail. Next:\n\n  npx supabase secrets set --env-file .env.gmail && rm .env.gmail\n");
