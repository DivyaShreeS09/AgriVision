const errorMiddleware = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const candidate = Number(
    err.statusCode || err.status || res.statusCode
  );

  const status =
    candidate >= 400 && candidate <= 599
      ? candidate
      : 500;

  if (status >= 500) {
    console.error("Request failed:", req.method, req.path);
  }

  return res.status(status).json({
    success: false,
    message: status >= 500
      ? "Internal server error"
      : "Request could not be completed"
  });
};

module.exports = errorMiddleware;
