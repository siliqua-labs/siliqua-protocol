import type { Metadata } from "next";
import Link from "next/link";
import { Command, Rows } from "../../components/DocsBlocks";
import { ButtonLink, DataTable, Notice } from "../../components/primitives";
import { ThreeScene } from "../../components/three/ThreeScene";
import ui from "../../components/ui.module.css";
import styles from "../carat/docs/page.module.css";
import hero from "../exagium/page.module.css";

// Kept out of search results until the launch.
export const metadata: Metadata = {
  title: "Uncia",
  description:
    "Rent a GPU, run the open-weight model you choose, and keep your prompts between you and the machine.",
  robots: { index: false, follow: false },
};

// The same list as carat/uncia-models.ts, which pins the versions.
const MODELS = [
  ["Qwen/Qwen3-8B", "Apache-2.0", "16.4 GB", "4090"],
  ["Qwen/Qwen3-14B-AWQ", "Apache-2.0", "10.0 GB", "4090"],
  ["Qwen/Qwen3.8-27B-FP8", "Apache-2.0", "30.9 GB", "a100"],
  ["deepseek-ai/DeepSeek-R1-0528-Qwen3-8B", "MIT", "16.4 GB", "4090"],
  ["deepseek-ai/DeepSeek-R1-Distill-Qwen-14B", "MIT", "29.5 GB", "a100"],
  ["mistralai/Ministral-3-8B-Instruct-2512", "Apache-2.0", "10.4 GB", "4090"],
  ["mistralai/Ministral-3-14B-Instruct-2512", "Apache-2.0", "15.7 GB", "4090"],
] as const;

