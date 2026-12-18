import { Router } from "express";
import mongoose from "mongoose";
import paystack from "../config/paystack.js";
import Event from "../models/Event.js";
import Application from "../models/Application.js";
import Ticket from "../models/Ticket.js";
import { authenticate, authorize } from "../middleware/auth.js";
import User from "../models/User.js";
import QRCode from "qrcode";
import { randomBytes } from "node:crypto";

const router = Router();

router.post(
  "/initialize",
  authenticate,
  authorize("eventee"),
  async (req, res) => {
    try {
      const { eventId } = req.body;

      if (
        typeof eventId !== "string" ||
        !mongoose.Types.ObjectId.isValid(eventId)
      ) {
        return res.status(400).json({
          message: "A valid event ID is required.",
        });
      }

      const event = await Event.findById(eventId);

      if (!event) {
        return res.status(404).json({
          message: "Event not found.",
        });
      }

      const userId = res.locals.user.userId;

      const application = await Application.findOne({
        event: eventId,
        applicant: userId,
        status: "approved",
      });

      if (!application) {
        return res.status(403).json({
          message: "You must have an approved application to purchase a ticket.",
        });
      }

      const existingTicket = await Ticket.findOne({
        event: eventId,
        user: userId,
        paymentStatus: "successful",
      });

      if (existingTicket) {
        return res.status(409).json({
          message: "You already have a ticket for this event.",
        });
      }

      const user = await User.findById(userId);

      if (!user) {
        return res.status(404).json({
          message: "User not found.",
        });
      }

      const paymentReference = `EVT-${new mongoose.Types.ObjectId().toString()}`;

      const ticket = await Ticket.create({
        event: eventId,
        user: userId,
        amount: event.ticketPrice,
        paymentStatus: "pending",
        paymentReference,
      });

      const paymentResponse = await paystack.post(
        "/transaction/initialize",
        {
          email: user.email,
          amount: Math.round(event.ticketPrice * 100),
          reference: paymentReference,
          callback_url: process.env.PAYSTACK_CALLBACK_URL,
          metadata: {
            ticketId: ticket._id.toString(),
            eventId: event._id.toString(),
            userId,
          },
        }
      );

      return res.status(200).json({
        message: "Payment initialized successfully!",
        ticketId: ticket._id,
        authorizationUrl: paymentResponse.data.data.authorization_url,
        reference: paymentReference,
      });
    } catch (error) {
      console.error("Payment initialization error:", error);

      return res.status(500).json({
        message: "Unable to initialize payment.",
      });
    }
  }
);

router.get("/callback", async (req, res) => {
  try {
    const reference = req.query.reference;

    if (typeof reference !== "string") {
      return res.status(400).json({
        message: "Payment reference is missing.",
      });
    }

    const ticket = await Ticket.findOne({
      paymentReference: reference,
    });

    if (!ticket) {
      return res.status(404).json({
        message: "Ticket not found.",
      });
    }

    // Verify the payment directly with Paystack.
    const verificationResponse = await paystack.get(
      `/transaction/verify/${encodeURIComponent(reference)}`
    );

    const paymentData = verificationResponse.data.data;

    const expectedAmount = Math.round(ticket.amount * 100);

    if (
      paymentData.status !== "success" ||
      paymentData.reference !== reference ||
      paymentData.amount !== expectedAmount ||
      paymentData.currency !== "NGN"
    ) {
      return res.status(400).json({
        message: "Payment could not be verified. Ticket remains unpaid.",
      });
    }

    // Generate a ticket code if one does not already exist.
    const ticketCode =
      ticket.ticketCode || randomBytes(16).toString("hex");

    ticket.ticketCode = ticketCode;

    // Generate the QR code if it has not already been generated.
    if (!ticket.qrCode) {
      ticket.qrCode = await QRCode.toDataURL(ticketCode);
    }

    // Save the verified payment and QR code.
    ticket.paymentStatus = "successful";
    await ticket.save();

    return res.status(200).json({
      message: "Payment verified and QR code generated successfully!",
      ticketId: ticket._id,
      paymentStatus: ticket.paymentStatus,
      amount: ticket.amount,
      ticketCode: ticket.ticketCode,
      qrCode: ticket.qrCode,
    });
  } catch (error) {
    console.error("Payment verification error:", error);

    return res.status(500).json({
      message: "Unable to verify payment.",
    });
  }
});


router.post(
  "/check-in",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const { ticketCode } = req.body;

      // Check that a ticket code was supplied.
      if (
        typeof ticketCode !== "string" ||
        ticketCode.trim().length === 0
      ) {
        return res.status(400).json({
          message: "A valid ticket code is required.",
        });
      }

      // Find the ticket using its unique code.
      const ticket = await Ticket.findOne({
        ticketCode: ticketCode.trim(),
      });

      if (!ticket) {
        return res.status(404).json({
          message: "Ticket not found. Access denied.",
        });
      }

      // Only successfully paid tickets can be used.
      if (ticket.paymentStatus !== "successful") {
        return res.status(403).json({
          message: "This ticket has not been paid for. Access denied.",
        });
      }

      // Confirm that this event belongs to the logged-in creator.
      const event = await Event.findOne({
        _id: ticket.event,
        createdBy: res.locals.user.userId,
      });

      if (!event) {
        return res.status(403).json({
          message: "You are not authorized to verify tickets for this event.",
        });
      }

      // Prevent the same ticket from being used twice.
      if (ticket.checkedIn) {
        return res.status(409).json({
          message: "This ticket has already been used.",
          checkedInAt: ticket.checkedInAt,
        });
      }

      // Record the successful check-in.
      ticket.checkedIn = true;
      ticket.checkedInAt = new Date();

      await ticket.save();

      return res.status(200).json({
        message: "Ticket verified successfully. Access granted!",
        ticketCode: ticket.ticketCode,
        event: event.title,
        checkedIn: ticket.checkedIn,
        checkedInAt: ticket.checkedInAt,
      });
    } catch (error) {
      console.error("Ticket check-in error:", error);

      return res.status(500).json({
        message: "Unable to verify ticket.",
      });
    }
  }
);


