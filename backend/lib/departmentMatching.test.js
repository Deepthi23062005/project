import { describe, expect, it } from "bun:test";
import { locationMatchesJurisdiction, matchDepartments } from "./departmentMatching.ts";

const department = (name, cityTaluk, district = "Metro District") => ({
  _id: { toString: () => name },
  name,
  authorityName: "Local Authority",
  state: "Example State",
  district,
  cityTaluk,
  jurisdiction: "Configured service area",
  categories: ["Streetlight"],
});

describe("department jurisdiction matching", () => {
  it("matches an officer jurisdiction as a complete location part, ignoring case and punctuation", () => {
    expect(locationMatchesJurisdiction("Ward 4, North Harbor, Kings District", "kings-district")).toBe(true);
    expect(locationMatchesJurisdiction("Yorkshire, Example State", "York")).toBe(false);
  });

  it("matches category and city, and prefers the most specific configured locality", () => {
    const results = matchDepartments("streetlight", "Main Road, Central City, Metro District", [
      department("District Department", "Outside City"),
      department("City Department", "Central City"),
    ]);

    expect(results.map(({ department: item }) => item.name)).toEqual(["City Department", "District Department"]);
    expect(results[0].reason).toContain("city/taluk Central City");
  });

  it("does not suggest a department based on category or state alone", () => {
    const candidates = [department("Central", "Central City")];

    expect(matchDepartments("Water Leakage", "Central City, Example State", candidates)).toHaveLength(0);
    expect(matchDepartments("Streetlight", "Example State", candidates)).toHaveLength(0);
    expect(matchDepartments("Streetlight", "Yorkshire", [department("York Department", "York")])).toHaveLength(0);
  });

  it("matches the existing complaint categories to the requested department service categories", () => {
    const mappings = [
      ["Garbage Overflow", "Solid Waste Management"],
      ["Streetlight", "Electrical / Streetlight Maintenance"],
      ["Pothole / Damaged Road", "Municipal Engineering / Roads"],
      ["Water Leakage", "Water Supply"],
      ["Blocked Drainage", "Drainage / Sewerage"],
      ["Public Sanitation", "Public Health and Sanitation"],
      ["Park Maintenance", "Parks and Horticulture"],
    ];
    for (const [complaintCategory, departmentCategory] of mappings) {
      const configured = {
        ...department("Configured Department", "Central City"),
        categories: [departmentCategory],
      };
      expect(matchDepartments(complaintCategory, "Central City", [configured])).toHaveLength(1);
    }

    const waterDepartment = {
      ...department("Water Department", "Central City"),
      categories: ["Water Supply"],
    };
    expect(matchDepartments("Public Tap", "Central City", [waterDepartment])).toHaveLength(1);
  });
});
