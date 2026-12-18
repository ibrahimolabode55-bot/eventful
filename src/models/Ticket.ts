import mongoose, { Schema, Document } from "mongoose";

export interface ITicket extends Document {
  event: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  amount: number;
  paymentStatus: "pending" | "successful" | "failed";
  paymentReference: string;
  qrCode?: string;
  ticketCode?: string;
  checkedIn: boolean;
  checkedInAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const ticketSchema = new Schema<ITicket>(
  {
    event: {
      type: Schema.Types.ObjectId,
      ref: "Event",
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "successful", "failed"],
      default: "pending",
    },
    paymentReference: {
      type: String,
      required: true,
      unique: true,
    },
    qrCode: {
      type: String,
    },

    ticketCode: {
      type: String,
      unique: true,
      sparse: true,
    },
    checkedIn: {
      type: Boolean,
      default: false,
    },
    checkedInAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

const Ticket = mongoose.model<ITicket>("Ticket", ticketSchema);

export default Ticket;