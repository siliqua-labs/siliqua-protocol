// Carat Uncia: rents a GPU with the agent wallet, runs an open-weight model on it and forwards it
// to this computer. Prompts, answers, the endpoint token and the private SSH key stay between this
// computer and the machine; the Carat server only sees an ordinary rental.
// The vendors take no container image, so vLLM is installed over SSH in a pinned version.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import type { openAgent } from "./agent.ts";
import { toMicro } from "./quote.ts";
import { readSsh, type Ssh } from "./texel.ts";
import { MODELS } from "./uncia-models.ts";

const VLLM_VERSION = "0.36.0";
const UV_VERSION = "0.14.0";
// In a folder only the renter's user can open.
const REMOTE_FOLDER = "/tmp/uncia";
const REMOTE_SOCKET = `${REMOTE_FOLDER}/server.sock`;
const GB = 1_000_000_000;
const USE_PAGE = "https://siliqua.tech/uncia/use";
// Smallest first, so a refusal can name the next class up.
const VRAM_GB = { "4090": 24, a100: 80, h100: 80 } as const;
type Gpu = keyof typeof VRAM_GB;
// Texel gives 50 GB. vLLM with its CUDA libraries needs the rest.
const MOST_WEIGHTS_GB = 35;
const OPEN_LICENCES = ["apache-2.0", "mit"];
const BOOT_MS = 15 * 60_000;
const LOAD_MS = 20 * 60_000;

type Agent = Pick<
  ReturnType<typeof openAgent>,
  "address" | "rent" | "status" | "stop"
>;
type Session = {
  jobId: number;
  model: string;
  port: number;
  tunnelPid?: number;
};
export type Model = {
  id: string;
  revision: string;
  licence: string | null;
  bytes: number;
};

export async function readModel(id: string, send = fetch): Promise<Model> {
  // Both end up in a shell command on the machine.
  if (!/^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/.test(id))
    throw new Error("--model must be a Hugging Face id such as Qwen/Qwen3-8B");
  const pinned = MODELS[id];
  const response = await send(
    `https://huggingface.co/api/models/${id}${pinned ? `/revision/${pinned}` : ""}?blobs=true`,
    { signal: AbortSignal.timeout(30_000) },
  );
  if (!response.ok)
    throw new Error(`Hugging Face answered ${response.status} for ${id}`);
  const { sha, gated, cardData, siblings } = (await response.json()) as {
    sha: string;
    gated?: boolean | string;
    cardData?: { license?: unknown };
    siblings: { rfilename: string; size?: number }[];
  };
  if (!/^[0-9a-f]{40}$/.test(sha))
    throw new Error("Hugging Face gave no revision");
  if (gated)
    throw new Error(`${id} needs a Hugging Face login, which is not supported`);
  // "consolidated" files repeat the same weights in another layout and are not downloaded.
  const bytes = siblings
    .filter(
      ({ rfilename }) =>
        rfilename.endsWith(".safetensors") &&
        !rfilename.startsWith("consolidated"),
    )
    .reduce((sum, { size }) => sum + (size ?? 0), 0);
  if (bytes === 0) throw new Error(`${id} has no safetensors weights`);
  const licence = cardData?.license;
  return {
    id,
    revision: sha,
    licence: typeof licence === "string" ? licence : null,
    bytes,
  };
}

export function checkLicence(model: Model, accepted: boolean): void {
  if (accepted || OPEN_LICENCES.includes(model.licence ?? "")) return;
  throw new Error(
    `the licence of ${model.id} is ${model.licence ?? "missing"}: read its model card, then add --accept-licence`,
  );
}

export function checkFit({ id, bytes }: Model, gpu: Gpu): void {
  const size = (bytes / GB).toFixed(1);
  if (bytes > MOST_WEIGHTS_GB * GB)
    throw new Error(
      `${id} is ${size} GB: the rented disk has room for ${MOST_WEIGHTS_GB} GB of weights, choose a smaller or quantised build`,
    );
  // 20% on top of the weights, for the context.
  const fits = (vram: number) => bytes * 1.2 <= vram * GB;
  if (fits(VRAM_GB[gpu])) return;
  const larger = Object.entries(VRAM_GB).find(([, vram]) => fits(vram))?.[0];
  throw new Error(
    `${id} is ${size} GB and does not fit ${gpu} (${VRAM_GB[gpu]} GB)${larger ? `: use --gpu ${larger}` : ""}`,
  );
}

