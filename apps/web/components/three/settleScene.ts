// How a market settles, on the same table as the pool scene: one coin stack per side, and the
// losing stack flips over onto the winning one while the fee leaves between them.
import type * as THREE from "three";
import { type CoinPlan, type Side, settleMoment } from "../../lib/poolPreview";
import { rng } from "../../lib/rng";
import { ease, type SceneDef } from "./mount";
import { COIN_H, coinTable, STACK_STEP } from "./scenes";

const TAU = Math.PI * 2;
// Seconds for both results.
const LOOP = 12;
// Part of a move that one coin spends in the air; the others leave in turn.
const FLIGHT = 0.4;
const LIFT = 1.2;
const X: Record<Side, number> = { YES: -1.35, NO: 1.35 };

type Pile = {
  coins: THREE.Mesh[];
  homes: THREE.Vector3[];
  metal: THREE.Material;
  face: THREE.Mesh;
};

type SettleState = {
  group: THREE.Group;
  piles: Record<Side, Pile>;
  fee: THREE.Mesh;
  base: THREE.MeshPhysicalMaterial;
  yes: THREE.MeshPhysicalMaterial;
};

export function settleScene(plan: CoinPlan): SceneDef<SettleState> {
  return {
    aspect: 0.78,
    camera: { position: [0, 4.1, 10], lookAt: [0, 1.15, 0] },
    build(T, scene, track, key) {
      const table = coinTable(T, scene, track, key);
      // Seeded jitter so the stacks look hand placed.
      const r = rng(19);
      const pile = (
        side: Side,
        count: number,
        metal: THREE.Material,
        face: THREE.Mesh,
      ): Pile => {
        const homes: THREE.Vector3[] = [];
        const coins = Array.from({ length: count }, (_, i) => {
          const mesh = new T.Mesh(table.coin, metal);
          mesh.rotation.y = r() * TAU;
          mesh.castShadow = mesh.receiveShadow = true;
          homes.push(
            new T.Vector3(
              X[side] + (r() - 0.5) * 0.07,
              i * STACK_STEP,
              (r() - 0.5) * 0.07,
            ),
          );
          table.group.add(mesh);
          return mesh;
        });
        return { coins, homes, metal, face };
      };
      const piles = {
        YES: pile("YES", plan.yes, table.yes, table.faces[0]),
        NO: pile("NO", plan.no, table.no, table.faces[1]),
      };

      // The fee: one small amber coin of the same make.
      const fee = new T.Mesh(
        table.coin,
        track(
          new T.MeshPhysicalMaterial({
            color: new T.Color(0xee9b12).convertSRGBToLinear(),
            metalness: 0.85,
            roughness: 0.24,
            clearcoat: 1,
          }),
        ),
      );
      fee.castShadow = true;
      table.group.add(fee);

      return {
        group: table.group,
        piles,
        fee,
        base: table.base,
        yes: table.yes,
      };
    },
    frame({ group, piles, fee, base, yes }, f) {
      // Reduced motion draws one still frame of the current pools.
      const t = f.reduced ? 0 : f.time;
      const moment = settleMoment(t / LOOP);
      const winner = plan.winners?.[moment.half];
      const phase =
        !winner || !moment.lit ? "rest" : moment.half ? "second" : "first";
      if (f.host.dataset.phase !== phase) f.host.dataset.phase = phase;

      for (const { coins, homes, metal } of [piles.YES, piles.NO])
        coins.forEach((mesh, i) => {
          const home = homes[i];
          if (home) mesh.position.copy(home);
          mesh.rotation.x = 0;
          mesh.material = metal;
        });
      // The coin each engraved top sits on.
      const tops = {
        YES: piles.YES.coins.at(-1),
        NO: piles.NO.coins.at(-1),
      };

      if (winner) {
        const loser: Side = winner === "YES" ? "NO" : "YES";
        const from = piles[loser];
        const to = piles[winner];
        const count = from.coins.length;
        // Top coin first.
        for (let j = 0; j < count; j++) {
          const i = count - 1 - j;
          const mesh = from.coins[i];
          const home = from.homes[i];
          if (!mesh || !home) continue;
          const start = (j * (1 - FLIGHT)) / Math.max(1, count - 1);
          const a = Math.min(
            1,
            Math.max(0, (moment.progress - start) / FLIGHT),
          );
          if (a === 0) continue;
          const e = ease(a);
          const arc = Math.sin(e * Math.PI);
          const landing = (to.coins.length + j) * STACK_STEP;
          mesh.position.set(
            home.x + (X[winner] - X[loser]) * e,
            home.y + (landing - home.y) * e + arc * LIFT,
            home.z + arc * 0.35,
          );
          // Flat again on landing; it takes the winner's metal halfway through the flip.
          mesh.rotation.x = e * TAU;
          if (e > 0.5) mesh.material = to.metal;
          tops[loser] = from.coins[i - 1];
          // Not exactly 1: the last coin's start leaves a rounding error at full progress.
          if (a > 0.999) tops[winner] = mesh;
        }
      }

      for (const side of ["YES", "NO"] as const) {
        const { face } = piles[side];
        const top = tops[side];
        face.visible = top !== undefined;
        if (top) {
          face.position.copy(top.position);
          face.position.y += COIN_H - 0.011;
        }
      }

      const q = Math.min(1, Math.max(0, (moment.progress - 0.25) / 0.65));
      fee.visible = winner !== undefined && moment.forward && q > 0 && q < 1;
      fee.position.set(0, 3.5 - q * q * 3.1, q * 2);
      fee.rotation.set(q * 9, 0, q * 4);
      fee.scale.setScalar(0.4 * Math.min(1, q * 6, (1 - q) * 6));

      const pulse = f.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.5);
      base.emissiveIntensity = piles.YES.coins.length ? 0.45 + pulse * 0.45 : 0;
      yes.emissiveIntensity = 0.04 + pulse * 0.12;
      group.rotation.y = 0.12 + Math.sin(t * 0.25) * 0.1 + f.pointer.x * 0.3;
    },
  };
}
