const Meeting = require("../models/Meeting");
const MeetingTask = require("../models/MeetingTask");
const User = require("../models/User");
const { sendNotification } = require("../services/notificationService");
exports.createMeeting = async (req, res, next) => {
  try {
    const participants = [...new Set([...req.body.participants, req.user.id])];
    if ((await User.countDocuments({ _id: { $in: participants } })) !== participants.length)
      return res.status(400).json({ success: false, message: "Unknown participant" });
    const data = await Meeting.create({ ...req.body, organizer: req.user.id, participants });
    for (const id of participants)
      if (id !== req.user.id) await sendNotification(id, "Meeting invitation: " + data.title);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
exports.getMeetings = async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await Meeting.find({ $or: [{ organizer: req.user.id }, { participants: req.user.id }] })
        .sort({ startTime: 1 })
        .limit(100),
    });
  } catch (error) {
    next(error);
  }
};
exports.assignTask = async (req, res, next) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.body.meetingId, organizer: req.user.id });
    if (!meeting) return res.status(404).json({ success: false, message: "Owned meeting not found" });
    if (!meeting.participants.some((p) => String(p) === req.body.assignedTo))
      return res.status(400).json({ success: false, message: "Assignee must be a participant" });
    const data = await MeetingTask.create(req.body);
    await sendNotification(data.assignedTo, "Meeting task assigned: " + data.title);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.details = async (req, res, next) => {
  try {
    const meeting = await Meeting.findOne({
      _id: req.params.id,
      $or: [{ organizer: req.user.id }, { participants: req.user.id }],
    }).populate("participants", "name");
    if (!meeting) return res.status(404).json({ success: false, message: "Meeting not found" });
    const tasks = await MeetingTask.find({ meetingId: meeting.id })
      .sort({ _id: -1 })
      .limit(100)
      .populate("assignedTo", "name");
    res.json({ success: true, data: { meeting, tasks } });
  } catch (error) {
    next(error);
  }
};
