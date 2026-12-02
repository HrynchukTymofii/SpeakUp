/**
 * Prints an ADMIN_PASSWORD_HASH for the admin app's shared password:
 *
 *   pnpm --filter @speakup/api admin:hash-password
 *
 * The password is read from stdin and never echoed, so it stays out of the shell history and
 * the scrollback. Piped input works too (`… < file`), for scripts. Prompts go to stderr, so
 * stdout holds only the hash.
 */
import { hashAdminPassword } from "../services/admin-password.js";

const MAX_LENGTH = 200; // the login refuses longer passwords (AdminLoginBodySchema)
const MIN_LENGTH = 12;

/** One line from a terminal in raw mode: no echo, Backspace works, Ctrl+C aborts. */
function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stderr.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          process.stderr.write("\n");
          process.exit(130);
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPiped(): Promise<string> {
  let text = "";
  for await (const chunk of process.stdin) text += String(chunk);
  return text.replace(/\r?\n$/, "");
}

async function main() {
  let password: string;
  if (process.stdin.isTTY) {
    password = await readHidden("Admin password: ");
    if ((await readHidden("Again: ")) !== password) {
      process.stderr.write("The passwords don't match.\n");
      process.exit(1);
    }
  } else {
    password = await readPiped();
  }
  if (password.length < MIN_LENGTH || password.length > MAX_LENGTH) {
    process.stderr.write(`Use ${MIN_LENGTH}–${MAX_LENGTH} characters.\n`);
    process.exit(1);
  }
  process.stdout.write(`${await hashAdminPassword(password)}\n`);
}

await main();
