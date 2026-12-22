// Routing is derived from the same access checks as the screens, including on queued writes.

function address(key) {
  const parts = JSON.parse(key);
  if (!Array.isArray(parts) || JSON.stringify(parts) !== key)
    throw Error("Clé invalide");
  const top = parts.length === 5 ? parts : JSON.parse(parts[0]);
  const [version, owner, org, farm, mode] = top;
  if (
    !Array.isArray(top) ||
    top.length !== 5 ||
    version !== "poultry-v1" ||
    ![owner, org, farm].every((x) => typeof x === "string" && x.length)
  )
    throw Error("Adresse invalide");
  if (parts === top && mode === "study")
    return { owner, org, farm, kind: "study" };
  if (
    parts.length === 3 &&
    mode === "study" &&
    parts[1] === "dialogue" &&
    (parts[2] === null || typeof parts[2] === "string")
  )
    return { owner, org, farm, kind: "dialogue", band: parts[2] };
  if (parts.length === 2 && mode === "vet")
    return { owner, org, farm, kind: "vet", band: parts[1] };
  if (parts.length === 3 && mode === "study" && parts[1] === "measurements")
    return { owner, org, farm, kind: "measurements", band: parts[2] };
  throw Error("Dossier non reconnu");
}
function allowed(state, key) {
  try {
    const { owner, org, farm, kind, band } = address(key);
    if (
      owner !== state.session ||
      (state.localProfile && state.localProfile.id !== owner)
    )
      return false;
    const scope = require("./engine.cjs").context(
      state,
      org,
      farm,
      kind === "vet",
    );
    return (
      !!scope &&
      (kind === "study" ||
        (kind === "dialogue" && band === null) ||
        (typeof band === "string" && scope.bands.some((b) => b.id === band)))
    );
  } catch {
    return false;
  }
}
function checked(s, key) {
  if (!allowed(s, key) || s.cloudResetPending)
    throw Error("Dossier inaccessible");
  if (s.assistantFiles && s.assistantFiles.version !== 1)
    throw Error("Version inconnue");
  return s.assistantFiles?.rows ?? [];
}
function read(s, key) {
  return checked(s, key).find((x) => x.key === key);
}
function valid(key, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const { kind } = address(key);
  if (kind === "dialogue")
    return (
      Array.isArray(data.messages) &&
      data.messages.every(
        (m) =>
          typeof m?.question === "string" &&
          m.question.length <= 500 &&
          Array.isArray(m.facts) &&
          Array.isArray(m.refs) &&
          (!m.lesson || safeLesson(m)) &&
          m.refs.every((r) =>
            require("./knowledge.cjs").cards.some(
              (c) =>
                c.id === r.id &&
                c.summary === r.claim &&
                c.revision === r.revision,
            ),
          ),
      )
    );
  if (kind === "vet")
    return (
      Array.isArray(data.plans) &&
      Array.isArray(data.history) &&
      data.history.every(
        (x) => x?.form && x.assessment && typeof x.at === "string",
      )
    );
  if (kind === "study")
    return ["A", "B"].every(
      (k) => data[k] && typeof data[k] === "object" && !Array.isArray(data[k]),
    );
  const { series = [], target, ...fields } = data;
  if (
    !Array.isArray(series) ||
    !series.every(
      (p) =>
        p &&
        typeof p.date === "string" &&
        typeof p.weights === "string" &&
        Object.values(p).every((v) => typeof v === "string"),
    )
  )
    return false;
  if (
    target !== undefined &&
    !["sold", "kg", "revenue", "margin"].every((k) =>
      Number.isFinite(target?.[k]),
    )
  )
    return false;
  return Object.values(fields).every(
    (x) => typeof x === "string" || typeof x === "boolean",
  );
}
function change(state, key, action) {
  const rows = checked(state, key),
    old = rows.find((x) => x.key === key);
  let next;
  if (action.type === "save") {
    if (!valid(key, action.data)) throw Error("Dossier invalide");
    next = { ...old, key, data: JSON.parse(JSON.stringify(action.data)) };
  } else if (action.type === "portable" && old)
    next = { ...old, portable: !old.portable };
  else if (action.type === "cloud" && old) {
    const uid = state.cloudBackupMeta?.uid;
    if (!old.uid && (!uid || uid !== action.uid)) throw Error("Compte non lié");
    next = { ...old, uid: old.uid ? null : uid };
  } else if (action.type !== "delete") throw Error("Action indisponible");
  const others = rows.filter((x) => x.key !== key);
  return {
    ...state,
    assistantFiles: {
      ...state.assistantFiles,
      version: 1,
      rows: next ? [...others, next] : others,
    },
  };
}
function project(state, channel, uid) {
  const files = state.assistantFiles;
  if (!files) return {};
  if (files.version !== 1 || !Array.isArray(files.rows))
    throw Error("Dossiers incompatibles");
  const rows = files.rows
    .filter(
      (x) =>
        allowed(state, x.key) &&
        (channel === "portable"
          ? x.portable === true
          : !!uid && x.uid === uid && state.cloudBackupMeta?.uid === uid),
    )
    .map(({ key, data }) =>
      channel === "portable"
        ? { key, data, portable: true }
        : { key, data, uid },
    );
  return rows.length ? { assistantFiles: { version: 1, rows } } : {};
}
function validate(state, channel, uid) {
  const files = state.assistantFiles;
  if (files === undefined) return;
  if (
    files?.version !== 1 ||
    !Array.isArray(files.rows) ||
    Object.keys(files).some((k) => !["version", "rows"].includes(k))
  )
    throw Error("Version de dossier invalide");
  const keys = new Set();
  for (const row of files.rows) {
    const fields =
      channel === "portable"
        ? ["key", "data", "portable"]
        : ["key", "data", "uid"];
    if (
      !row ||
      Object.keys(row).some((k) => !fields.includes(k)) ||
      keys.has(row.key) ||
      !allowed(state, row.key) ||
      !valid(row.key, row.data) ||
      (channel === "portable" ? row.portable !== true : !uid || uid !== row.uid)
    )
      throw Error("Dossier privé hors périmètre");
    keys.add(row.key);
  }
}
// Only retire old keys after the entire business state has been written.
async function migrate(storage, state, businessKey) {
  if (
    !storage.getAllKeys ||
    !storage.removeItem ||
    !state.session ||
    state.cloudResetPending
  )
    return state;
  let next = state;
  const retired = [];
  for (const key of await storage.getAllKeys()) {
    if (!key.includes("poultry-v1") || !allowed(state, key)) continue;
    try {
      if (!read(next, key) && !state.assistantFiles?.retired?.includes(key))
        next = change(next, key, {
          type: "save",
          data: JSON.parse(await storage.getItem(key)),
        });
      retired.push(key);
    } catch {
      continue;
    }
  }
  if (next !== state) {
    next = {
      ...next,
      assistantFiles: {
        ...next.assistantFiles,
        retired: [
          ...new Set([...(state.assistantFiles?.retired ?? []), ...retired]),
        ],
      },
    };
    await storage.setItem(businessKey, JSON.stringify(next));
  }
  for (const key of retired)
    try {
      await storage.removeItem(key);
    } catch {}
  return next;
}
module.exports = { address, allowed, read, change, validate, project, migrate };

