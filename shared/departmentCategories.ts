export const governmentDepartmentCategories = [
  "Solid Waste Management",
  "Electrical / Streetlight Maintenance",
  "Municipal Engineering / Roads",
  "Water Supply",
  "Drainage / Sewerage",
  "Public Health and Sanitation",
  "Parks and Horticulture",
] as const;

const categoryGroups: Record<string, string> = Object.fromEntries(
  governmentDepartmentCategories.map((category) => [category.toLocaleLowerCase(), category])
);

for (const [category, group] of [
  ["garbage overflow", "Solid Waste Management"],
  ["waste collection", "Solid Waste Management"],
  ["streetlight", "Electrical / Streetlight Maintenance"],
  ["streetlight maintenance", "Electrical / Streetlight Maintenance"],
  ["pothole / damaged road", "Municipal Engineering / Roads"],
  ["roads", "Municipal Engineering / Roads"],
  ["water leakage", "Water Supply"],
  ["public tap", "Water Supply"],
  ["blocked drainage", "Drainage / Sewerage"],
  ["drainage", "Drainage / Sewerage"],
  ["sewerage", "Drainage / Sewerage"],
  ["public sanitation", "Public Health and Sanitation"],
  ["park maintenance", "Parks and Horticulture"],
]) {
  categoryGroups[category] = group;
}

export function departmentCategoryGroup(category: string): string {
  const normalized = category.trim().toLocaleLowerCase();
  return categoryGroups[normalized] ?? normalized;
}
