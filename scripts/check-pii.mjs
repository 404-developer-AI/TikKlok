#!/usr/bin/env node
/**
 * Guards the public repository against leaking real data.
 * Fails when a tracked file contains an e-mail address outside the reserved
 * example domains, a private key, or a value that looks like a real secret.
 *
 *   npm run check:pii
 *
 * Runs in CI on every push. Demo data must use example.com / example.org /
 * example.net / example.test (RFC 2606) and fictitious names.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ALLOWED_EMAIL_DOMAINS = [/(^|\.)example\.(com|org|net|test)$/i, /^localhost$/i];
const ALLOWED_EMAILS = new Set(["noreply@anthropic.com", "noreply@github.com"]);
const SKIP = [/^package-lock\.json$/, /\.(png|jpg|jpeg|gif|ico|woff2?|ttf|eot)$/i, /^scripts\/check-pii\.mjs$/];

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .filter((f) => !SKIP.some((re) => re.test(f)));

const EMAIL = /[A-Z0-9._%+-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,})/gi;
const CHECKS = [
  { name: "private key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "connection string with password", re: /postgres(?:ql)?:\/\/[^:\s/]+:(?!tikklok@|pgtest@|\$|<)[^@\s]{6,}@/i },
  { name: "Azure client secret", re: /\b[A-Za-z0-9_~.-]{3}8Q~[A-Za-z0-9_~.-]{31,34}\b/ },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
];

const problems = [];
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(EMAIL)) {
      const [email, domain] = m;
      if (ALLOWED_EMAILS.has(email.toLowerCase())) continue;
      if (ALLOWED_EMAIL_DOMAINS.some((re) => re.test(domain))) continue;
      problems.push(`${file}:${i + 1}  e-mail address outside example domains: ${email}`);
    }
    for (const c of CHECKS) {
      if (c.re.test(line)) problems.push(`${file}:${i + 1}  possible ${c.name}`);
    }
  });
}

if (problems.length) {
  console.error("Possible real data or secrets found. Use fictitious data (example.test) instead:\n");
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`check-pii: ${files.length} files clean.`);
