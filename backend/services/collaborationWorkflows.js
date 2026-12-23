const User = require("../models/User");
const { sendNotification } = require("./notificationService");

const nextStatus = { "in-progress": "pending", completed: "in-progress" };
function workflows(Parent, Task, owner, foreignKey, label) {
  return {
    participants: async (req, res, next) => {
      try {
        const desired = [...new Set([req.user.id, ...req.body.participants.map((id) => id.toLowerCase())])];
        if (desired.length > 50 || (await User.countDocuments({ _id: { $in: desired } })) !== desired.length)
          return res.status(400).json({ success: false, message: "Unknown participant or too many members" });
        const previous = await Parent.findOneAndUpdate(
          { _id: req.params.id, [owner]: req.user.id },
          { $set: { participants: desired } },
          { runValidators: true },
        );
        if (!previous) return res.status(404).json({ success: false, message: "Owned event not found" });
        const prior = new Set(previous.participants.map(String));
        for (const id of desired)
          if (!prior.has(id))
            await sendNotification(id, "You were invited to " + label + ": " + previous.title);
        for (const id of prior)
          if (!desired.includes(id)) req.io?.in("account:" + id).socketsLeave("action:" + req.params.id);
        res.json({ success: true });
      } catch (err) {
        next(err);
      }
    },
    taskStatus: async (req, res, next) => {
      try {
        const parent = await Parent.findOne({
          _id: req.params.id,
          $or: [{ [owner]: req.user.id }, { participants: req.user.id }],
        });
        if (!parent) return res.status(404).json({ success: false, message: "Event not found" });
        const updated = await Task.findOneAndUpdate(
          {
            _id: req.params.taskId,
            [foreignKey]: parent.id,
            assignedTo: req.user.id,
            status: nextStatus[req.body.status],
          },
          { $set: { status: req.body.status } },
          { returnDocument: "after" },
        );
        if (!updated)
          return res
            .status(409)
            .json({ success: false, message: "Only the assignee may advance a task in order" });
        if (String(parent[owner]) !== req.user.id)
          await sendNotification(parent[owner], "Task " + req.body.status + ": " + updated.title);
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },
  };
}
module.exports = { workflows };