export function parseUp(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      model: { type: "string" },
      gpu: { type: "string" },
      budget: { type: "string" },
      hours: { type: "string", default: "1" },
      ceiling: { type: "string", default: "1.2" },
      port: { type: "string", default: "8000" },
      "accept-licence": { type: "boolean", default: false },
      keep: { type: "boolean", default: false },
    },
  });
  const { model, gpu, budget, hours, ceiling, port } = values;
  if (!model || !gpu || !budget)
    throw new Error("up needs --model, --gpu and --budget");
  if (!Object.hasOwn(VRAM_GB, gpu))
    throw new Error(`--gpu must be one of ${Object.keys(VRAM_GB).join(", ")}`);
  if (!/^\d{1,3}(\.\d{1,6})?$/.test(budget) || toMicro(budget) === 0n)
    throw new Error("--budget must be a USDG amount such as 5");
  if (!/^\d{1,2}$/.test(hours) || Number(hours) < 1 || Number(hours) > 24)
    throw new Error("--hours must be a whole number from 1 to 24");
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(ceiling))
    throw new Error("--ceiling must be a multiple of GRI such as 1.2");
  if (!/^\d{4,5}$/.test(port) || Number(port) > 65_535)
    throw new Error("--port must be a number from 1000 to 65535");
  return {
    model,
    gpu: gpu as Gpu,
    hours: Number(hours),
    ceiling,
    port: Number(port),
    limits: {
      maxMicro: toMicro(budget),
      ceilingBps: toMicro(ceiling) / 100n,
    },
    acceptLicence: values["accept-licence"],
    keep: values.keep,
  };
}

// Sent on stdin, so the token never shows in a process list. vLLM checks the token on /v1 only and
// leaves other paths open, and Texel's machines run an nginx that republishes local ports such as
// 8000 on every interface. So it listens on a Unix socket, which only SSH reaches. The
// GLOO and HOST_IP settings keep its worker ports off the public address, seen open at TensorGrid.
export function setupScript(model: Model, token: string): string {
  return `set -euo pipefail
umask 077
# The vendor starts Jupyter, and whoever holds the rental id can read its token.
pkill -f jupyter || true
sleep 2
if pgrep -f jupyter >/dev/null; then echo "Jupyter is still running" >&2; exit 1; fi
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
mkdir -m 700 ${REMOTE_FOLDER}
mkdir -p "$HOME/uncia"
cd "$HOME/uncia"
df -h . | tail -1
export UV_NO_CACHE=1 HF_HUB_DISABLE_TELEMETRY=1
curl -LsSf https://astral.sh/uv/${UV_VERSION}/install.sh | env UV_INSTALL_DIR="$PWD/bin" UV_NO_MODIFY_PATH=1 sh
bin/uv venv --managed-python --python 3.12 venv
bin/uv pip install --python venv/bin/python --torch-backend=auto vllm==${VLLM_VERSION}
venv/bin/hf download ${model.id} --revision ${model.revision} --local-dir model --exclude "consolidated*" --exclude "original/*" --exclude "*.pth" --exclude "*.gguf"
test -f model/config.json
VLLM_API_KEY=${token} VLLM_NO_USAGE_STATS=1 GLOO_SOCKET_IFNAME=lo VLLM_HOST_IP=127.0.0.1 HF_HUB_OFFLINE=1 setsid nohup venv/bin/vllm serve "$PWD/model" --served-model-name ${model.id} --uds ${REMOTE_SOCKET} --max-model-len auto >server.log 2>&1 </dev/null &
`;
}

const say = (line: string) => console.error(line);

const home = () => join(homedir(), ".carat", "uncia");
const files = (folder: string) => ({
  key: join(folder, "key"),
  hosts: join(folder, "known_hosts"),
  session: join(folder, "session.json"),
});

