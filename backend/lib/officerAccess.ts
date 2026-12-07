import Department from "../models/Department";
import User from "../models/User";

export async function getActiveOfficerContext(userId: string) {
  const officer = await User.findOne({
    _id: userId,
    role: "officer",
    active: true,
    ...(process.env.NODE_ENV === "production" ? { isDemoAccount: { $ne: true } } : {}),
  })
    .select("_id name departmentId jurisdiction isDemoAccount")
    .lean();
  if (!officer?.departmentId || !officer.jurisdiction) return null;

  const department = await Department.findOne({
    _id: officer.departmentId,
    active: true,
    authorizedOfficers: officer._id,
  }).lean();
  if (
    !department ||
    !department.jurisdictionVerifiedAt ||
    !department.jurisdictionVerificationEvidence?.trim() ||
    ![department.cityTaluk, department.district].some(
      (scope) => scope.toLocaleLowerCase() === officer.jurisdiction?.toLocaleLowerCase()
    )
  ) {
    return null;
  }

  return { officer, department };
}
