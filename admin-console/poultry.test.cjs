const test = require("node:test"),
  assert = require("node:assert/strict");
const { createService, provider } = require("./poultry.cjs"),
  { laboratory } = require("./poultry-corpus.cjs");
const kb = require("../mobile/features/assistant/knowledge.cjs"),
  { client, respond } = require("../mobile/features/assistant/dialogue.cjs");
const { providerTransport } = require("./ai-providers.cjs");
const auth = {
  getIdToken: async () => "mock",
  getSessionVersion: () => 1,
  getCurrentUser: () => ({ emailVerified: true }),
};
const request = {
  org: "org",
  farm: "farm",
  band: "b",
  question: "Comment comparer le coût des aliments ?",
};
async function start(t, generate, options = {}) {
  const server = createService({
    verify: async (token) =>
      token === "mock" ? { uid: "test", email_verified: true } : null,
    authorize: async (_, s) =>
      s.org === "org" && s.farm === "farm" && s.band === "b",
    generate,
    ...options,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = "http://127.0.0.1:" + server.address().port;
  return { url, send: client({ url, auth, local: true }) };
}
test("dialogue HTTP authentifié, historique minimal et trois transports isolés", async (t) => {
  for (const type of ["gemini", "grok", "cerebras"]) {
    const generate = provider(
      {
        keys: {
          useForAnalysis: (_, act) =>
            act({ provider: type, key: "fixture-only-key", model: "test" }),
        },
        transport: providerTransport(async (url, options) => {
          assert.ok(!options.body.includes("confidentiel"));
          const text = JSON.stringify(kb.evidence([kb.cards[1]]));
          return Response.json(
            type === "gemini"
              ? { candidates: [{ content: { parts: [{ text }] } }] }
              : { choices: [{ message: { content: text } }] },
          );
        }),
      },
      "abc",
    );
    const { send } = await start(t, generate);
    const output = await send({
      ...request,
      history: [{ question: "confidentiel", refs: [{ id: "feed" }] }],
    });
    const reply = respond({ ...request, remote: output });
    assert.match(reply.refs[0].citation, /FAO/);
    for (const bad of [{ org: "wrong" }, { farm: "other" }, { band: "other" }])
      await assert.rejects(send({ ...request, ...bad }));
  }
});
test("hors service, réponse non étayée, annulation, délai et session", async (t) => {
  for (const fn of [
    null,
    async () => ({}),
    async () => ({ ...kb.evidence([kb.cards[0]]), advice: "dose" }),
    () => new Promise(() => {}),
  ]) {
    const { send } = await start(t, fn, { timeout: 40 });
    await assert.rejects(send(request));
  }
  const { send, url } = await start(t, () => new Promise(() => {}), {
    timeout: 100,
  });
  const ctrl = new AbortController(),
    run = send({ ...request, signal: ctrl.signal });
  ctrl.abort();
  await assert.rejects(run);
  assert.equal(
    (await fetch(url + "/v1/dialogue", { method: "POST" })).status,
    401,
  );
});
test("index documentaire versionné, abstention et contradiction", () => {
  assert.equal(kb.search("xzzxxx").length, 0);
  assert.equal(kb.search("souche lente hubbard")[0].id, "slow");
  assert.throws(() => kb.update([], []));
  assert.throws(() => kb.update([], [kb.cards[0], kb.cards[0]]));
  assert.throws(() =>
    kb.update(kb.cards, [{ ...kb.cards[0], summary: "différent" }]),
  );
  assert.throws(() =>
    kb.validate(
      { evidence: [{ id: "cost", claim: "abc", revision: 1 }] },
      kb.cards,
    ),
  );
});
test("corpus fictif, refus, déduplication, seuil, retrait et suppression de publication", () => {
  let clock = Date.UTC(2025, 0, 1);
  const lab = laboratory({
    now: () => clock,
    enabled: true,
    secret: require("node:crypto").randomBytes(32),
  });
  const period = "2025-Q1";
  for (let i = 0; i < 10; i++) {
    const user = { uid: "u" + i, owner: true },
      base = { org: "o" + i, farm: "farm" };
    const sample = {
      ...base,
      period,
      band: "A",
      mortality: i,
      conversion: 1.8,
      closedAt: clock,
      closed: true,
      approved: true,
      trash: false,
    };
    assert.throws(() => lab.run("submit", user, sample));
    lab.run("consent", user, {
      ...base,
      policy: "lab-1",
      operator: true,
      enterprise: true,
    });
    for (const change of [
      { closedAt: clock - 1 },
      { trash: true },
      { mortality: null },
      { name: "privé" },
    ])
      assert.throws(() => lab.run("submit", user, { ...sample, ...change }));
    assert.ok(lab.run("submit", user, sample).added);
    assert.ok(!lab.run("submit", user, sample).added);
    const result = lab.run("aggregate", user, { ...base, period });
    if (i < 9) assert.ok(result.insufficient);
    else {
      assert.equal(result.medianMortality, 4.5);
      assert.ok(!JSON.stringify(result).includes("farm"));
      lab.run("withdraw", user, base);
    }
  }
  assert.ok(
    lab.run("aggregate", { uid: "u0" }, { org: "o0", farm: "farm", period })
      .insufficient,
  );
  lab.close();
});
test("le modèle choisit le calcul, seuls les scénarios locaux le chiffrent", async (t) => {
  const question = "Avec +10 % sur l’aliment, que reste-t-il ?";
  const plan = { tool: "feedPrice" };
  const reply = { ...kb.evidence([kb.cards[1]]), plan };
  const { send } = await start(t, async (payload) => {
    assert.ok(!JSON.stringify(payload).includes("1155000"));
    return reply;
  });
  const remote = await send({ ...request, question });
  const scenarios = [{ slot: "A", margin: 730000, food: 1155000 }];
  const result = respond({ question, remote, scenarios });
  assert.match(result.facts[0].replace(/\s/g, ""), /614500/);
  assert.match(
    respond({ question: "Et si le prix change ?", remote, scenarios }).facts[0],
    /variation signée/,
  );
  for (const invalid of [
    { tool: "salePrice" },
    { tool: "feedPrice", amount: 55 },
    { tool: "prescrire" },
  ])
    assert.throws(() => kb.validate({ ...reply, plan: invalid }, kb.cards));
});
test("circuit HTTP de consentement, redémarrage, audit et révocation", async (t) => {
  const fs = require("node:fs"),
    dir = fs.mkdtempSync(
      require("node:path").join(require("node:os").tmpdir(), "flock-test-"),
    );
  const options = {
    enabled: true,
    path: dir + "/lab.db",
    secret: require("node:crypto").randomBytes(32),
    now: () => Date.UTC(2025, 1, 1),
  };
  let lab = laboratory(options);
  t.after(() => lab.close());
  const { url } = await start(t, null, {
    verify: async () => ({
      uid: "fixture-owner",
      owner: true,
      email_verified: true,
    }),
    authorize: async (_, s) => s.org === "fiction" && s.farm === "fiction-farm",
    corpus: { run: (...args) => lab.run(...args) },
  });
  const post = (action, data) =>
    fetch(url + "/v1/" + action, {
      method: "POST",
      headers: {
        Authorization: "Bearer fixture",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ org: "fiction", farm: "fiction-farm", ...data }),
    });
  const sample = {
    band: "fixture-band",
    period: "2025-Q1",
    closedAt: options.now(),
    closed: true,
    approved: true,
    trash: false,
    mortality: 3,
    conversion: 1.8,
  };
  assert.equal((await post("observation", sample)).status, 403);
  const agreement = await (
    await post("consent", { policy: "lab-1", operator: true, enterprise: true })
  ).json();
  assert.ok(agreement.receipt);
  lab.close();
  lab = laboratory(options);
  assert.equal((await (await post("observation", sample)).json()).added, true);
  lab.close();
  lab = laboratory(options);
  assert.equal((await (await post("observation", sample)).json()).added, false);
  assert.equal((await post("withdraw", {})).status, 200);
  lab.close();
  lab = laboratory(options);
  assert.equal((await post("observation", sample)).status, 403);
  assert.deepEqual(
    lab.audit().map((x) => x.event),
    ["consent:operator+enterprise", "submit", "duplicate", "withdraw"],
  );
  assert.equal(lab.audit()[0].receipt, agreement.receipt);
  assert.ok(!fs.readFileSync(options.path).includes("fixture-owner"));
  assert.throws(() => laboratory({ ...options, secret: Buffer.alloc(32) }));
});
test("leçon contextualisée, refus hors thème, chiffre inventé et prudence clinique", async (t) => {
  const card = kb.cards[0];
  const lesson = {
    explanation: "Les paiements diminuent la trésorerie avant les ventes.",
    assumption: "Une partie du stock reste à payer.",
    question: "Quand prévoyez-vous les paiements et les ventes ?",
  };
  const reply = { ...kb.evidence([card]), lesson };
  const { send } = await start(t, async () => reply);
  assert.equal(
    (await send({ ...request, question: "Quelle trésorerie prévoir ?" })).lesson
      .question,
    lesson.question,
  );
  await assert.rejects(
    send({ ...request, question: "Quelle est la capitale du Japon ?" }),
  );
  await assert.rejects(
    send({
      ...request,
      question: "Quel traitement pour ma bande et quel budget ?",
    }),
  );
  for (const explanation of [
    "Les ventes et la trésorerie garantissent 500 FCFA.",
    "Les paiements et les ventes nécessitent un antibiotique.",
    "Le soleil se couche.",
  ])
    assert.throws(() =>
      kb.validate({ ...reply, lesson: { ...lesson, explanation } }, kb.cards),
    );
  assert.throws(() => kb.validate({ unsupported: true, lesson }, kb.cards));
});
test("quota distant refusé ou indisponible : aucune requête IA",async(t)=>{
 let called=0;
 for(const [reserve,expected] of [[async()=>false,429],[async()=>{throw Error("counter offline");},503]]){
  const {url}=await start(t,async()=>{called++;return kb.evidence([kb.cards[1]]);},{reserve});
  const r=await fetch(url+"/v1/dialogue",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer mock"},body:JSON.stringify(request)});
  assert.equal(r.status,expected);
 }
 assert.equal(called,0);
});
