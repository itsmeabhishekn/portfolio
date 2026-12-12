import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkFit } from "../src/core/fit-rules.ts";

const profile = { exp_min: 3 };
const reasons = (title: string, description = "", expMax: number | null = null) =>
  checkFit({ title, description, expMax }, profile)?.reasons ?? [];
const inText = (description: string) => reasons("Node.js Developer", description);

describe("fit rules: women only", () => {
  it("catches posts closed to men", () => {
    for (const text of [
      "Only female candidates can apply.",
      "Female candidates only",
      "This drive is exclusively for women.",
      "Immediate joiners (Women only)",
      "Gender: Female",
      "Looking for female developers only.\nLocation: Bengaluru",
    ]) assert.deepEqual(inText(text), ["women_only"], text);
    assert.deepEqual(reasons("Node.js Developer (Female)"), ["women_only"]);
    assert.deepEqual(reasons("Backend Engineer - Women Returnee Program"), ["women_only"]);
  });

  it("leaves welcoming or neutral wording alone", () => {
    for (const text of [
      "Women candidates are encouraged to apply.",
      "Female candidates preferred.",
      "We hire not only women but everyone.",
      "Women only make up 20% of tech; we want to change that.",
      "Gender: Male/Female",
      "Gender: Female / Male",
      "Equal opportunity for women, men and all genders.",
      "We build a health app for women.",
    ]) assert.deepEqual(inText(text), [], text);
  });
});

describe("fit rules: internships and freshers", () => {
  it("catches internships", () => {
    assert.deepEqual(reasons("Node.js Intern"), ["internship"]);
    assert.deepEqual(reasons("Full Stack Developer - Freshers"), ["internship"]);
    assert.deepEqual(reasons("Graduate Trainee, Backend"), ["internship"]);
    assert.deepEqual(inText("This is a paid 6-month internship in Kochi."), ["internship"]);
    assert.deepEqual(inText("Internship duration: 3 months"), ["internship"]);
  });

  it("does not confuse related words", () => {
    assert.deepEqual(reasons("Internal Tools Engineer"), []);
    assert.deepEqual(reasons("International Payments Engineer"), []);
    assert.deepEqual(reasons("Node.js Developer (Fresher to 5 years)", "", 5), []);
    assert.deepEqual(inText("You will mentor interns and review their code."), []);
    assert.deepEqual(inText("Prior internship experience counts."), []);
  });
});

describe("fit rules: closed posts", () => {
  it("catches posts that say they are closed", () => {
    assert.deepEqual(inText("This position has been filled."), ["outdated"]);
    assert.deepEqual(inText("We are no longer accepting applications."), ["outdated"]);
    assert.deepEqual(reasons("Backend Developer [Closed]"), ["outdated"]);
  });

  it("ignores conditions and other uses of closed", () => {
    for (const text of [
      "Applications are reviewed until the position is filled.",
      "We will notify you once the role is closed.",
      "Monitor closed-loop systems.",
      "The position is filled by promotion in some teams.",
    ]) assert.deepEqual(inText(text), [], text);
  });
});

describe("fit rules: result", () => {
  it("quotes the wording and can carry several reasons", () => {
    const unfit = checkFit({ title: "Node.js Intern", description: "Only female candidates.", expMax: null }, profile);
    assert.deepEqual(unfit?.reasons, ["women_only", "internship"]);
    assert.equal(unfit?.comment, 'Post says: "Only female candidates", "Intern"');
  });
});
