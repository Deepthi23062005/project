import mongoose, { Schema, type InferSchemaType } from "mongoose";

const assetSchema = new Schema(
  {
    assetId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, trim: true, maxlength: 50 },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    registrationDate: { type: Date, required: true, default: Date.now },
    installationDate: { type: Date },
    coordinates: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 },
    },
    condition: { type: String, enum: ["Good", "Needs Attention", "Damaged", "Out of Service"], default: "Good" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type IAsset = InferSchemaType<typeof assetSchema>;
export default mongoose.model("Asset", assetSchema);
