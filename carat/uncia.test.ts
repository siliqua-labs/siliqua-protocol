import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  checkFit,
  checkLicence,
  down,
  type Model,
  parseUp,
  readModel,
  setupScript,
  up,
} from "./uncia.ts";
import { MODELS } from "./uncia-models.ts";

const REVISION = "a".repeat(40);
const model = (gigabytes: number, licence: string | null = "mit"): Model => ({
  id: "some/model",
  revision: REVISION,
  licence,
  bytes: gigabytes * 1e9,
});
const hub = (answer: object, asked: string[] = []) =>
  (async (url: string) => {
    asked.push(url);
    return Response.json({ sha: REVISION, siblings: [], ...answer });
  }) as unknown as typeof fetch;
const agentWith = (jobs: object[], calls: string[] = []) =>
  ({
    address: "0x",
    rent: async () => {
      calls.push("rent");
      throw new Error("nothing rented: test");
    },
    status: async () => ({ jobs }),
    stop: async (id: number) => {
      calls.push(`stop ${id}`);
    },
  }) as unknown as Parameters<typeof down>[0];
const UP = ["--model", "some/model", "--gpu", "4090", "--budget", "5"];

test("the size counts the weights that are downloaded, once", async () => {
  const found = await readModel(
    "some/model",
    hub({
      cardData: { license: "apache-2.0" },
      siblings: [
        { rfilename: "model-1.safetensors", size: 7 },
        { rfilename: "model-2.safetensors", size: 5 },
        { rfilename: "consolidated.safetensors", size: 12 },
        { rfilename: "README.md", size: 99 },
      ],
    }),
  );
  assert.equal(found.bytes, 12);
  assert.equal(found.licence, "apache-2.0");
});

test("a listed model is read at its pinned revision", async () => {
  const [[id, revision]] = Object.entries(MODELS) as [[string, string]];
  const asked: string[] = [];
  await assert.rejects(readModel(id, hub({}, asked)), /no safetensors/);
  assert.match(asked[0] as string, new RegExp(`/revision/${revision}\\?`));
});

test("a model id that could carry a shell command is refused unasked", async () => {
  const asked: string[] = [];
  for (const id of ["a/b;id", "a/$(id)", "../x", "a/b c", "-a/b", "a/b\nid"])
    await assert.rejects(readModel(id, hub({}, asked)), /--model must be/);
  assert.equal(asked.length, 0);
});

test("gated models and unreadable revisions are refused", async () => {
  await assert.rejects(readModel("a/b", hub({ gated: "auto" })), /login/);
  await assert.rejects(readModel("a/b", hub({ sha: "main" })), /no revision/);
});

test("the fit check adds 20% and names the next class up", () => {
  checkFit(model(20), "4090");
  assert.throws(() => checkFit(model(20.1), "4090"), /use --gpu a100/);
  checkFit(model(35), "a100");
  assert.throws(() => checkFit(model(35.1), "h100"), /disk/);
});

test("a missing or restricted licence needs the flag", () => {
  checkLicence(model(1, "apache-2.0"), false);
  assert.throws(() => checkLicence(model(1, null), false), /missing/);
  assert.throws(() => checkLicence(model(1, "llama3"), false), /llama3/);
  checkLicence(model(1, "llama3"), true);
});

test("up reads its limits exactly and refuses bad ones", () => {
  const { limits, hours } = parseUp([...UP, "--ceiling", "1.5"]);
  assert.deepEqual(limits, { maxMicro: 5_000_000n, ceilingBps: 15_000n });
  assert.equal(hours, 1);
  for (const bad of [
    ["--hours", "0"],
    ["--hours", "1.5"],
    ["--ceiling", "x"],
    ["--port", "80"],
    ["--gpu", "h200"],
    ["--budget", "0"],
  ])
    assert.throws(() => parseUp([...UP, ...bad]));
});

test("the server opens no port and reports nothing", () => {
  const script = setupScript(model(1), "secret");
  assert.match(script, /mkdir -m 700 \/tmp\/uncia\n/);
  assert.match(script, /--uds \/tmp\/uncia\/server\.sock /);
  assert.doesNotMatch(script, /--host|--port/);
  assert.match(
    script,
    /VLLM_NO_USAGE_STATS=1 GLOO_SOCKET_IFNAME=lo VLLM_HOST_IP=127\.0\.0\.1/,
  );
  assert.doesNotMatch(script, /--api-key|trust-remote-code|log-requests/);
});

test("a model that does not fit, or an open session, never reaches the payment", async () => {
  const folder = mkdtempSync(join(tmpdir(), "uncia-"));
  const calls: string[] = [];
  const big = hub({
    cardData: { license: "mit" },
    siblings: [{ rfilename: "m.safetensors", size: 30e9 }],
  });
  await assert.rejects(up(agentWith([], calls), UP, folder, big), /not fit/);
  writeFileSync(join(folder, "session.json"), '{"jobId":7}');
  await assert.rejects(up(agentWith([], calls), UP, folder, big), /rental 7/);
  assert.deepEqual(calls, []);
  rmSync(folder, { recursive: true });
});

test("down stops the rental, then forgets the key", async () => {
  const folder = mkdtempSync(join(tmpdir(), "uncia-"));
  writeFileSync(join(folder, "key"), "private");
  writeFileSync(join(folder, "session.json"), '{"jobId":7}');
  const failing = {
    ...agentWith([{ id: 7 }]),
    stop: async () => {
      throw new Error("vendor down");
    },
  };
  await assert.rejects(down(failing, folder), /vendor down/);
  assert.ok(existsSync(join(folder, "key")));

  const calls: string[] = [];
  await down(agentWith([{ id: 7 }], calls), folder);
  assert.deepEqual(calls, ["stop 7"]);
  assert.ok(!existsSync(folder));
});
