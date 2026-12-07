import { departmentCategoryGroup } from "../../shared/departmentCategories";

type DepartmentMatchCandidate = {
  _id: { toString(): string };
  name: string;
  authorityName: string;
  state: string;
  district: string;
  cityTaluk: string;
  jurisdiction: string;
  categories: string[];
  officialWebsite?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  contactVerifiedAt?: Date | null;
};

function containsLocationPart(location: string, value: string): boolean {
  const normalizedLocation = location.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const normalizedValue = value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return Boolean(normalizedValue) && ` ${normalizedLocation} `.includes(` ${normalizedValue} `);
}

export function locationMatchesJurisdiction(location: string, jurisdiction: string): boolean {
  return containsLocationPart(location, jurisdiction);
}

export function matchDepartments(
  category: string,
  location: string,
  departments: DepartmentMatchCandidate[]
) {
  const normalizedCategory = departmentCategoryGroup(category);
  return departments
    .filter((department) => {
      const localMatch = containsLocationPart(location, department.cityTaluk) ||
        containsLocationPart(location, department.district);
      return department.categories.some((item) => departmentCategoryGroup(item) === normalizedCategory) &&
        localMatch;
    })
    .sort((left, right) => {
      const leftCity = containsLocationPart(location, left.cityTaluk) ? 1 : 0;
      const rightCity = containsLocationPart(location, right.cityTaluk) ? 1 : 0;
      return rightCity - leftCity || left.name.localeCompare(right.name);
    })
    .map((department) => {
      const locality = containsLocationPart(location, department.cityTaluk)
        ? department.cityTaluk
        : department.district;
      return {
        department,
        reason: `The complaint category "${category}" is listed for this department, and the location matches the configured ${locality === department.cityTaluk ? "city/taluk" : "district"} ${locality}. This directory record is scoped to ${department.district}, ${department.state}.`,
      };
    });
}
