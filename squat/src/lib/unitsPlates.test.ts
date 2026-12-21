import { describe, expect, it } from "vitest";
import { platesPerSide, PLATES } from "@/lib/plates";
import {
  formatWeight,
  formatWeightDelta,
  fromDisplay,
  loadableKg,
  toDisplay,
} from "@/lib/units";

describe("unit conversion", () => {
  it("round-trips common lb loads without drift", () => {
    for (const lb of [45, 95, 135, 185, 225, 315, 405, 2.5, 47.5]) {
      expect(toDisplay(fromDisplay(lb, "lb"), "lb")).toBe(lb);
    }
  });

  it("keeps kg as typed, to 2 decimals", () => {
    expect(fromDisplay(82.5, "kg")).toBe(82.5);
    expect(fromDisplay(61.2349, "kg")).toBe(61.23);
    expect(toDisplay(100, "kg")).toBe(100);
  });

  it("formats in the chosen unit", () => {
    expect(formatWeight(100, "kg")).toBe("100 kg");
    expect(formatWeight(100, "lb")).toBe("220.5 lb");
    expect(formatWeightDelta(2.5, "kg")).toBe("+2.5 kg");
    expect(formatWeightDelta(-2.268, "lb")).toBe("-5 lb");
  });
});

describe("platesPerSide", () => {
  it("loads kg plates heaviest first", () => {
    expect(platesPerSide(100, 20, PLATES.kg)).toEqual({ perSide: [25, 15], leftOver: 0 });
    expect(platesPerSide(142.5, 20, PLATES.kg)).toEqual({
      perSide: [25, 25, 10, 1.25],
      leftOver: 0,
    });
  });

  it("loads lb plates", () => {
    expect(platesPerSide(225, 45, PLATES.lb)).toEqual({ perSide: [45, 45], leftOver: 0 });
    expect(platesPerSide(185, 45, PLATES.lb)).toEqual({ perSide: [45, 25], leftOver: 0 });
  });

  it("says what cannot be made with standard plates", () => {
    expect(platesPerSide(101, 20, PLATES.kg)).toEqual({ perSide: [25, 15], leftOver: 1 });
  });

  it("handles the empty bar and less", () => {
    expect(platesPerSide(20, 20, PLATES.kg)).toEqual({ perSide: [], leftOver: 0 });
    expect(platesPerSide(15, 20, PLATES.kg)).toBeNull();
  });
});

describe("loadableKg", () => {
  it("turns a kg plan into a weight that loads in pounds", () => {
    expect(toDisplay(loadableKg(80, "lb"), "lb")).toBe(175);
    expect(toDisplay(loadableKg(100, "lb"), "lb")).toBe(220);
  });

  it("keeps weights typed in pounds, 2.5 lb steps included", () => {
    for (const lb of [135, 137.5, 225, 47.5]) {
      const kg = fromDisplay(lb, "lb");
      expect(loadableKg(kg, "lb")).toBe(kg);
    }
  });

  it("leaves kg alone", () => {
    expect(loadableKg(81.25, "kg")).toBe(81.25);
  });
});
