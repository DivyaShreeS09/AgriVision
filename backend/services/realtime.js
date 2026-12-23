const { createHash } = require("node:crypto");
const User = require("../models/User");
const Auction = require("../models/Auction");
const ActionRoom = require("../models/ActionRoom");
const { read, verify } = require("./sessionService");
const sessionRoom = (token) => "session:" + createHash("sha256").update(token).digest("hex");
function configure(io) {
  io.use(async (socket, next) => {
    try {
      const token = read(socket.request);
      if (!token) throw new Error();
      const claims = await verify(token);
      socket.data.sessionRoom = sessionRoom(token);
      const user = await User.findById(claims.id);
      if (!user || claims.version !== user.tokenVersion) throw new Error();
      socket.data.user = user;
      socket.data.expires = claims.exp * 1000;
      socket.data.version = claims.version;
      next();
    } catch {
      next(new Error("Authentication required"));
    }
  });
  io.on("connection", async (socket) => {
    await socket.join(["account:" + socket.data.user.id, socket.data.sessionRoom]);
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expires - Date.now()));
    timer.unref();
    socket.on("disconnect", () => clearTimeout(timer));
    socket.on("joinRoom", async (payload, ack) => {
      const respond = typeof ack === "function" ? ack : () => {};
      try {
        const user = await User.findById(socket.data.user._id);
        if (!user || user.tokenVersion !== socket.data.version || Date.now() >= socket.data.expires) {
          socket.disconnect(true);
          return;
        }
        if (
          !payload ||
          typeof payload.id !== "string" ||
          !["auction", "action"].includes(payload.type) ||
          !/^[a-f\d]{24}$/i.test(payload.id)
        )
          return respond({ success: false });
        const allowed =
          payload.type === "auction"
            ? await Auction.exists({ _id: payload.id })
            : await ActionRoom.exists({
                _id: payload.id,
                $or: [{ createdBy: user.id }, { participants: user.id }],
              });
        if (!allowed) return respond({ success: false });
        if (socket.rooms.size >= 51) return respond({ success: false });
        await socket.join(payload.type + ":" + payload.id);
        respond({ success: true });
      } catch {
        respond({ success: false });
      }
    });
  });
}
module.exports = {
  configure,
  disconnectSession: (io, token) => io?.in(sessionRoom(token)).disconnectSockets(true),
};
