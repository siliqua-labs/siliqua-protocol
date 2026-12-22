import { formatInt } from "../lib/format";
import type { RouterTotals } from "../lib/routerFeed";
import { DataTable } from "./primitives";

export function RouterTotalsTable({ totals }: { totals: RouterTotals }) {
  const rows: [string, string][] = [
    [
      "Fills",
      `${formatInt(totals.fills)}, ${formatInt(totals.teamFills)} of them by the team`,
    ],
    ["Hosted routes", formatInt(totals.agentRoutes)],
    ["GPU-hours", (Number(totals.gpuSeconds) / 3600).toFixed(2)],
    ["USDG paid to vendors", (Number(totals.usdgPaidMicro) / 1e6).toFixed(3)],
    [
      "Median price against GRI, team fills left out",
      totals.medianVsGriBps === null
        ? "no outside fill yet"
        : `${(Number(totals.medianVsGriBps) / 100).toFixed(1)}%`,
    ],
    ["Failovers saved", formatInt(totals.failoversSaved)],
    ["Agents", formatInt(totals.agents)],
  ];
  return (
    <DataTable caption="Totals">
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
