// Ten known-good and known-bad samples for scripts/page-check.mjs.
// The plan's rule: the checker must get all ten right before it is trusted.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { checkPage, jaccard, shingles, normalizeRoute } from "../../scripts/page-check.mjs";

const page = (body: string, title = "Water Softener Install in Beaumont, CA", head = "") =>
  `<!doctype html><html><head><title>${title}</title>${head}</head><body><main><h1>Heading</h1>${body}</main></body></html>`;

const rules = (html: string) => checkPage(html).issues.map((i: { level: string; rule: string }) => `${i.level}:${i.rule}`);

describe("page-check samples", () => {
  it("1. good page passes clean", () => {
    expect(rules(page("<p>Book a complimentary water test. Call (833) 422-7765.</p>"))).toEqual([]);
  });

  it("2. 'free water test' fails", () => {
    expect(rules(page("<p>Get a free water test today.</p>"))).toContain("FAIL:free-water-test");
  });

  it("3. 'free in-home water test' fails", () => {
    expect(rules(page("<p>Schedule your free in-home water test.</p>"))).toContain("FAIL:free-water-test");
  });

  it("4. 'the test is free' fails", () => {
    expect(rules(page("<p>The test is free and takes 30 minutes.</p>"))).toContain("FAIL:free-water-test");
  });

  it("5. 'free' not about the test passes (feel free, salt-free)", () => {
    expect(rules(page("<p>Feel free to call. We also install salt-free conditioners.</p>"))).toEqual([]);
  });

  it("6. another phone number fails, tel: links included", () => {
    expect(rules(page('<p>Call <a href="tel:+19515210882">us</a></p>'))).toContain("FAIL:wrong-phone");
    expect(rules(page("<p>Text 951-499-5136</p>"))).toContain("FAIL:wrong-phone");
  });

  it("7. the 833 number next to an address is not a false alarm", () => {
    expect(rules(page("<p><span>(833) 422-7765</span><span>790 Beaumont Ave</span></p>"))).toEqual([]);
  });

  it("8. health or contaminant words warn", () => {
    expect(rules(page("<p>Arsenic levels can cause cancer.</p>"))).toContain("WARN:health-or-contaminant-words");
  });

  it("9. long title and missing h1 warn", () => {
    const html = `<html><head><title>${"x".repeat(61)}</title></head><body><main><p>ok</p></main></body></html>`;
    const r = rules(html);
    expect(r).toContain("WARN:title-too-long");
    expect(r).toContain("WARN:h1-count");
  });

  it("10. a city-swap copy scores as a near copy, a different page does not", () => {
    const body = (city: string) =>
      `Hard water in ${city} leaves spots on glass and scale in water heaters. Our team installs and services softeners and whole home filters across the area, and every visit starts with a complimentary water test so you see your own numbers before choosing anything. We service most brands, including systems another company installed.`;
    const a = shingles(body("Beaumont"));
    const b = shingles(body("Roseville"));
    const c = shingles("Salt keeps a softener working. Check the brine tank monthly and add salt when it is a quarter full. Bridges can form when salt clumps, so push gently with a broom handle.");
    expect(jaccard(a, b)).toBeGreaterThan(0.8);
    expect(jaccard(a, c)).toBeLessThan(0.1);
  });

  it("links are normalized to site routes", () => {
    expect(normalizeRoute("https://www.selectsourcewater.com/service-areas/beaumont-ca")).toBe("/service-areas/beaumont-ca/");
    expect(normalizeRoute("tel:8334227765")).toBeNull();
    expect(normalizeRoute("https://example.com/x")).toBeNull();
  });
});
