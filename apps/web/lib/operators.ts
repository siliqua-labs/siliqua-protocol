// Who runs each oracle operator. The chain knows only the address; the names are published by us.
const TEAM = "Siliqua";
const RUN_BY: Record<string, string> = {
  "0x410885b7d802d0823a0391da7f9a5609f01851af": TEAM,
  "0x7a324b340da9ea8c3ecf8f40e2e057ce4c7c9d62": TEAM,
  "0x1defe68b4b385d0d1b49363842fa2289cafdffee": TEAM,
  "0x775005ee410ecdfb0d3baaea1eb6d66c9928eb19": "Bell",
  "0xafe3cf134fd085e703f427b6c081e4e8fab72e44": "HEPH",
};

export const operatorRunBy = (address: string): string | null =>
  RUN_BY[address.toLowerCase()] ?? null;

export const isTeamOperator = (address: string): boolean =>
  operatorRunBy(address) === TEAM;

/** Team operators first, then the other named operators, then any address we have not named. */
export function sortOperators<T extends { address: string }>(
  operators: readonly T[],
): T[] {
  const rank = ({ address }: T) =>
    isTeamOperator(address) ? 0 : operatorRunBy(address) ? 1 : 2;
  return [...operators].sort((a, b) => rank(a) - rank(b));
}
