import dns from "node:dns";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

import express from "express";
import dotenv from "dotenv";
import connectDB from "./config/db";
import authRoutes from "./routes/authRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import applicationRoutes from "./routes/applicationRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";

dotenv.config();

const app = express();
console.log("Auth routes:", typeof authRoutes);
console.log("Event routes:", typeof eventRoutes);
console.log("Application routes:", typeof applicationRoutes);
console.log("Payment routes:", typeof paymentRoutes);

const PORT = 3000;

// Allow the server to receiv JSON data
app.use(express.json());

// Connect authentication routes
app.use("/auth", authRoutes);
app.use("/events", eventRoutes);
app.use("/applications", applicationRoutes);
app.use("/payments", paymentRoutes);

app.get("/", (req, res) => {
  res.send("Welcome to Eventful!");
});

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Eventful server is running on port ${PORT}`);
  });
};

startServer();
