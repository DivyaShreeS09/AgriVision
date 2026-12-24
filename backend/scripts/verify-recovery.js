// Isolated recovery drill only. Never dumps, overwrites or drops application DBs.
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const [container, database] = process.argv.slice(2);
if (
  !/^agrivision_test_[a-zA-Z0-9_]+$/.test(container || "") ||
  !/^agrivision_test_[a-f0-9]{16}$/.test(database || "")
)
  throw new Error("Explicit disposable test container and unique test database required");
const restored = database + "_restore_" + randomBytes(4).toString("hex");
const archive = "/tmp/" + restored + ".archive.gz";
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 });
const identity = JSON.parse(docker("inspect", container))[0];
if (
  identity.Name !== "/" + container ||
  identity.Config.Image !== "mongo:8" ||
  !identity.HostConfig.AutoRemove ||
  identity.Mounts.some((m) => m.Type === "bind" || (m.Type === "volume" && !/^[a-f0-9]{64}$/.test(m.Name)))
)
  throw new Error("Recovery drill requires a disposable Mongo8 container without user-mounted data");
try {
  docker("exec", container, "mongodump", "--quiet", "--db", database, "--gzip", "--archive=" + archive);
  docker(
    "exec",
    container,
    "mongorestore",
    "--quiet",
    "--gzip",
    "--archive=" + archive,
    "--nsInclude",
    database + ".*",
    "--nsFrom",
    database + ".*",
    "--nsTo",
    restored + ".*",
  );
  const script = `const a=db.getSiblingDB(${JSON.stringify(database)}),b=db.getSiblingDB(${JSON.stringify(restored)});const names=a.getCollectionNames().filter(n=>!n.startsWith('system.')).sort();
 if(!names.length)quit(5);
 for(const name of names){const x=a.getCollection(name),y=b.getCollection(name);if(EJSON.stringify(x.find().sort({_id:1}).toArray())!==EJSON.stringify(y.find().sort({_id:1}).toArray()))quit(6);const indexes=c=>c.getIndexes().sort((u,v)=>u.name.localeCompare(v.name));if(EJSON.stringify(indexes(x))!==EJSON.stringify(indexes(y)))quit(7);}
 print(JSON.stringify({status:'passed',collections:names.length,documents:names.reduce((n,k)=>n+a.getCollection(k).countDocuments(),0),binary_and_indexes:'identical'}));`;
  process.stdout.write(docker("exec", container, "mongosh", "--quiet", "--eval", script));
} finally {
  // Only this invocation's new restore namespace/archive are removed.
  docker(
    "exec",
    container,
    "mongosh",
    "--quiet",
    "--eval",
    `db.getSiblingDB(${JSON.stringify(restored)}).dropDatabase()`,
  );
  docker("exec", container, "rm", "-f", archive);
}
