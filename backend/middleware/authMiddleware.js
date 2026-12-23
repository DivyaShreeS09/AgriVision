const sessions = require("../services/sessionService");
const User = require("../models/User");

const protect = async (req, res, next) => {
  const token = sessions.read(req);

  if (!token) {
    return res.status(401).json({
      message: "Authentication required",
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(503).json({
      message: "Authentication unavailable",
    });
  }

  try {
    const decoded = await sessions.verify(token);

    if (!decoded.id) {
      return res.status(401).json({
        message: "Invalid token",
      });
    }

    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return res.status(401).json({
        message: "Account not found",
      });
    }

    if (decoded.version !== (user.tokenVersion || 0)) {
      return res.status(401).json({
        message: "Session expired. Please sign in again.",
      });
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
};

const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Access denied",
      });
    }

    return next();
  };
};

module.exports = { protect, authorize };
