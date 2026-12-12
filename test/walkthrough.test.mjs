// The walkthroughs and campaigns-as-code, run with the real CLI against the mock API. No token, no production call.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { startMock } from "../mock/server.mjs";

const run = promisify(execFile);
const root = new URL("..", import.meta.url).pathname;
let mock;
before(async () => {
  mock = await startMock({
    overrides: {
      // One campaign that matches the file by name, so the plan shows an update next to a create.
      "campaigns.list": (body) => {
        body.data[0].name = "Refer a friend";
      },
      "campaigns.get": (body) => {
        Object.assign(body.data.campaign, { name: "Refer a friend", type: "ambassador", budgetCents: 100000 });
      },
    },
  });
});
after(() => mock.close());

const sh = (file, args, token) =>
  run(file, args, {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${join(root, "node_modules", ".bin")}:${process.env.PATH}`,
      CI: "1", // never prompt
      CLICKAMBASSADOR_BASE_URL: mock.url,
      CLICKAMBASSADOR_API_KEY: token,
      CLICKAMBASSADOR_CONFIG_DIR: mkdtempSync(join(tmpdir(), "ca-")),
    },
  });
const since = (n) => mock.calls.slice(n);
const MONEY = ["campaigns.fund", "campaigns.refund", "orders.place", "orders.pay", "creator.payouts.request"];

test("business walkthrough: reads and a dry run only", async () => {
  const n = mock.calls.length;
  const { stdout } = await sh("walkthrough/business.sh", [], "ca_org_test");
  const calls = since(n);
  assert.ok(calls.every((c) => c.status === 200), JSON.stringify(calls.filter((c) => c.status !== 200)));
  const mutations = calls.filter((c) => c.method !== "GET");
  assert.deepEqual(mutations.map((c) => [c.id, c.query.dry_run]), [["campaigns.publish", "true"]]);
  assert.match(stdout, /Plan: 1 to create, 1 to update, 0 unchanged/);
});

test("business walkthrough --write: a draft, a dry-run publish, an archive; no money", async () => {
  const n = mock.calls.length;
  await sh("walkthrough/business.sh", ["--write"], "ca_org_test");
  const calls = since(n);
  const create = calls.find((c) => c.id === "campaigns.create");
  assert.equal(create.body.budgetCents, 50000);
  assert.deepEqual(create.body.platforms, ["tiktok", "youtube"]);
  assert.ok(create.headers["idempotency-key"]);
  assert.ok(calls.filter((c) => c.id === "campaigns.publish").every((c) => c.query.dry_run === "true"));
  assert.ok(calls.some((c) => c.id === "campaigns.archive"));
  assert.ok(!calls.some((c) => MONEY.includes(c.id)));
});

test("creator walkthrough: joins only as a dry run unless --write", async () => {
  let n = mock.calls.length;
  await sh("walkthrough/creator.sh", [], "ca_cre_test");
  let calls = since(n);
  assert.ok(calls.every((c) => c.status === 200), JSON.stringify(calls.filter((c) => c.status !== 200)));
  assert.deepEqual(calls.filter((c) => c.method !== "GET").map((c) => [c.id, c.query.dry_run]), [["creator.campaigns.join", "true"]]);
  assert.ok(calls.find((c) => c.id === "public.campaigns.list").headers.authorization === undefined);

  n = mock.calls.length;
  await sh("walkthrough/creator.sh", ["--write"], "ca_cre_test");
  calls = since(n);
  assert.deepEqual(calls.filter((c) => c.id === "creator.campaigns.join").map((c) => c.query.dry_run), ["true", undefined]);
  assert.ok(!calls.some((c) => MONEY.includes(c.id)));
});

test("campaigns as code: plan changes nothing, apply creates and updates with idempotency keys", async () => {
  let n = mock.calls.length;
  const plan = JSON.parse((await sh("ca", ["plan", "-f", "campaigns/campaigns.yaml", "--json"], "ca_org_test")).stdout);
  assert.deepEqual(plan.changes.map((c) => [c.action, c.name]), [["create", "Summer clips"], ["update", "Refer a friend"]]);
  assert.ok(since(n).every((c) => c.method === "GET"));

  n = mock.calls.length;
  await sh("ca", ["apply", "-f", "campaigns/campaigns.yaml", "--yes"], "ca_org_test");
  const writes = since(n).filter((c) => c.method !== "GET");
  assert.deepEqual(writes.map((c) => c.id), ["campaigns.create", "campaigns.update"]);
  assert.equal(writes[0].body.budgetCents, 500000);
  assert.equal(writes[1].body.budgetCents, 250000);
  assert.ok(writes.every((c) => c.headers["idempotency-key"]));

  // The same apply again sends the same keys, so the API replays instead of creating twice.
  n = mock.calls.length;
  await sh("ca", ["apply", "-f", "campaigns/campaigns.yaml", "--yes"], "ca_org_test");
  assert.deepEqual(since(n).filter((c) => c.method !== "GET").map((c) => c.headers["idempotency-key"]), writes.map((c) => c.headers["idempotency-key"]));
});

test("a script without a token fails with exit code 3 and the API's error envelope", async () => {
  const err = await sh("ca", ["campaigns", "list"], "").catch((e) => e);
  assert.equal(err.code, 3);
  assert.equal(JSON.parse(err.stderr.trim().split("\n").at(-1)).error.code, "unauthorized");
});
