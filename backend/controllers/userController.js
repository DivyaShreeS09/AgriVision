const { sendVerification } = require("./recoveryController");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const { issue, read, verify } = require("../services/sessionService");
const { demoIds } = require("../services/demo");

const { registerSchema, loginSchema } = require("../validators/authValidator");

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    district: user.district,
    isVerified: user.isVerified,
    notificationPreferences: user.notificationPreferences,
  };
}

function validationError(res, parsed) {
  return res.status(400).json({
    success: false,
    message: "Invalid input",
    errors: parsed.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  });
}

exports.registerUser = async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return validationError(res, parsed);
  }

  try {
    const { name, email, password, role } = parsed.data;

    const existingUser = await User.exists({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Unable to register with this email",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
      isVerified: false,
    });

    await sendVerification(user).catch(() => {
      console.error("Verification email processing failed");
    });

    issue(res, user);
    return res.status(201).json({
      success: true,
      user: publicUser(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Unable to register with this email",
      });
    }

    return next(error);
  }
};

exports.loginUser = async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return validationError(res, parsed);
  }

  try {
    const { email, password } = parsed.data;

    const user = await User.findOne({ email }).select("+password");

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    issue(res, user);
    return res.json({
      success: true,
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

exports.getMe = async (req, res) => {
  return res.json({
    success: true,
    data: { ...publicUser(req.user), ...(req.demo ? { demo: true, email: "", phone: "" } : {}) },
  });
};

/** Opens the read-only demonstration. It never replaces a genuine account's session. */
exports.startDemo = async (req, res, next) => {
  try {
    const user = demoIds().length ? await User.findById(demoIds()[0]) : null;
    if (!user)
      return res.status(503).json({ success: false, message: "The demo is not available right now." });
    const token = read(req),
      claims = token && (await verify(token).catch(() => null)),
      owner = claims && !claims.demo && (await User.findById(claims.id));
    if (owner && (owner.tokenVersion || 0) === claims.version)
      return res.status(409).json({ success: false, message: "You are already signed in." });
    issue(res, user, { demo: true });
    return res.json({ success: true });
  } catch (error) {
    return next(error);
  }
};
