const router = require("express").Router(),
  c = require("../controllers/meetingController");
const { protect } = require("../middleware/authMiddleware");
const { z, id, text, date, validate } = require("../middleware/validation");
router.use(protect);
router.post(
  "/create",
  validate(
    z
      .object({
        title: text,
        description: z.string().max(4000).optional(),
        participants: z.array(id).max(50).default([]),
        startTime: date,
        endTime: date,
        location: z.string().max(500).optional(),
      })
      .strict()
      .refine((v) => new Date(v.endTime) > new Date(v.startTime), "Invalid interval"),
  ),
  c.createMeeting,
);
router.get("/all", c.getMeetings);
router.post(
  "/task",
  validate(
    z
      .object({
        meetingId: id,
        assignedTo: id,
        title: text,
        description: z.string().max(4000).optional(),
        dueDate: date.optional(),
        priority: z.enum(["low", "medium", "high"]).default("medium"),
      })
      .strict(),
  ),
  c.assignTask,
);
const flow = require("../services/collaborationWorkflows").workflows(
  require("../models/Meeting"),
  require("../models/MeetingTask"),
  "organizer",
  "meetingId",
  "meeting",
);
const ids = validate(z.object({ id, taskId: id }).strict(), "params");
router.patch(
  "/:id/participants",
  validate(z.object({ id }).strict(), "params"),
  validate(z.object({ participants: z.array(id).max(49) }).strict()),
  flow.participants,
);
router.patch(
  "/:id/tasks/:taskId",
  ids,
  validate(z.object({ status: z.enum(["in-progress", "completed"]) }).strict()),
  flow.taskStatus,
);
router.get("/:id", validate(z.object({ id }).strict(), "params"), c.details);
module.exports = router;
