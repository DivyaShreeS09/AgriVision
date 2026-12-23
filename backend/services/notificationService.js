const User = require("../models/User");
const Notification = require("../models/Notification");
const { sendEmail } = require("./emailService");

async function sendNotification(userId, message, options = {}) {
  const result = {
    inApp: false,
    email: false,
  };

  try {
    const user = await User.findById(userId).select("email isVerified notificationPreferences");

    if (!user) return result;

    const title = options.title || "AgriVision Update";
    const text = String(message).slice(0, 4000);

    await Notification.create({
      recipient: user._id,
      type: options.type || "GENERAL",
      title,
      message: text,
      link: options.link,
    });

    result.inApp = true;

    if (
      process.env.EMAIL_ENABLED === "true" &&
      user.isVerified &&
      user.notificationPreferences?.email !== false &&
      user.email
    ) {
      try {
        const delivery = await sendEmail(
          user.email,
          title,
          "<p>You have a new notification in your AgriVision dashboard.</p>",
        );

        result.email = delivery?.sent === true;
      } catch {
        console.error("Notification email delivery failed");
      }
    }

    return result;
  } catch {
    console.error("Notification processing failed");
    return result;
  }
}

module.exports = { sendNotification };
