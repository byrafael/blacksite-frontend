import { ChevronDownIcon } from "~/classicIcons";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { msg, type Msg, useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import {
  THREAD_DETAILS_PANEL_ROW_CLASS,
  THREAD_DETAILS_PANEL_ROW_CONTENT_CLASS,
} from "./threadDetailsPanelStyles";

type AgentTreeStatus = "working" | "attention" | "recent";
type AgentTreeNode = {
  thread: EnvironmentThreadShell;
  key: string;
  status: AgentTreeStatus;
  children: AgentTreeNode[];
};
type AgentTreeGroup = {
  id: AgentTreeStatus;
  label: string | Msg;
  nodes: AgentTreeNode[];
};

type AgentTreeProps = {
  threads: readonly EnvironmentThreadShell[];
  activeThreadKey: string | null;
  onOpenThread?: (thread: EnvironmentThreadShell) => void;
};

const GROUPS: readonly Pick<AgentTreeGroup, "id" | "label">[] = [
  { id: "working", label: msg("Working") },
  { id: "attention", label: msg("Needs attention") },
  { id: "recent", label: msg("Recent") },
];
const GROUP_STORAGE_KEY = "blacksite:agent-tree:groups";

function readGroupState(): Record<AgentTreeStatus, boolean> {
  try {
    const parsed = JSON.parse(localStorage.getItem(GROUP_STORAGE_KEY) ?? "null");
    if (parsed && typeof parsed === "object") {
      return {
        working: parsed.working !== false,
        attention: parsed.attention !== false,
        recent: parsed.recent !== false,
      };
    }
  } catch {
    // Use the defaults below when storage contains invalid data.
  }
  return { working: true, attention: true, recent: true };
}

function threadStatus(thread: EnvironmentThreadShell): AgentTreeStatus {
  if (
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    (thread.pendingGuestMessageCount ?? 0) > 0 ||
    thread.pendingSubagentRequest != null
  ) {
    return "attention";
  }
  return isThreadWorking(thread) || thread.remoteWorking === true ? "working" : "recent";
}

function buildAgentTree(threads: readonly EnvironmentThreadShell[]): AgentTreeGroup[] {
  const nodes: AgentTreeNode[] = threads.map((thread) => ({
    thread,
    key: scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
    status: threadStatus(thread),
    children: [],
  }));
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const roots: AgentTreeNode[] = [];
  for (const node of nodes) {
    const parentId = node.thread.lineage.parentThreadId;
    const parentKey =
      parentId === null || parentId === undefined
        ? null
        : scopedThreadKey(scopeThreadRef(node.thread.environmentId, parentId));
    const parent = parentKey === null ? undefined : byKey.get(parentKey);
    if (parent === undefined || parent === node) roots.push(node);
    else parent.children.push(node);
  }

  return GROUPS.map((group) => ({
    ...group,
    nodes: roots
      .filter((node) => node.status === group.id)
      .sort((left, right) => right.thread.updatedAt.localeCompare(left.thread.updatedAt)),
  }));
}

function AgentTreeNodeRow({
  node,
  activeThreadKey,
  onOpenThread,
  depth,
}: {
  node: AgentTreeNode;
  activeThreadKey: string | null;
  onOpenThread: (thread: EnvironmentThreadShell) => void;
  depth: number;
}) {
  const gt = useGT();
  const isActive = node.key === activeThreadKey;
  return (
    <li role="treeitem" aria-level={depth} aria-current={isActive ? "page" : undefined}>
      <button
        type="button"
        data-testid={`agent-tree-node-${node.thread.id}`}
        className={cn(
          THREAD_DETAILS_PANEL_ROW_CLASS,
          "min-w-0 text-xs",
          isActive && "bg-black/[0.035] dark:bg-white/[0.08]",
          depth > 1 && "ms-3 border-s border-border/65 ps-2",
        )}
        onClick={() => onOpenThread(node.thread)}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full bg-muted-foreground/50",
            node.status === "working" && "bg-success",
            node.status === "attention" && "bg-warning",
          )}
        />
        <span className="min-w-0 flex-1 truncate">{node.thread.title || gt`Untitled agent`}</span>
        {node.children.length > 0 ? (
          <span className="shrink-0 text-2xs text-muted-foreground">{node.children.length}</span>
        ) : null}
      </button>
      {node.children.length > 0 ? (
        <ul role="group" className="m-0 list-none space-y-px p-0">
          {node.children.map((child) => (
            <AgentTreeNodeRow
              key={child.key}
              node={child}
              activeThreadKey={activeThreadKey}
              onOpenThread={onOpenThread}
              depth={depth + 1}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function AgentTreeGroupSection({
  group,
  expanded,
  onToggle,
  activeThreadKey,
  onOpenThread,
}: {
  group: AgentTreeGroup;
  expanded: boolean;
  onToggle: () => void;
  activeThreadKey: string | null;
  onOpenThread: (thread: EnvironmentThreadShell) => void;
}) {
  const m = useMessages();
  if (group.nodes.length === 0) return null;
  return (
    <li className="space-y-px" role="presentation">
      <button
        type="button"
        className={cn(THREAD_DETAILS_PANEL_ROW_CLASS, "text-xs")}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <ChevronDownIcon className={cn("size-4 transition-transform", !expanded && "-rotate-90")} />
        <span>{m(group.label)}</span>
        <span className="ms-auto tabular-nums text-muted-foreground">{group.nodes.length}</span>
      </button>
      {expanded ? (
        <ul role="group" className="m-0 list-none space-y-px p-0 ps-2">
          {group.nodes.map((node) => (
            <AgentTreeNodeRow
              key={node.key}
              node={node}
              activeThreadKey={activeThreadKey}
              onOpenThread={onOpenThread}
              depth={1}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function AgentTree({ threads, activeThreadKey, onOpenThread }: AgentTreeProps): ReactNode {
  const gt = useGT();
  const groups = buildAgentTree(threads);
  const openThread = onOpenThread ?? (() => undefined);
  const [expandedGroups, setExpandedGroups] =
    useState<Record<AgentTreeStatus, boolean>>(readGroupState);
  const nodeCount = threads.length;

  const toggleGroup = (group: AgentTreeStatus) => {
    setExpandedGroups((current) => {
      const next = { ...current, [group]: !current[group] };
      try {
        localStorage.setItem(GROUP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Keep the in-memory state when local storage is unavailable.
      }
      return next;
    });
  };

  return (
    <ThreadDetailsSection
      headingId="thread-details-agent-tree-heading"
      title={gt`Agent tree`}
      actions={<span className="text-xs tabular-nums text-muted-foreground">{nodeCount}</span>}
    >
      <ul
        data-testid="agent-tree"
        role="tree"
        aria-label={gt`Agent tree`}
        className="m-0 flex flex-col gap-px"
      >
        {nodeCount === 0 ? (
          <li
            className={cn(
              THREAD_DETAILS_PANEL_ROW_CONTENT_CLASS,
              "py-1 text-xs text-muted-foreground/70",
            )}
            role="treeitem"
          >
            {gt`No agent threads yet`}
          </li>
        ) : (
          groups.map((group) => (
            <AgentTreeGroupSection
              key={group.id}
              group={group}
              expanded={expandedGroups[group.id]}
              onToggle={() => toggleGroup(group.id)}
              activeThreadKey={activeThreadKey}
              onOpenThread={openThread}
            />
          ))
        )}
      </ul>
    </ThreadDetailsSection>
  );
}

export { buildAgentTree, threadStatus };
