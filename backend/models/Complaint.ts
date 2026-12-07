import mongoose, { Schema, type InferSchemaType } from "mongoose";

const historySchema = new Schema(
  {
    status: { type: String, required: true },
    at: { type: Date, required: true, default: Date.now },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: true }
);

const departmentRoutingSchema = new Schema(
  {
    suggestedDepartment: { type: Schema.Types.ObjectId, ref: "Department" },
    suggestionReason: { type: String, trim: true, maxlength: 500 },
    suggestedAt: Date,
    suggestionSource: { type: String, enum: ["automatic", "citizen-selected"] },
    assignedDepartment: { type: Schema.Types.ObjectId, ref: "Department" },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User" },
    assignedAt: Date,
    assignedOfficer: { type: Schema.Types.ObjectId, ref: "User" },
    officerAssignedBy: { type: Schema.Types.ObjectId, ref: "User" },
    officerAssignedAt: Date,
    assignmentStatus: {
      type: String,
      enum: ["Not Suggested", "Suggested", "Internally Assigned"],
      default: "Not Suggested",
      required: true,
    },
    departmentResponse: { type: String, trim: true, maxlength: 2000 },
    departmentResponseAt: Date,
    departmentResponseBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false }
);

const officerResponseSchema = new Schema(
  {
    officer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["acknowledgement", "response", "progress"], required: true },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    at: { type: Date, required: true, default: Date.now },
    beforePhotos: [{ type: String }],
    afterPhotos: [{ type: String }],
  },
  { _id: true }
);

const complaintSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    category: { type: String, required: true, trim: true, maxlength: 50 },
    assetCode: { type: String, trim: true, uppercase: true, maxlength: 50 },
    asset: { type: Schema.Types.ObjectId, ref: "Asset" },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    photograph: { type: String, required: true },
    citizen: { type: Schema.Types.ObjectId, ref: "User", required: true },
    supporters: [{ type: Schema.Types.ObjectId, ref: "User" }],
    worker: { type: Schema.Types.ObjectId, ref: "User" },
    departmentRouting: { type: departmentRoutingSchema, default: () => ({}) },
    officerResponses: { type: [officerResponseSchema], default: [] },
    status: {
      type: String,
      enum: ["Submitted", "Assigned", "Acknowledged", "In Progress", "Awaiting Verification", "Verified", "Reopened", "Closed"],
      default: "Submitted",
      required: true,
    },
    priority: { type: String, enum: ["Low", "Medium", "High", "Critical"], default: "Medium" },
    deadline: { type: Date },
    assignedAt: Date,
    assignmentHistory: [
      {
        worker: { type: Schema.Types.ObjectId, ref: "User", required: true },
        at: { type: Date, required: true, default: Date.now },
      },
    ],
    repairNotes: [
      {
        text: { type: String, required: true, trim: true, maxlength: 1000 },
        worker: { type: Schema.Types.ObjectId, ref: "User", required: true },
        at: { type: Date, required: true, default: Date.now },
      },
    ],
    evidencePhotos: [{ type: String }],
    beforeRepairPhotos: [{ type: String }],
    afterRepairPhotos: [{ type: String }],
    failedVerifications: { type: Number, default: 0 },
    reopenReason: { type: String, trim: true, maxlength: 1000 },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true }
);

export type IComplaint = InferSchemaType<typeof complaintSchema>;
export default mongoose.model("Complaint", complaintSchema);