export default function UnciaPage() {
  return (
    <div className={ui.page}>
      <header
        className={hero.hero}
        style={{ maxWidth: 1160, marginInline: "auto", paddingBlock: "0 56px" }}
      >
        <div>
          <p className="label">
            <b style={{ color: "var(--em)" }}>■</b> CARAT UNCIA
          </p>
          <h1>
            Your model. Your GPU. No gatekeeper
            <span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p className={hero.lead}>
            One command rents a GPU with your agent&apos;s own wallet, loads the
            open-weight model you choose, and gives you an endpoint on your own
            computer. Siliqua never receives your prompts or the answers.
          </p>
          <div className={hero.actions}>
            <ButtonLink href="#setup" primary>
              Run a model
            </ButtonLink>
            <ButtonLink href="#privacy">Who sees what</ButtonLink>
          </div>
        </div>
        <figure className={hero.scale}>
          <ThreeScene
            kind="uncia"
            label="Your computer and your rented GPU, joined by an SSH tunnel. Prompts travel to the model on the GPU and answers come back."
            className={hero.stage}
            fallback={<p>The 3D picture needs WebGL.</p>}
          />
          <figcaption>
            Prompts go out, answers come back. Siliqua is not on this path.
          </figcaption>
        </figure>
      </header>

      <div className={styles.column}>
        <Notice tone="danger">
          This spends real money and a paid rental cannot be undone. Read the{" "}
          <Link href="/uncia/use">acceptable use</Link> page first.
        </Notice>

        <section id="setup" className={styles.part}>
          <h2>Run a model</h2>
          <p className={styles.kicker}>
            You need Node.js 22 or newer, OpenSSH (<code>ssh</code> and{" "}
            <code>ssh-keygen</code>) and USDG on Robinhood Chain.
          </p>
          <ol className={styles.steps}>
            <li>
              <h3>Create the agent wallet</h3>
              <p>
                This prints its address. Skip it if you already use Carat from a
                terminal.
              </p>
              <Command>npx -y siliqua-carat new</Command>
              <p className={styles.kicker}>
                The key is saved in <code>.carat/agent.env</code> in your home
                folder. Keep it private and back it up: it cannot be recovered.
              </p>
            </li>
            <li>
              <h3>Set the rules</h3>
              <p>
                This example allows 10 USDG in total, 3 per rental, up to 1.2
                times GRI, on an A100 or an RTX 4090.
              </p>
              <Command>npx -y siliqua-carat rules 10 3 1.2 a100,4090</Command>
              <p className={styles.kicker}>
                An RTX 4090 can be listed above 1.2 times GRI. Uncia then buys
                nothing and says so. To accept a higher price, raise the ceiling
                here and with <code>--ceiling</code>.
              </p>
            </li>
            <li>
              <h3>Fund it</h3>
              <p>
                Send USDG on Robinhood Chain to the address from step 1, or
                create a session with a total limit and an end date, as in the{" "}
                <Link href="/carat/docs#setup">Carat docs</Link>.
              </p>
            </li>
            <li>
              <h3>Start</h3>
              <Command>
                npx -y siliqua-carat uncia up --model Qwen/Qwen3.8-27B-FP8
                --gpu a100 --budget 2 --hours 1
              </Command>
              <p>
                Before it pays, it checks the licence, the size of the model,
                your budget and the price against GRI. Then it rents, installs
                the model server and prints the endpoint and a token. The token
                is shown once and is not saved.
              </p>
              <p className={styles.kicker}>
                In our tests on 29 December 2026 the model was ready after about
                4 minutes on an RTX 4090 and 9 minutes on an A100. This time is
                part of the rental you pay for.
              </p>
            </li>
            <li>
              <h3>Use it</h3>
              <p>
                Point any app that speaks the OpenAI API at the endpoint, with
                the token as the API key and the model id as the model name.
              </p>
              <Rows
                rows={[
                  ["Base URL", "http://127.0.0.1:8000/v1"],
                  ["API key", "The token that was printed"],
                  ["Model", "Qwen/Qwen3.8-27B-FP8"],
                ]}
              />
            </li>
            <li>
              <h3>Stop</h3>
              <Command>
                {
                  "npx -y siliqua-carat uncia status\nnpx -y siliqua-carat uncia down"
                }
              </Command>
              <p>
                <code>down</code> ends the rental and deletes the SSH key. If
                you forget it, the rental ends when the paid time is over.
              </p>
            </li>
          </ol>
        </section>

        <section id="options" className={styles.part}>
          <h2>Options of up</h2>
          <Rows
            rows={[
              ["--model", "A Hugging Face id. Required."],
              ["--gpu", "4090, a100 or h100. Required."],
              [
                "--budget",
                "Most USDG for this rental, fee included. Required.",
              ],
              [
                "--hours",
                "Whole hours, default 1. TensorGrid rents up to 2 at a time, Texel up to 24.",
              ],
              [
                "--ceiling",
                "Highest price as a multiple of GRI, default 1.2. It cannot go above your saved rules.",
              ],
              ["--port", "Port on your computer, default 8000."],
              [
                "--accept-licence",
                "Needed when the licence is missing, or is not Apache-2.0 or MIT.",
              ],
              [
                "--keep",
                "Leaves the machine running if the setup fails. By default it is stopped.",
              ],
            ]}
          />
        </section>

        <section id="models" className={styles.part}>
          <h2>Models</h2>
          <p>
            Each of these is pinned to one version. The smallest GPU leaves 20%
            on top of the weights for the context.
          </p>
          <DataTable caption="Models with a pinned version">
            <thead>
              <tr>
                <th>Model</th>
                <th>Licence</th>
                <th>Weights</th>
                <th>Smallest GPU</th>
              </tr>
            </thead>
            <tbody>
              {MODELS.map(([id, licence, size, gpu]) => (
                <tr key={id}>
                  <td>{id}</td>
                  <td>{licence}</td>
                  <td>{size}</td>
                  <td>{gpu}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <p style={{ marginTop: 16 }}>
            We have run Qwen3-8B and Qwen3.8-27B-FP8 ourselves. You can name any
            other public Hugging Face model with safetensors weights up to 35
            GB. Models that need a Hugging Face login do not work yet. You are
            responsible for the model you choose and its licence.
          </p>
        </section>

        <section id="privacy" className={styles.part}>
          <h2>Who sees what</h2>
          <Rows
            rows={[
              [
                "Only you",
                "The endpoint token and the private SSH key are made on your computer. Your prompts and answers travel through SSH, straight to the machine.",
              ],
              [
                "Siliqua",
                "The GPU, vendor, price, public SSH key, rental id and address of the machine, as with any Carat rental. Not the model, prompts, answers or token.",
              ],
              [
                "The GPU vendor",
                "Runs the hardware, so it is technically able to look inside the machine. Its own terms apply.",
              ],
              [
                "Hugging Face",
                "Your computer asks it for the size and licence, and the machine downloads the model from it.",
              ],
            ]}
          />
          <p>
            So this is private from Siliqua and from AI platforms. It is not
            private from the vendor, and it is not a sealed enclave.
          </p>
          <p className={styles.kicker}>
            The model API opens no network port on the machine and is reached
            only through SSH. Its usage statistics are off. On machines that
            come with Jupyter, Uncia stops it before the model is installed.
          </p>
        </section>

        <section id="cost" className={styles.part}>
          <h2>What it costs</h2>
          <p>
            The vendor&apos;s price for the hours you choose, paid in advance,
            plus a Carat fee of 2%. Stopping early does not send money back to
            your wallet: unused time stays as credit with the vendor, under the
            agent wallet. The <Link href="/carat/docs#stop">Carat docs</Link>{" "}
            explain how to take out what is left.
          </p>
          <p>
            A session on your smart account does not end with <code>down</code>.
            Only your own wallet can revoke it, on the{" "}
            <Link href="/carat#agent-session">Carat page</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
