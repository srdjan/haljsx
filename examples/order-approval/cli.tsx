import { exampleOrder } from "./fixtures.ts";
import { createOrderWorkflowResource } from "./render.tsx";

console.log(JSON.stringify(createOrderWorkflowResource(exampleOrder), null, 2));
