import { createHandler, createInMemoryOrderStore, systemClock } from "./server.ts";
import { exampleOrder } from "../src/order-workflow.tsx";

const port = Number(Deno.env.get("PORT") ?? "8000");

Deno.serve(
  { port },
  createHandler({
    clock: systemClock,
    store: createInMemoryOrderStore([exampleOrder]),
  }),
);