router.get(
  "/my-tickets",
  authenticate,
  authorize("eventee"),
  async (req, res) => {
    try {
      const userId = res.locals.user.userId;

      // Find all tickets belonging to the logged-in eventee.
      const tickets = await Ticket.find({
        user: userId,
        paymentStatus: "successful",
      })
        .populate("event", "title description location date ticketPrice")
        .sort({ createdAt: -1 });

      return res.status(200).json({
        message: "Your tickets retrieved successfully!",
        count: tickets.length,
        tickets: tickets.map((ticket) => ({
          ticketId: ticket._id,
          ticketCode: ticket.ticketCode,
          event: ticket.event,
          amount: ticket.amount,
          paymentStatus: ticket.paymentStatus,
          qrCode: ticket.qrCode,
          checkedIn: ticket.checkedIn,
          checkedInAt: ticket.checkedInAt,
        })),
      });
    } catch (error) {
      console.error("Retrieve tickets error:", error);

      return res.status(500).json({
        message: "Unable to retrieve your tickets.",
      });
    }
  }
);


router.get(
  "/event/:eventId/payments",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const { eventId } = req.params;

      // Validate the event ID.
      if (
        typeof eventId !== "string" ||
        !mongoose.Types.ObjectId.isValid(eventId)
      ) {
        return res.status(400).json({
          message: "A valid event ID is required.",
        });
      }

      // Confirm that the event belongs to this creator.
      const event = await Event.findOne({
        _id: eventId,
        createdBy: res.locals.user.userId,
      });

      if (!event) {
        return res.status(404).json({
          message: "Event not found or you are not authorized.",
        });
      }

      // Retrieve all ticket payment records for this event.
      const tickets = await Ticket.find({
        event: eventId,
      })
        .populate("user", "name email")
        .sort({ createdAt: -1 });

      // Calculate revenue from successful payments only.
      const successfulTickets = tickets.filter(
        (ticket) => ticket.paymentStatus === "successful"
      );

      const totalRevenue = successfulTickets.reduce(
        (total, ticket) => total + ticket.amount,
        0
      );

      return res.status(200).json({
        message: "Event payment details retrieved successfully!",
        event: {
          id: event._id,
          title: event.title,
        },
        totalTickets: tickets.length,
        successfulPayments: successfulTickets.length,
        pendingPayments: tickets.filter(
          (ticket) => ticket.paymentStatus === "pending"
        ).length,
        failedPayments: tickets.filter(
          (ticket) => ticket.paymentStatus === "failed"
        ).length,
        totalRevenue,
        payments: tickets.map((ticket) => ({
          ticketId: ticket._id,
          buyer: ticket.user,
          amount: ticket.amount,
          paymentReference: ticket.paymentReference,
          paymentStatus: ticket.paymentStatus,
          checkedIn: ticket.checkedIn,
          createdAt: ticket.createdAt,
        })),
      });
    } catch (error) {
      console.error("Retrieve event payments error:", error);

      return res.status(500).json({
        message: "Unable to retrieve event payment details.",
      });
    }
  }
);


router.get(
  "/event/:eventId/analytics",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const { eventId } = req.params;

      if (
        typeof eventId !== "string" ||
        !mongoose.Types.ObjectId.isValid(eventId)
      ) {
        return res.status(400).json({
          message: "A valid event ID is required.",
        });
      }

      const event = await Event.findOne({
        _id: eventId,
        createdBy: res.locals.user.userId,
      });

      if (!event) {
        return res.status(404).json({
          message: "Event not found or you are not authorized.",
        });
      }

      const tickets = await Ticket.find({ event: eventId });

      const successfulTickets = tickets.filter(
        (ticket) => ticket.paymentStatus === "successful"
      );

      const totalRevenue = successfulTickets.reduce(
        (total, ticket) => total + ticket.amount,
        0
      );

      const checkedInTickets = successfulTickets.filter(
        (ticket) => ticket.checkedIn
      );

      return res.status(200).json({
        message: "Event analytics retrieved successfully!",
        event: {
          id: event._id,
          title: event.title,
          capacity: event.capacity,
        },
        analytics: {
          totalTickets: tickets.length,
          ticketsSold: successfulTickets.length,
          totalRevenue,
          attendeesCheckedIn: checkedInTickets.length,
          attendeesNotCheckedIn:
            successfulTickets.length - checkedInTickets.length,
          pendingPayments: tickets.filter(
            (ticket) => ticket.paymentStatus === "pending"
          ).length,
          failedPayments: tickets.filter(
            (ticket) => ticket.paymentStatus === "failed"
          ).length,
        },
      });
    } catch (error) {
      console.error("Event analytics error:", error);

      return res.status(500).json({
        message: "Unable to retrieve event analytics.",
      });
    }
  }
);

export default router;