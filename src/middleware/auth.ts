
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export const authenticate = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    // Get the authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Access denied. Please log in.",
      });
    }

    // Extract the token
    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        message: "Authentication token is missing.",
      });
    }

    // Check that our secret key exists
    const jwtSecret = process.env.JWT_SECRET;

    if (!jwtSecret) {
      return res.status(500).json({
        message: "Authentication configuration error.",
      });
    }

    // Verify the token
    const decoded = jwt.verify(token, jwtSecret);

    if (
      typeof decoded === "string" ||
      typeof decoded.userId !== "string" ||
      !["creator", "eventee"].includes(decoded.role as string)
    ) {
      return res.status(401).json({
        message: "Invalid authentication token.",
      });
    }

    // Store the verified user information for later middleware/routes
    res.locals.user = {
      userId: decoded.userId,
      role: decoded.role,
    };

    // Allow the request to continue
    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token. Please log in again.",
    });
  }
};


export const authorize = (...allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.user as
      | { userId: string; role: string }
      | undefined;

    if (!user || !allowedRoles.includes(user.role)) {
      return res.status(403).json({
        message: "Access forbidden. You do not have permission.",
      });
    }

    next();
  };
};

