import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { hashPassword } from "../src/lib/auth/crypto";

async function main() {
  let pw = process.argv[2];
  if (!pw) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    pw = await new Promise<string>((res) => rl.question("Password for Shelf: ", (a) => (rl.close(), res(a))));
  }
  if (!pw || pw.length < 8) {
    console.error("Use at least 8 characters.");
    process.exit(1);
  }
  console.log("\nAdd these to .env.local and to your Vercel project's environment variables:\n");
  console.log(`APP_PASSWORD_HASH=${hashPassword(pw)}`);
  console.log(`SESSION_SECRET=${randomBytes(32).toString("base64url")}`);
}
main();
