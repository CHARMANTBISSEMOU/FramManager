const test = require("node:test"),
  assert = require("node:assert/strict");
const a = require("../access/model.cjs"),
  { createLocalProfile } = require("../access/local-profile.cjs");
const { createLocalState } = require("../storage/local-state.cjs");
const db = require("./dossiers.cjs"),
  portable = require("../portableBackup/model.cjs"),
  cloud = require("../cloudBackup/model.cjs");
const key = "frammanager-v2-local-state-v1",
  owner = "local-test-profile",
  uid = "test-uid";
const study = JSON.stringify(["poultry-v1", owner, "o", "f", "study"]);
const vet = JSON.stringify([
  JSON.stringify(["poultry-v1", owner, "o", "f", "vet"]),
  "b",
]);
const studyData = { A: { label: "Projet fictif confidentiel" }, B: {} },
  vetData = { history: [], plans: [{ event: "Visite fictive" }] };
function fixture() {
  let s = createLocalProfile(a.initialState(), owner, "Essai");
  s = a.createCompany(s, { id: "o", name: "Fictive" });
  s = a.createFarm(s, "o", { id: "f", name: "Ferme fictive" });
  s = a.createBand(s, "o", "f", {
    id: "b",
    name: "Lot fictif",
    type: "Chair",
    arrivalDate: "2026-01-01",
    received: 25,
  });
  s = require("../inventory/model.cjs").setModuleEnabled(s, "o", "vet", true);
  return s;
}
function adapter() {
  const values = new Map([
    [key, JSON.stringify(fixture())],
    [study, JSON.stringify(studyData)],
    [vet, JSON.stringify(vetData)],
    ["unrelated", "test"],
  ]);
  return {
    values,
    getItem: async (k) => values.get(k),
    setItem: async (k, v) => values.set(k, v),
    getAllKeys: async () => [...values.keys()],
    removeItem: async (k) => values.delete(k),
  };
}
test("migration, redémarrage et suppression limitée au dossier autorisé", async () => {
  const storage = adapter(),
    store = createLocalState(storage),
    s = await store.load();
  assert.equal(storage.values.size, 2);
  assert.deepEqual(db.read(s, study).data, studyData);
  assert.deepEqual(db.read(s, vet).data, vetData);
  assert.throws(() =>
    db.change({ ...s, session: "other" }, study, { type: "delete" }),
  );
  assert.throws(() =>
    db.change({ ...s, cloudResetPending: {} }, study, {
      type: "save",
      data: studyData,
    }),
  );
  await store.commit((x) => db.change(x, study, { type: "delete" }));
  const after = await createLocalState(storage).load();
  assert.equal(db.read(after, study), undefined);
  assert.deepEqual(db.read(after, vet).data, vetData);
  assert.equal(storage.values.get("unrelated"), "test");
  const noBand = structuredClone(s);
  noBand.organisations[0].farms[0].bands = [];
  assert.throws(() => db.read(noBand, vet));
});
test("aucune suppression en cas de panne de migration", async () => {
  const storage = adapter();
  storage.setItem = async () => {
    throw Error("disk");
  };
  assert.equal((await createLocalState(storage).load()).session, owner);
  assert.ok(storage.values.has(study) && storage.values.has(vet));
});
test("export portable par consentement, validation des droits et restauration", async () => {
  let s = await createLocalState(adapter()).load();
  assert.ok(
    !portable.exportFile(s).content.includes("Projet fictif confidentiel"),
  );
  s = db.change(s, study, { type: "portable" });
  const raw = portable.exportFile(s).content;
  assert.ok(!raw.includes("Visite fictive"));
  assert.deepEqual(
    db.read(portable.restore(a.initialState(), raw), study).data,
    studyData,
  );
  const bad = JSON.parse(raw);
  bad.data.assistantFiles.rows[0].key = study.replace(
    owner,
    "local-unauthorized",
  );
  bad.checksum = portable.checksum(JSON.stringify(bad.data));
  assert.throws(() => portable.readFile(JSON.stringify(bad)));
});
test("sauvegarde privée limitée au compte lié et révocable", async () => {
  let s = await createLocalState(adapter()).load();
  s = { ...s, cloudBackupMeta: { uid, revision: 1 } };
  assert.ok(!cloud.pack(s, uid).parts.join("").includes("Visite fictive"));
  s = db.change(s, vet, { type: "cloud", uid });
  assert.ok(!cloud.pack(s, "autre").parts.join("").includes("Visite fictive"));
  const { parts } = cloud.pack(s, uid),
    header = { format: 1, count: parts.length };
  assert.throws(() => cloud.unpack(header, parts, "autre"));
  const snapshot = cloud.unpack(header, parts, uid);
  const restored = cloud.restoreOnEmpty(a.initialState(), snapshot, { uid });
  assert.deepEqual(db.read(restored, vet).data, vetData);
  assert.equal(db.read(restored, study), undefined);
  assert.equal(
    cloud
      .pack(db.change(s, vet, { type: "cloud", uid }), uid)
      .parts.join("")
      .includes("Visite fictive"),
    false,
  );
});
const reset = "../workspaceReset/model.cjs";
if (require("node:fs").existsSync(require("node:path").join(__dirname, reset)))
  test("intégration du reset vérifié avec migration avant réinitialisation", async () => {
    const r = require(reset),
      storage = adapter(),
      store = createLocalState(storage),
      s = await store.load();
    const blank = r.emptyWorkspace(s, owner);
    const pending = await store.commit((x) =>
      r.beginReset(x, uid, "operation-test"),
    );
    await store.commit((x) =>
      r.finishReset(
        x,
        blank,
        { uid, revision: 1, verifiedAt: "test" },
        pending.cloudResetPending,
      ),
    );
    const fresh = await createLocalState(storage).load();
    assert.equal(fresh.assistantFiles, undefined);
    assert.equal(storage.values.has(study), false);
    assert.equal(storage.values.has(vet), false);
  });
test("une clé ancienne impossible à retirer ne ressuscite pas après suppression", async () => {
  const storage = adapter();
  storage.removeItem = async () => {
    throw Error("disk");
  };
  const store = createLocalState(storage);
  await store.load();
  await store.commit((x) => db.change(x, study, { type: "delete" }));
  const reopened = await createLocalState(storage).load();
  assert.equal(db.read(reopened, study), undefined);
});
test("partage PDF réservé aux droits d’export en cours", () => {
  const s = fixture();
  assert.equal(db.canExport(s, study), true);
  const org = s.organisations[0];
  org.owner = "different";
  Object.assign(org.members[0], {
    farms: ["f"],
    bands: ["b"],
    role: "restricted",
  });
  org.roles.push({ id: "restricted", rights: ["farm.access"] });
  assert.equal(db.canExport(s, study), false);
});
