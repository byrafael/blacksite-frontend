import { describe, expect, it } from "vitest";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { buildAgentTree, threadStatus } from "./AgentTree";

function thread(
  id: string,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  return {
    id: id as EnvironmentThreadShell["id"],
    environmentId: "environment-1" as EnvironmentThreadShell["environmentId"],
    projectId: "project-1" as EnvironmentThreadShell["projectId"],
    title: id,
    updatedAt: "2026-12-28T12:00:00.000Z",
    lineage: {
      parentThreadId: null,
      relationshipToParent: null,
      rootThreadId: id,
    },
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    remoteWorking: false,
    ...overrides,
  } as EnvironmentThreadShell;
}

describe("AgentTree", () => {
  it("groups threads by state and nests children under their parent", () => {
    const groups = buildAgentTree([
      thread("recent"),
      thread("working", { remoteWorking: true }),
      thread("attention", { hasPendingUserInput: true }),
      thread("child", {
        lineage: {
          parentThreadId: "working" as EnvironmentThreadShell["id"],
          relationshipToParent: "subagent",
          rootThreadId: "working" as EnvironmentThreadShell["id"],
        },
      }),
    ]);

    expect(
      groups.find((group) => group.id === "working")?.nodes.map((node) => node.thread.id),
    ).toEqual(["working"]);
    expect(
      groups.find((group) => group.id === "attention")?.nodes.map((node) => node.thread.id),
    ).toEqual(["attention"]);
    expect(
      groups.find((group) => group.id === "recent")?.nodes.map((node) => node.thread.id),
    ).toEqual(["recent"]);
    expect(groups.find((group) => group.id === "working")?.nodes[0]?.children[0]?.thread.id).toBe(
      "child",
    );
  });

  it("prioritizes attention over working state", () => {
    expect(
      threadStatus(
        thread("blocked", {
          remoteWorking: true,
          hasPendingApprovals: true,
        }),
      ),
    ).toBe("attention");
  });
});
