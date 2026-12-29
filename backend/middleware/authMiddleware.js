const sessions = require("../services/sessionService");
const User = require("../models/User");
const { ipKeyGenerator } = require("express-rate-limit");
const { demoIds, demoMay } = require("../services/demo");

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
    const decoded = sessions.decode(token);

    if (!decoded.id) {
      return res.status(401).json({
        message: "Invalid token",
      });
    }

    // Both reads must pass; running them together halves the wait on every signed-in request.
    const [user] = await Promise.all([User.findById(decoded.id).select("-password"), sessions.verify(token)]);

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

    if (decoded.demo) {
      if (!demoIds().includes(user.id)) return res.status(401).json({ message: "The demo has ended" });
      if (!demoMay(req))
        return res.status(403).json({
          success: false,
          code: "DEMO_READ_ONLY",
          message: "The demo is read-only. Create an account to save your own records.",
        });
      req.demo = true;
    }
    req.user = user;
    return next();
  } catch (error) {
    // A lost database says nothing about the session, so nobody is signed out. Access is still refused.
    if (/^Mongo/.test(error?.name))
      return res.status(503).json({ message: "Your records cannot be reached right now. Try again in a minute." });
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

/** Farmers often share one connection, so signed-in budgets follow the account. Demo visitors share one account, so theirs follow the visitor. */
const accountKey = (req) => (req.demo ? "demo:" + ipKeyGenerator(req.ip) : req.user.id);

module.exports = { protect, authorize, accountKey };
