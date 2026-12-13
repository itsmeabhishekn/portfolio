// node --test supabase/functions/send-applications/rules.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { DAILY_LIMIT, gapMinutes, holdReason, isOfficeTime, rawMessage, startOfIstDay } from "./rules.ts";

const ist = (text: string) => new Date(`${text}+05:30`);

test("sends on weekdays from 09:30 to 18:00 IST only", () => {
  assert.equal(isOfficeTime(ist("2026-12-14T09:29:00")), false);
  assert.equal(isOfficeTime(ist("2026-12-14T09:30:00")), true);
  assert.equal(isOfficeTime(ist("2026-12-18T17:59:00")), true);
  assert.equal(isOfficeTime(ist("2026-12-18T18:00:00")), false);
  assert.equal(isOfficeTime(ist("2026-12-13T11:00:00")), false, "Sunday");
  assert.equal(isOfficeTime(ist("2026-12-19T11:00:00")), false, "Saturday");
});

test("the day starts at midnight in India", () => {
  assert.equal(startOfIstDay(ist("2026-12-14T02:00:00")).toISOString(), ist("2026-12-14T00:00:00").toISOString());
});

test("keeps 10 to 20 minutes between emails, not always the same", () => {
  const gaps = Array.from({ length: 50 }, (_, i) => gapMinutes(`id-${i}`));
  assert.ok(gaps.every((gap) => gap >= 10 && gap <= 20));
  assert.ok(new Set(gaps).size > 3);

  const at = ist("2026-12-14T11:00:00").toISOString();
  const after = (minutes: number) => holdReason(new Date(Date.parse(at) + minutes * 60_000), [{ id: "a", at }]);
  assert.equal(after(gapMinutes("a") - 1), "waiting between emails");
  assert.equal(after(gapMinutes("a")), null);
});

test("stops at the daily limit and starts again the next day", () => {
  const attempts = Array.from({ length: DAILY_LIMIT }, (_, i) => ({
    id: `id-${i}`,
    at: new Date(ist("2026-12-14T14:00:00").getTime() - i * 15 * 60_000).toISOString(),
  }));
  assert.equal(holdReason(ist("2026-12-14T16:00:00"), attempts), "daily limit reached");
  assert.equal(holdReason(ist("2026-12-15T10:00:00"), attempts), null);
});

const mail = {
  fromName: "Abhishek N",
  from: "me@example.com",
  to: "hr@acme.example.com",
  subject: "Application for Engineer – Full Stack: a long title that needs more than one encoded word",
  body: "Hi,\n\n₹ and – survive.\n\nThanks",
  attachment: { name: "Resume.pdf", bytes: new Uint8Array(200_000).fill(37) },
};

test("builds a message Gmail can read", () => {
  const text = Buffer.from(rawMessage(mail), "base64url").toString("utf8");
  const [headers, plain, pdf] = text.split(/\r\n--jt-[^\r]*\r\n/);
  const subject = [...headers.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map((m) => Buffer.from(m[1], "base64").toString("utf8")).join("");
  assert.equal(subject, mail.subject);
  assert.match(headers, /^To: hr@acme\.example\.com$/m);
  const content = (part: string) => Buffer.from(part.split("\r\n\r\n")[1], "base64");
  assert.equal(content(plain).toString("utf8"), mail.body.replace(/\n/g, "\r\n"));
  assert.deepEqual(new Uint8Array(content(pdf)), mail.attachment.bytes);
  assert.ok(text.split("\r\n").every((line) => line.length <= 200));
});

test("refuses extra headers and more than one recipient", () => {
  assert.throws(() => rawMessage({ ...mail, subject: "Hi\r\nBcc: x@example.com" }));
  assert.throws(() => rawMessage({ ...mail, to: "a@example.com, b@example.com" }));
  assert.throws(() => rawMessage({ ...mail, to: "a@example.com\nBcc: b@example.com" }));
});