// The verified reset replaces the whole workspace. Do not let a failed legacy
// deletion resurrect a dossier after a profile is recreated.
async function beforeReset(storage, state) {
  if (!state.cloudResetPending) return;
  if (
    state.assistantFiles?.rows?.some(
      (row) => address(row.key).owner !== state.session,
    )
  )
    throw Error("Dossiers d’un autre profil présents.");
  if (!storage.getAllKeys || !storage.removeItem) return;
  for (const key of await storage.getAllKeys()) {
    if (!key.includes("poultry-v1")) continue;
    let target;
    try {
      target = address(key);
    } catch {
      continue;
    }
    if (target.owner === state.session) await storage.removeItem(key);
  }
}
module.exports.beforeReset = beforeReset;

module.exports.canExport = function (state, key) {
  if (!allowed(state, key)) return false;
  const a = require("../access/model.cjs");
  return a.can(
    a.orgOf(state, address(key).org),
    state.session,
    "band.result.export",
  );
};

function safeLesson(m) {
  try {
    const kb = require("./knowledge.cjs");
    if (kb.clinical(m.question)) return false;
    kb.checkLesson(
      m.lesson,
      m.refs.map((r) => kb.cards.find((c) => c.id === r.id)),
      m.lessonSource,
    );
    return m.follow === m.lesson.question;
  } catch {
    return false;
  }
}
