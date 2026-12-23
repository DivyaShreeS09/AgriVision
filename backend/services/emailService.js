const nodemailer = require("nodemailer");

function createTransport() {
  const mode = process.env.EMAIL_MODE || "smtp";

  if (mode === "mailpit") {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Mailpit is restricted to development");
    }

    return nodemailer.createTransport({
      host: "127.0.0.1",
      port: 1025,
      secure: false,
      ignoreTLS: true,
      connectionTimeout: 5000,
      socketTimeout: 10000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }

  if (mode !== "smtp") {
    throw new Error("Unsupported email mode");
  }

  const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"];

  if (required.some((key) => !process.env[key])) {
    throw new Error("SMTP configuration incomplete");
  }

  const port = Number(process.env.SMTP_PORT || 587);

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

async function sendEmail(to, subject, html, options = {}) {
  if (process.env.EMAIL_ENABLED !== "true") {
    return {
      sent: false,
      reason: "Email disabled",
    };
  }

  try {
    const transporter = createTransport();

    const info = await transporter.sendMail({
      from:
        process.env.EMAIL_MODE === "mailpit"
          ? "AgriVision <no-reply@agrisphere.test>"
          : process.env.SMTP_FROM,
      to,
      subject,
      html,
      messageId: options.messageId,
    });

    return {
      sent: info.accepted.length > 0,
      messageId: info.messageId,
    };
  } catch {
    console.error("Email delivery failed");

    return {
      sent: false,
      reason: "Delivery failed",
    };
  }
}

function getRegistrationTemplate() {
  return "<h1>Welcome to AgriVision</h1><p>Your account has been created.</p>";
}

module.exports = {
  sendEmail,
  getRegistrationTemplate,
};
