import { assertEquals } from "@std/assert";
import { createSagaCase, executeSaga } from "./mod.ts";
import type { SagaCase, SagaStep, SagaStore } from "./mod.ts";

type StepName = "first" | "second";
type Context = { readonly values: readonly string[] };

const clock = { nowIso: () => "2026-05-25T14:00:00.000Z" };

function memoryStore(): {
  readonly store: SagaStore<SagaCase<StepName>>;
  readonly saved: readonly SagaCase<StepName>[];
} {
  const saved: SagaCase<StepName>[] = [];
  return {
    store: {
      save: (caseState) => {
        saved.push(caseState);
        return Promise.resolve();
      },
    },
    saved,
  };
}

Deno.test("executeSaga completes sequential steps and persists progress", async () => {
  const { store, saved } = memoryStore();
  const result = await executeSaga(
    { clock, store },
    createSagaCase("wf_1", ["first", "second"]),
    { values: [] },
    [
      appendStep("first", "a"),
      appendStep("second", "b"),
    ],
  );

  assertEquals(result.tag, "completed");
  assertEquals(result.context.values, ["a", "b"]);
  assertEquals(result.caseState.status, "completed");
  assertEquals(result.caseState.steps.map((step) => step.status), [
    "succeeded",
    "succeeded",
  ]);
  assertEquals(saved.at(-1)?.status, "completed");
});

Deno.test("executeSaga compensates succeeded steps in reverse on failure", async () => {
  const { store } = memoryStore();
  const result = await executeSaga(
    { clock, store },
    createSagaCase("wf_1", ["first", "second"]),
    { values: [] },
    [
      appendStep("first", "a", "undo-a"),
      {
        name: "second",
        run: (context) =>
          Promise.resolve({
            tag: "failed",
            context,
            detail: "second failed",
          }),
      },
    ],
  );

  assertEquals(result.tag, "compensated");
  assertEquals(result.context.values, ["a", "undo-a"]);
  assertEquals(result.caseState.status, "compensated");
  assertEquals(result.caseState.steps.map((step) => step.status), [
    "compensated",
    "failed",
  ]);
});

Deno.test("executeSaga refuses to re-drive a terminal case and returns its prior outcome", async () => {
  const { store } = memoryStore();
  const result = await executeSaga(
    { clock, store },
    {
      id: "wf_1",
      status: "compensated",
      steps: [
        { name: "first", status: "compensated" },
        { name: "second", status: "failed", detail: "second failed" },
      ],
    },
    { values: ["a", "undo-a"] },
    [
      appendStep("first", "a", "undo-a"),
      appendStep("second", "b"),
    ],
  );

  assertEquals(result.tag, "compensated");
  assertEquals(result.caseState.status, "compensated");
  assertEquals(result.context.values, ["a", "undo-a"]);
});

Deno.test("executeSaga throws if a step was left running on resume", async () => {
  const { store } = memoryStore();
  let threw = false;
  try {
    await executeSaga(
      { clock, store },
      {
        id: "wf_1",
        status: "running",
        steps: [
          { name: "first", status: "running" },
          { name: "second", status: "pending" },
        ],
      },
      { values: [] },
      [
        appendStep("first", "a"),
        appendStep("second", "b"),
      ],
    );
  } catch (cause) {
    threw = true;
    assertEquals(cause instanceof Error, true);
  }
  assertEquals(threw, true);
});

Deno.test("executeSaga resumes after already succeeded steps", async () => {
  const { store } = memoryStore();
  const result = await executeSaga(
    { clock, store },
    {
      id: "wf_1",
      status: "running",
      steps: [
        { name: "first", status: "succeeded" },
        { name: "second", status: "pending" },
      ],
    },
    { values: ["a"] },
    [
      appendStep("first", "should-not-run"),
      appendStep("second", "b"),
    ],
  );

  assertEquals(result.tag, "completed");
  assertEquals(result.context.values, ["a", "b"]);
});

function appendStep(
  name: StepName,
  value: string,
  compensation?: string,
): SagaStep<Context, StepName> {
  return {
    name,
    run: (context) =>
      Promise.resolve({
        tag: "ok",
        context: { values: [...context.values, value] },
      }),
    ...(compensation === undefined ? {} : {
      compensate: (context) =>
        Promise.resolve({
          tag: "ok" as const,
          context: { values: [...context.values, compensation] },
        }),
    }),
  };
}
