// Lab only. Project before persistence. No direct access from the phone.
const { createHmac } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
function laboratory({ secret, enabled = false, now = Date.now }) {
  if (!enabled || !Buffer.isBuffer(secret) || secret.length < 32)
    throw Error("Collecte désactivée");
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE agreements (site TEXT PRIMARY KEY, actor TEXT, at INTEGER); CREATE TABLE samples (company TEXT, site TEXT, flock TEXT, period TEXT, mortality REAL, conversion REAL, PRIMARY KEY(site,flock)); CREATE TABLE audit (event TEXT, at INTEGER); CREATE TABLE released (period TEXT PRIMARY KEY, payload TEXT)",
  );
  const hash = (...args) =>
    createHmac("sha256", secret).update(JSON.stringify(args)).digest("hex");
  const log = (event) =>
    db.prepare("INSERT INTO audit VALUES (?,?)").run(event, now());
  const reject = () => {
    throw Object.assign(Error("Accès refusé"), { status: 403 });
  };
  function run(action, user, b) {
    const site = hash(b.org, b.farm),
      actor = hash(user.uid);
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
      db.prepare("INSERT OR IGNORE INTO agreements VALUES(?,?,?)").run(
        site,
        actor,
        now(),
      );
      log(action);
      return { ok: true };
    }
    const row = db.prepare("SELECT * FROM agreements WHERE site=?").get(site);
    if (!row || row.actor !== actor) reject();
    if (action === "withdraw") {
      db.exec("BEGIN");
      try {
        db.prepare(
          "UPDATE released SET payload=NULL WHERE period IN (SELECT period FROM samples WHERE site=?)",
        ).run(site);
        db.prepare("DELETE FROM samples WHERE site=?").run(site);
        db.prepare("DELETE FROM agreements WHERE site=?").run(site);
        log(action);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return { ok: true };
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
      log(action);
      return { ok: true, added: !!result.changes };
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
  return { run, close: () => db.close() };
}
module.exports = { laboratory };