const sshArgs = (folder: string, { user, host, port }: Ssh) => [
  "-i",
  files(folder).key,
  "-p",
  String(port),
  "-o",
  "IdentitiesOnly=yes",
  "-o",
  "BatchMode=yes",
  "-o",
  "StrictHostKeyChecking=accept-new",
  "-o",
  `UserKnownHostsFile="${files(folder).hosts}"`,
  "-o",
  "ConnectTimeout=20",
  "-o",
  "ServerAliveInterval=15",
  `${user}@${host}`,
];

function newKey(folder: string): string {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const { key, hosts } = files(folder);
  for (const file of [key, `${key}.pub`, hosts]) rmSync(file, { force: true });
  const made = spawnSync(
    "ssh-keygen",
    ["-q", "-t", "ed25519", "-N", "", "-C", "uncia", "-f", key],
    { encoding: "utf8" },
  );
  if (made.error || made.status !== 0)
    throw new Error(
      `ssh-keygen failed, is OpenSSH installed? ${made.error?.message ?? made.stderr}`,
    );
  return readFileSync(`${key}.pub`, "utf8").trim();
}

function remote(folder: string, ssh: Ssh, script: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn("ssh", [...sshArgs(folder, ssh), "bash -s"], {
      // What the machine prints is progress; stdout carries the result only.
      stdio: ["pipe", process.stderr, process.stderr],
    });
    child.on("error", reject);
    // A refused connection closes stdin early; the exit code tells it.
    child.stdin.on("error", (error) => say(`ssh: ${error.message}`));
    child.on("close", (code) => resolve(code ?? 1));
    child.stdin.end(script);
  });
}

function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

function openTunnel(folder: string, ssh: Ssh, port: number): number {
  const child = spawn(
    "ssh",
    [
      "-N",
      "-o",
      "ExitOnForwardFailure=yes",
      "-L",
      `127.0.0.1:${port}:${REMOTE_SOCKET}`,
      ...sshArgs(folder, ssh),
    ],
    { detached: true, stdio: "ignore", windowsHide: true },
  );
  child.on("error", (error) => say(`tunnel: ${error.message}`));
  child.unref();
  if (!child.pid) throw new Error("the SSH tunnel did not start");
  return child.pid;
}

const healthy = (port: number) =>
  fetch(`http://127.0.0.1:${port}/health`, {
    signal: AbortSignal.timeout(5_000),
  }).then(
    ({ ok }) => ok,
    // Not up yet, or gone: the caller shows or retries it.
    () => false,
  );

async function waitForSsh(agent: Agent, jobId: number): Promise<Ssh> {
  const until = Date.now() + BOOT_MS;
  while (Date.now() < until) {
    const { jobs } = await agent.status();
    const job = (jobs as { id: number; ssh?: unknown }[]).find(
      ({ id }) => id === jobId,
    );
    if (!job) throw new Error("the rental ended before the machine was ready");
    // Checked again here: these go into a command on this computer.
    const ssh = readSsh(job.ssh, "the vendor");
    if (ssh) return ssh;
    await sleep(5_000);
  }
  throw new Error("the machine did not become ready in time");
}

const readSession = (folder: string): Session | undefined =>
  existsSync(files(folder).session)
    ? JSON.parse(readFileSync(files(folder).session, "utf8"))
    : undefined;

function saveSession(folder: string, session: Session) {
  writeFileSync(files(folder).session, JSON.stringify(session), {
    mode: 0o600,
  });
}

