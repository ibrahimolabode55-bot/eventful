import { Router } from "express";
import Application from "../models/Application.js";
import Event from "../models/Event.js";
import { authenticate, authorize } from "../middleware/auth.js";
import mongoose from "mongoose";

const router = Router();

router.post(
  "/:eventId",
  authenticate,
  authorize("eventee"),
  async (req, res) => {
    try {
      const eventIdParam = req.params.eventId;

      if (typeof eventIdParam !== "string") {
        return res.status(400).json({
            message: "A valid event ID is required.",
        });
      }

      const eventId = eventIdParam;

      if (!eventId) {
        return res.status(400).json({
          message: "Event ID is required.",
        });
      }

      if (!mongoose.Types.ObjectId.isValid(eventId)) {
        return res.status(400).json({
          message: "Invalid event ID.",
        });
      }

      const event = await Event.findById(eventId);

      if (!event) {
        return res.status(404).json({
          message: "Event not found.",
        });
      }

      const applicantId = res.locals.user.userId;

      const existingApplication = await Application.findOne({
        event: eventId,
        applicant: applicantId,
      });

      if (existingApplication) {
        return res.status(409).json({
          message: "You have already applied for this event.",
        });
      }

      const application = await Application.create({
        event: eventId,
        applicant: applicantId,
      });

      return res.status(201).json({
        message: "Application submitted successfully!",
        application,
      });
    } catch (error) {
      console.error("Application submission error:", error);

      return res.status(500).json({
        message: "Something went wrong while submitting your application.",
      });
    }
  }
);

router.get(
  "/my-applications",
  authenticate,
  authorize("eventee"),
  async (req, res) => {
    try {
      const applications = await Application.find({
        applicant: res.locals.user.userId,
      })
        .populate("event")
        .sort({ createdAt: -1 });

      return res.status(200).json({
        message: "Your applications retrieved successfully!",
        count: applications.length,
        applications,
      });
    } catch (error) {
      console.error("Get applications error:", error);

      return res.status(500).json({
        message: "Something went wrong while retrieving your applications.",
      });
    }
  }
);

router.get(
  "/:eventId/applicants",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const eventIdParam = req.params.eventId;

      if (typeof eventIdParam !== "string") {
        return res.status(400).json({
          message: "A valid event ID is required.",
        });
      }

      const eventId = eventIdParam;

      if (!mongoose.Types.ObjectId.isValid(eventId)) {
        return res.status(400).json({
          message: "Invalid event ID.",
        });
      }

      // Check that this event belongs to the logged-in creator.
      const event = await Event.findOne({
        _id: eventId,
        createdBy: res.locals.user.userId,
      });

      if (!event) {
        return res.status(404).json({
          message: "Event not found or you do not own this event.",
        });
      }

      // Retrieve everyone who applied for this event.
      const applications = await Application.find({
        event: eventId,
      })
        .populate("applicant", "name email")
        .sort({ createdAt: -1 });

      return res.status(200).json({
        message: "Event applicants retrieved successfully!",
        event: event.title,
        count: applications.length,
        applications,
      });
    } catch (error) {
      console.error("Get event applicants error:", error);

      return res.status(500).json({
        message: "Something went wrong while retrieving applicants.",
      });
    }
  }
);


router.patch(
  "/:applicationId/status",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const applicationIdParam = req.params.applicationId;

      if (typeof applicationIdParam !== "string") {
        return res.status(400).json({
          message: "A valid application ID is required.",
        });
      }

      const applicationId = applicationIdParam;

      if (!mongoose.Types.ObjectId.isValid(applicationId)) {
        return res.status(400).json({
          message: "Invalid application ID.",
        });
      }

      const { status } = req.body;

      if (!["approved", "rejected"].includes(status)) {
        return res.status(400).json({
          message: "Status must be approved or rejected.",
        });
      }

      const application = await Application.findById(applicationId);

      if (!application) {
        return res.status(404).json({
          message: "Application not found.",
        });
      }

      const event = await Event.findOne({
        _id: application.event,
        createdBy: res.locals.user.userId,
      });

      if (!event) {
        return res.status(403).json({
          message: "You are not allowed to manage this application.",
        });
      }

      if (application.status !== "pending") {
        return res.status(400).json({
          message: "This application has already been reviewed.",
        });
      }

      application.status = status;
      await application.save();

      return res.status(200).json({
        message: `Application ${status} successfully!`,
        application,
      });
    } catch (error) {
      console.error("Update application status error:", error);

      return res.status(500).json({
        message: "Something went wrong while updating the application.",
      });
    }
  }
);


export default router;