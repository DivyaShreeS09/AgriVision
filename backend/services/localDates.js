const indianCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const indianDate = (instant = new Date()) => indianCalendar.format(instant);

module.exports = { indianDate };
