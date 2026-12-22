// Lab only. Project before persistence. No direct access from the phone.
const { createHmac } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
function laboratory({
  secret,
  enabled = false,
  path = ":memory:",
  now = Date.now,
}) {
  if (!enabled || !Buffer.isBuffer(secret) || secret.length < 32)
    throw Error("Collecte désactivée");
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS agreements (site TEXT PRIMARY KEY, actor TEXT, at INTEGER); CREATE TABLE IF NOT EXISTS samples (company TEXT, site TEXT, flock TEXT, period TEXT, mortality REAL, conversion REAL, PRIMARY KEY(site,flock)); CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY, site TEXT, actor TEXT, event TEXT, policy TEXT, at INTEGER, receipt TEXT UNIQUE); CREATE TABLE IF NOT EXISTS released (period TEXT PRIMARY KEY, payload TEXT)",
  );
  const hash = (...args) =>
    createHmac("sha256", secret).update(JSON.stringify(args)).digest("hex");
  db.exec(
    "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS metadata(k TEXT PRIMARY KEY)",
  );
  db.prepare(
    "INSERT INTO metadata SELECT ? WHERE NOT EXISTS (SELECT 1 FROM metadata)",
  ).run(hash("lab-v2"));
  if (db.prepare("SELECT k FROM metadata").get().k !== hash("lab-v2")) {
    db.close();
    throw Error("Clé de laboratoire incompatible");
  }
  function audit() {
    const rows = db.prepare("SELECT * FROM audit ORDER BY seq").all();
    let prior = "";
    for (const { seq, site, actor, event, policy, at, receipt } of rows) {
      if (receipt !== hash(prior, seq, site, actor, event, policy, at))
        throw Error("Journal incohérent");
      prior = receipt;
    }
    return rows;
  }
  audit();
  const reject = () => {
    throw Object.assign(Error("Accès refusé"), { status: 403 });
  };
  function apply(action, user, b) {
    if (
      !user?.uid ||
      !b.org ||
      !b.farm ||
      !["submit", "consent", "aggregate", "withdraw"].includes(action)
    )
      reject();
    const site = hash(b.org, b.farm),
      actor = hash(user.uid);
    const log = (event) => {
      const prior = db
        .prepare("SELECT seq,receipt FROM audit ORDER BY seq DESC LIMIT 1")
        .get();
      const seq = (prior?.seq ?? 0) + 1,
        at = now(),
        policy = "lab-1";
      const receipt = hash(
        prior?.receipt ?? "",
        seq,
        site,
        actor,
        event,
        policy,
        at,
      );
      db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?,?)").run(
        seq,
        site,
        actor,
        event,
        policy,
        at,
        receipt,
      );
      return receipt;
    };
    const allowed = {
      consent: ["policy", "operator", "enterprise"],
      withdraw: [],
      submit: [
        "band",
        "period",
        "mortality",
        "conversion",
        "closedAt",
        "closed",
        "approved",
        "trash",
      ],
      aggregate: ["period"],
    }[action];
    if (
      !allowed ||
      Object.keys(b).some((k) => !["org", "farm", ...allowed].includes(k))
    )
      reject();
    if (action === "consent") {
      if (
        !user.owner ||
        b.policy !== "lab-1" ||
        b.operator !== true ||
        b.enterprise !== true
      )
        reject();
      const consent = db
        .prepare("INSERT OR IGNORE INTO agreements VALUES(?,?,?)")
        .run(site, actor, now());
      if (!consent.changes) reject();
      return { ok: true, receipt: log("consent:operator+enterprise") };
    }
    const row = db.prepare("SELECT * FROM agreements WHERE site=?").get(site);
    if (!row || row.actor !== actor) reject();
    if (action === "withdraw") {
      db.prepare(
        "UPDATE released SET payload=NULL WHERE period IN (SELECT period FROM samples WHERE site=?)",
      ).run(site);
      db.prepare("DELETE FROM samples WHERE site=?").run(site);
      db.prepare("DELETE FROM agreements WHERE site=?").run(site);
      return { ok: true, receipt: log(action) };
    }
    if (!/^20\d{2}-Q[1-4]$/.test(b.period)) reject();
    if (action === "submit") {
      const closed = new Date(b.closedAt);
      if (
        !Number.isSafeInteger(b.closedAt) ||
        b.closedAt < row.at ||
        b.closedAt > now() ||
        b.period !==
          closed.getUTCFullYear() +
            "-Q" +
            (1 + Math.floor(closed.getUTCMonth() / 3))
      )
        reject();
      if (
        !user.owner ||
        !b.band ||
        b.closed !== true ||
        b.approved !== true ||
        b.trash !== false ||
        ![b.mortality, b.conversion].every(Number.isFinite) ||
        b.mortality < 0 ||
        b.mortality > 100 ||
        b.conversion <= 0 ||
        b.conversion > 20
      )
        reject();
      const result = db
        .prepare("INSERT OR IGNORE INTO samples VALUES(?,?,?,?,?,?)")
        .run(
          hash("company", b.org),
          site,
          hash(site, b.band),
          b.period,
          b.mortality,
          b.conversion,
        );
      return {
        ok: true,
        added: !!result.changes,
        receipt: log(result.changes ? "submit" : "duplicate"),
      };
    }
    const previous = db
      .prepare("SELECT payload FROM released WHERE period=?")
      .get(b.period);
    if (previous)
      return JSON.parse(previous.payload ?? "null") ?? { insufficient: true };
    const values = db
      .prepare(
        "SELECT company,avg(mortality) AS m,avg(conversion) AS c FROM samples WHERE period=? GROUP BY company",
      )
      .all(b.period);
    if (values.length < 10) return { insufficient: true };
    const median = (k) => {
      const a = values.map((x) => x[k]).sort((a, b) => a - b);
      return (
        Math.round(
          (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) * 5,
        ) / 10
      );
    };
    const result = {
      coverage: Math.floor(values.length / 10) * 10,
      medianMortality: median("m"),
      medianIC: median("c"),
      period: b.period,
      interpretation: "Observation de groupe, sans lien causal établi.",
    };
    db.prepare("INSERT INTO released VALUES(?,?)").run(
      b.period,
      JSON.stringify(result),
    );
    log(action);
    return result;
  }
  function run(...args) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = apply(...args);
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return { run, audit, close: () => db.close() };
}
module.exports = { laboratory };
