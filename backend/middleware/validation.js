const { z } = require("zod");
const id = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");
const text = z.string().trim().min(1).max(200);
const positive = z.number().finite().positive().max(1e9);
const date = z.iso.datetime({ offset: true });
const page = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  })
  .strict();
function validate(schema, target = "body") {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[target]);
    if (!parsed.success)
      return res
        .status(400)
        .json({
          success: false,
          code: "INVALID_INPUT",
          message: "Invalid request",
          issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        });
    req.validated = { ...req.validated, [target]: parsed.data };
    if (target === "body") req.body = parsed.data;
    next();
  };
}
module.exports = {
  z,
  id,
  text,
  positive,
  date,
  page,
  validate,
  validId: validate(z.object({ id }).strict(), "params"),
};
