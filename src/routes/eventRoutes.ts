import { Router } from "express";
import Event from "../models/Event.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.post(
  "/",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const {
        title,
        description,
        location,
        date,
        ticketPrice,
        capacity,
      } = req.body;

      if (
        !title ||
        !description ||
        !location ||
        !date ||
        ticketPrice === undefined ||
        capacity === undefined
      ) {
        return res.status(400).json({
          message: "All event fields are required.",
        });
      }

      const event = await Event.create({
        title,
        description,
        location,
        date,
        ticketPrice,
        capacity,
        createdBy: res.locals.user.userId,
      });

      return res.status(201).json({
        message: "Event created successfully!",
        event,
      });
    } catch (error) {
      console.error("Event creation error:", error);

      return res.status(500).json({
        message: "Something went wrong while creating the event.",
      });
    }
  }
);

router.get("/", async (req, res) => {
  try {
    const events = await Event.find()
      .populate("createdBy", "name email")
      .sort({ date: 1 });

    return res.status(200).json({
      message: "Events retrieved successfully!",
      count: events.length,
      events,
    });
  } catch (error) {
    console.error("Get events error:", error);

    return res.status(500).json({
      message: "Something went wrong while retrieving events.",
    });
  }
});

router.get(
  "/my-events",
  authenticate,
  authorize("creator"),
  async (req, res) => {
    try {
      const events = await Event.find({
        createdBy: res.locals.user.userId,
      }).sort({ date: 1 });

      return res.status(200).json({
        message: "Your events retrieved successfully!",
        count: events.length,
        events,
      });
    } catch (error) {
      console.error("Get creator events error:", error);

      return res.status(500).json({
        message: "Something went wrong while retrieving your events.",
      });
    }
  }
);

export default router;