// Registers existing importer output; never extracts observations or trains.
require("dotenv").config({ quiet: true });
const fs = require("node:fs"),
  path = require("node:path"),
  mongoose = require("mongoose");
const [sourceId, manifestPath, artifactPath] = process.argv.slice(2),
  root = path.resolve(__dirname, "../..");
function localFile(input, max) {
  const resolved = path.resolve(input || "");
  if (!resolved.startsWith(root + path.sep) || fs.statSync(resolved).size > max)
    throw new Error("Repository-local bounded input required");
  return fs.readFileSync(resolved);
}
(async () => {
  try {
    const manifest = JSON.parse(localFile(manifestPath, 100000)),
      bytes = localFile(artifactPath, 40000000);
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    const row = await require("../services/datasetIngestion").registerManifest(sourceId, manifest, bytes);
    console.log(
      JSON.stringify({
        source_id: row.sourceId,
        checksum: row.artifactSha256,
        record_count: row.recordCount,
        validation: row.validationState,
        training_activated: false,
      }),
    );
  } catch {
    console.error(
      "Dataset registration failed; verify source metadata, checksum, permissions and database configuration",
    );
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
