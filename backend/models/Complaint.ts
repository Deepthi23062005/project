import mongoose, { Schema, type InferSchemaType } from "mongoose";

const historySchema = new Schema(
  {
    status: { type: String, required: true },
    at: { type: Date, required: true, default: Date.now },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 1000 },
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
    status: {
      type: String,
      enum: ["Submitted", "Assigned", "In Progress", "Awaiting Verification", "Verified", "Reopened", "Closed"],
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
