import { config } from "./config.js";

export const debug = (message: string, ...optionalParams: unknown[]) => {
  if (config.debug) {
    console.debug(message, ...optionalParams);
  }
};

/** Rotunjire la 2 zecimale (lei). */
export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Rata lunara pentru un credit cu rate egale (formula anuitatii). */
export const rataLunara = (suma: number, dobandaAnuala: number, luni: number): number => {
  const r = dobandaAnuala / 100 / 12;
  if (r === 0) return suma / luni;
  return (suma * r) / (1 - Math.pow(1 + r, -luni));
};

/** Raspuns text pentru un tool MCP. */
export const textResult = (data: unknown) => ({
  content: [
    {
      type: "text" as const,
      text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
    },
  ],
});
