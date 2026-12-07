// ------------------------------------------------------------
// models/User.ts
// A "model" describes what a User looks like in the database.
// Mongoose will create a collection called "users" in MongoDB.
// ------------------------------------------------------------

import mongoose, { Schema } from "mongoose";

// 1. A TypeScript interface: the shape of a user in our code
export interface IUser {
  name: string;
  email: string;
  dept: string;
  password: string; // this is the HASH, never the real password
  role: "citizen" | "worker" | "officer" | "admin";
  departmentId?: mongoose.Types.ObjectId;
  jurisdiction?: string;
  isDemoAccount: boolean;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// 2. A Mongoose schema: the rules for a user in the database
//    <IUser> links the two, so TypeScript knows what fields a user has
const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true, // two users cannot have the same email
      lowercase: true, // "Ravi@Mail.com" is saved as "ravi@mail.com"
      trim: true,
    },
    dept: {            // ← NEW
      type: String,
      required: true,  // signup fails if dept is empty
      trim: true,      // "  CSE " is saved as "CSE"
      uppercase: true, // "cse" is saved as "CSE"
    },
    role: {
      type: String,
      enum: ["citizen", "worker", "officer", "admin"],
      default: "citizen",
      required: true,
    },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    jurisdiction: { type: String, trim: true, maxlength: 120 },
    isDemoAccount: { type: Boolean, default: false, required: true },
    active: { type: Boolean, default: true, required: true },
    password: {
      type: String,
      required: true,
      // NOTE: we never save the real password.
      // We save a "hash" (scrambled version) made by Bun.password.
    },
  },
  {
    timestamps: true, // automatically adds createdAt and updatedAt
  }
);

// 3. The model: what we use to find, create and update users
const User = mongoose.model<IUser>("User", userSchema);

export default User;
