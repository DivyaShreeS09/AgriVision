const express = require("express");
const { rateLimit } = require("express-rate-limit");

const router = express.Router();

const { protect } = require("../middleware/authMiddleware");

const { registerUser, loginUser, getMe, startDemo } = require("../controllers/userController");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: "Too many login attempts. Try again later.",
  },
});

const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many registration attempts. Try again later.",
  },
});

router.post("/register", registrationLimiter, registerUser);
router.post("/login", loginLimiter, loginUser);
router.post(
  "/demo",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Try again later." },
  }),
  startDemo,
);
router.get("/me", protect, getMe);

const account = require("../controllers/accountController");

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

router.patch("/profile", protect, account.updateProfile);

router.patch("/password", protect, passwordLimiter, account.changePassword);

router.patch("/preferences", protect, account.updatePreferences);

router.post("/logout-all", protect, account.logoutAll);

const recovery = require("../controllers/recoveryController");

const recoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Try again later.",
  },
});

const tokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

router.post("/resend-verification", protect, recoveryLimiter, recovery.resendVerification);

router.post("/verify-email", tokenLimiter, recovery.verifyEmail);

router.post("/forgot-password", recoveryLimiter, recovery.forgotPassword);

router.post("/reset-password", tokenLimiter, recovery.resetPassword);

router.post("/logout", async (req, res) => {
  const sessions = require("../services/sessionService");
  const token = sessions.read(req);
  await sessions.revoke(token);
  if (token) require("../services/realtime").disconnectSession(req.io, token);
  sessions.clear(res);
  res.json({ success: true });
});
module.exports = router;
