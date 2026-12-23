const router = require("express").Router();
const c = require("../controllers/actionRoomController");
const { protect } = require("../middleware/authMiddleware");
const { z, id, text, date, validate, validId } = require("../middleware/validation");
const description = z.string().max(4000).optional(),
  priority = z.enum(["low", "medium", "high"]).default("medium");
router.use(protect);
router.post(
  "/create",
  validate(
    z
      .object({
        title: text,
        description,
        participants: z.array(id).max(50).default([]),
        startTime: date,
        endTime: date.optional(),
        priorityLevel: z.enum(["low", "medium", "high", "critical"]).default("medium"),
      })
      .strict()
      .refine((v) => !v.endTime || new Date(v.endTime) > new Date(v.startTime), "Invalid time interval"),
  ),
  c.createActionRoom,
);
router.get("/all", c.getActionRooms);
router.get("/:id", validId, c.getRoomDetails);
router.post(
  "/task",
  validate(
    z
      .object({
        actionRoomId: id,
        assignedTo: id,
        title: text,
        description,
        deadline: date.optional(),
        priority,
      })
      .strict(),
  ),
  c.assignActionTask,
);
router.post(
  "/decision",
  validate(
    z
      .object({ actionRoomId: id, decisionText: z.string().trim().min(1).max(4000), impactLevel: priority })
      .strict(),
  ),
  c.recordDecision,
);
const flow = require("../services/collaborationWorkflows").workflows(
  require("../models/ActionRoom"),
  require("../models/ActionTask"),
  "createdBy",
  "actionRoomId",
  "Action Room",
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

module.exports = router;
