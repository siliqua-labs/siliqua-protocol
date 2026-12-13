// Usage: node cli.ts <h100|h200|b200|b300|a100|4090> [ceiling, default 1.2] [hours, default 1]
import { getQuote, parseRequest } from "./service.ts";

const [gpu = "", ceiling, hours] = process.argv.slice(2);
console.log(
  JSON.stringify(
    JSON.parse(await getQuote(parseRequest(gpu, ceiling, hours))),
    null,
    2,
  ),
);
