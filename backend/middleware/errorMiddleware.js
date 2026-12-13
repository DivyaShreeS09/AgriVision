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
    // Log only a numeric database code; never messages, documents, or credentials.
    console.error("Request failed:", req.method, req.path,
      Number.isInteger(err.code) ? `code=${err.code}` : "code=unclassified");
  }

  return res.status(status).json({
    success: false,
    message: status >= 500
      ? "Internal server error"
      : "Request could not be completed"
  });
};

module.exports = errorMiddleware;
