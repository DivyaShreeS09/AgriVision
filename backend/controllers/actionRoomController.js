const ActionRoom = require("../models/ActionRoom");
const ActionTask = require("../models/ActionTask");
const ActionDecision = require("../models/ActionDecision");
const User = require("../models/User");
const { sendNotification } = require("../services/notificationService");
const membership = (user) => ({ $or: [{ createdBy: user }, { participants: user }] });
exports.createActionRoom = async (req, res, next) => {
  try {
    const participants = [...new Set([...(req.body.participants || []), req.user.id])];
    if ((await User.countDocuments({ _id: { $in: participants } })) !== participants.length)
      return res.status(400).json({ success: false, message: "Unknown participant" });
    const data = await ActionRoom.create({ ...req.body, createdBy: req.user.id, participants });
    for (const p of participants)
      if (p !== req.user.id) await sendNotification(p, "You were invited to Action Room: " + data.title);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
exports.getActionRooms = async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await ActionRoom.find(membership(req.user.id))
        .populate("createdBy", "name role")
        .sort({ _id: -1 })
        .limit(100),
    });
  } catch (error) {
    next(error);
  }
};
exports.getRoomDetails = async (req, res, next) => {
  try {
    const room = await ActionRoom.findOne({ _id: req.params.id, ...membership(req.user.id) }).populate(
      "participants",
      "name",
    );
    if (!room) return res.status(404).json({ success: false, message: "Action Room not found" });
    const [tasks, decisions] = await Promise.all([
      ActionTask.find({ actionRoomId: room._id }).populate("assignedTo", "name").limit(100),
      ActionDecision.find({ actionRoomId: room._id }).populate("resolvedBy", "name").limit(100),
    ]);
    res.json({ success: true, data: { room, tasks, decisions } });
  } catch (error) {
    next(error);
  }
};
exports.assignActionTask = async (req, res, next) => {
  try {
    const room = await ActionRoom.findOne({
      _id: req.body.actionRoomId,
      createdBy: req.user.id,
      status: "open",
    });
    if (!room) return res.status(404).json({ success: false, message: "Open owned Action Room not found" });
    if (!room.participants.some((p) => String(p) === req.body.assignedTo))
      return res.status(400).json({ success: false, message: "Assignee must be a participant" });
    const data = await ActionTask.create(req.body);
    await sendNotification(data.assignedTo, "Action task assigned: " + data.title);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
exports.recordDecision = async (req, res, next) => {
  try {
    if (
      !(await ActionRoom.exists({ _id: req.body.actionRoomId, status: "open", ...membership(req.user.id) }))
    )
      return res.status(404).json({ success: false, message: "Open Action Room not found" });
    res
      .status(201)
      .json({ success: true, data: await ActionDecision.create({ ...req.body, resolvedBy: req.user.id }) });
  } catch (error) {
    next(error);
  }
};
