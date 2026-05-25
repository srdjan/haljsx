import { createOrderWorkflowResource, exampleOrder } from "./order-workflow.tsx";

console.log(JSON.stringify(createOrderWorkflowResource(exampleOrder), null, 2));
