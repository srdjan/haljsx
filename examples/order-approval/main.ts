import { createHandler } from "./server.tsx";
import { createInMemoryOrderStore } from "./adapters/in-memory-store.ts";
import { systemClock } from "./adapters/system-clock.ts";
import { exampleOrder } from "./fixtures.ts";

const port = parsePort(Deno.env.get("PORT"));

Deno.serve(
  { port },
  createHandler({
    clock: systemClock,
    store: createInMemoryOrderStore([exampleOrder]),
  }),
);

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim().length === 0) {
    return 8000;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Invalid PORT '${raw}': must be an integer between 0 and 65535.`);
  }
  return parsed;
}