export async function up(
  agent: Agent,
  args: string[],
  folder = home(),
  send = fetch,
) {
  const wanted = parseUp(args);
  const open = readSession(folder);
  if (open)
    throw new Error(
      `rental ${open.jobId} is still recorded: run "uncia down" first`,
    );
  say(`acceptable use: ${USE_PAGE}`);
  const model = await readModel(wanted.model, send);
  say(
    `${model.id}: licence ${model.licence ?? "missing"}, ${(model.bytes / GB).toFixed(1)} GB`,
  );
  checkLicence(model, wanted.acceptLicence);
  checkFit(model, wanted.gpu);
  if (!(await portIsFree(wanted.port)))
    throw new Error(`port ${wanted.port} is in use: choose another --port`);
  const sshKey = newKey(folder);

  // Nothing is paid before this line.
  const rented = await agent.rent(
    { gpu: wanted.gpu, hours: wanted.hours, sshKey },
    wanted.limits,
  );
  const jobId = Math.max(
    ...(rented.jobs as { id: number }[]).map(({ id }) => id),
  );
  const session: Session = { jobId, model: model.id, port: wanted.port };
  saveSession(folder, session);
  say(
    `rental ${jobId} at ${rented.vendor} for ${rented.ratioBps / 10_000}x GRI, waiting for the machine`,
  );

  try {
    const ssh = await waitForSsh(agent, jobId);
    const token = randomBytes(32).toString("hex");
    say("installing vLLM and downloading the model, this takes some minutes");
    const code = await remote(folder, ssh, setupScript(model, token));
    if (code !== 0) throw new Error(`the setup failed (${code})`);
    session.tunnelPid = openTunnel(folder, ssh, wanted.port);
    saveSession(folder, session);
    say("loading the model");
    const until = Date.now() + LOAD_MS;
    while (!(await healthy(wanted.port))) {
      const alive = await remote(
        folder,
        ssh,
        'pgrep -f "vllm serve" >/dev/null || { tail -n 40 "$HOME/uncia/server.log"; exit 1; }',
      );
      if (alive !== 0) throw new Error("the model server stopped");
      if (Date.now() > until) throw new Error("the model did not load in time");
      await sleep(5_000);
    }
    return {
      rental: jobId,
      vendor: rented.vendor,
      vsGri: rented.ratioBps / 10_000,
      priceMicro: rented.priceMicro,
      feeMicro: rented.feeMicro,
      model: model.id,
      endpoint: `http://127.0.0.1:${wanted.port}/v1`,
      token,
    };
  } catch (error) {
    if (wanted.keep) {
      say(`rental ${jobId} is still running: end it with "uncia down"`);
      throw error;
    }
    say(`stopping rental ${jobId}`);
    await down(agent, folder);
    throw error;
  }
}

export async function status(agent: Agent, folder = home()) {
  const session = readSession(folder);
  if (!session) return { running: false };
  const { jobs } = await agent.status();
  const job = (jobs as { id: number; secondsLeft: number }[]).find(
    ({ id }) => id === session.jobId,
  );
  return {
    running: job !== undefined,
    rental: session.jobId,
    model: session.model,
    secondsLeft: job?.secondsLeft ?? 0,
    endpoint: `http://127.0.0.1:${session.port}/v1`,
    healthy: await healthy(session.port),
  };
}

export async function down(agent: Agent, folder = home()) {
  const session = readSession(folder);
  if (!session) throw new Error("no Uncia rental is recorded here");
  // After a restart of this computer the number may belong to another program, so the tunnel is
  // ended only while it answers. Otherwise it closes by itself when the machine goes away.
  const open = await healthy(session.port);
  const { jobs } = await agent.status();
  // The monitor or the vendor may have ended it first.
  if ((jobs as { id: number }[]).some(({ id }) => id === session.jobId))
    await agent.stop(session.jobId);
  if (open && session.tunnelPid) {
    try {
      process.kill(session.tunnelPid);
    } catch (error) {
      // It may have closed with the machine just now.
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }
  // Last, so a failed stop can be tried again.
  rmSync(folder, { recursive: true, force: true });
  return {
    stopped: session.jobId,
    note: "Unused paid time stays as credit at the vendor. A session on your smart account runs until it expires; only your own wallet can revoke it, on the Carat page.",
  };
}

export async function runUncia(
  agent: Agent,
  [command, ...args]: string[],
): Promise<unknown> {
  if (command === "up") return up(agent, args);
  if (command === "status") return status(agent);
  if (command === "down") return down(agent);
  throw new Error(
    `uncia commands: up status down\nmodels: ${Object.keys(MODELS).join(", ")}`,
  );
}
