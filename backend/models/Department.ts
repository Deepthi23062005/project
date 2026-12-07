import mongoose, { Schema, type InferSchemaType } from "mongoose";

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    authorityName: { type: String, required: true, trim: true, maxlength: 160 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    district: { type: String, required: true, trim: true, maxlength: 100 },
    cityTaluk: { type: String, required: true, trim: true, maxlength: 100 },
    jurisdiction: { type: String, required: true, trim: true, maxlength: 300 },
    categories: { type: [String], required: true, validate: [(items: string[]) => items.length > 0, "At least one category is required."] },
    officialWebsite: { type: String, trim: true, maxlength: 300 },
    contactPhone: { type: String, trim: true, maxlength: 30 },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
    contactVerifiedAt: Date,
    contactVerifiedBy: { type: Schema.Types.ObjectId, ref: "User" },
    contactVerificationEvidence: { type: String, trim: true, maxlength: 500 },
    jurisdictionVerifiedAt: Date,
    jurisdictionVerifiedBy: { type: Schema.Types.ObjectId, ref: "User" },
    jurisdictionVerificationEvidence: { type: String, trim: true, maxlength: 500 },
    authorizedOfficers: [{ type: Schema.Types.ObjectId, ref: "User" }],
    isDemonstration: { type: Boolean, default: false, required: true },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true }
);

export type IDepartment = InferSchemaType<typeof departmentSchema>;
export default mongoose.model("Department", departmentSchema);
