import { ChevronDownIcon } from "~/classicIcons";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";

type AgentTreeStatus = "working" | "attention" | "recent";
type AgentTreeNode = {
  thread: EnvironmentThreadShell;
  key: string;
  status: AgentTreeStatus;
  children: AgentTreeNode[];
};
type AgentTreeGroup = {
  id: AgentTreeStatus;
  label: string;
  nodes: AgentTreeNode[];
};

type AgentTreeProps = {
  threads: readonly EnvironmentThreadShell[];
  activeThreadKey: string | null;
  onOpenThread: (thread: EnvironmentThreadShell) => void;
};

const GROUPS: readonly Pick<AgentTreeGroup, "id" | "label">[] = [
  { id: "working", label: "Working" },
  { id: "attention", label: "Needs attention" },
  { id: "recent", label: "Recent" },
];
const ROOT_STORAGE_KEY = "blacksite:agent-tree:open";
const GROUP_STORAGE_KEY = "blacksite:agent-tree:groups";

function readBoolean(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === "true";
  } catch {
    return fallback;
  }
}

function writeBoolean(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Custom frontends can run with storage disabled. The tree still works in memory.
  }
}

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
  const isActive = node.key === activeThreadKey;
  return (
    <li role="treeitem" aria-level={depth} aria-current={isActive ? "page" : undefined}>
      <button
        type="button"
        data-testid={`agent-tree-node-${node.thread.id}`}
        className={cn(
          "group flex min-h-7 w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-left text-2xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
          isActive && "bg-sidebar-accent text-sidebar-foreground",
          depth > 1 && "ms-3 border-s border-sidebar-border ps-2",
        )}
        onClick={() => onOpenThread(node.thread)}
        title={node.thread.title}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full bg-sidebar-muted-foreground/50",
            node.status === "working" && "bg-emerald-400",
            node.status === "attention" && "bg-amber-400",
          )}
        />
        <span className="min-w-0 flex-1 truncate">{node.thread.title || "Untitled agent"}</span>
        {node.children.length > 0 ? (
          <span className="shrink-0 text-[10px] text-sidebar-muted-foreground/70">
            {node.children.length}
          </span>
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
  if (group.nodes.length === 0) return null;
  return (
    <li className="space-y-px" role="presentation">
      <button
        type="button"
        className="flex min-h-6 w-full items-center gap-1 rounded-md px-2 py-1 text-left text-2xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <ChevronDownIcon className={cn("size-3 transition-transform", !expanded && "-rotate-90")} />
        <span>{group.label}</span>
        <span className="ms-auto tabular-nums text-sidebar-muted-foreground/70">
          {group.nodes.length}
        </span>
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
  const groups = useMemo(() => buildAgentTree(threads), [threads]);
  const [isOpen, setIsOpen] = useState(() => readBoolean(ROOT_STORAGE_KEY, true));
  const [expandedGroups, setExpandedGroups] =
    useState<Record<AgentTreeStatus, boolean>>(readGroupState);
  const nodeCount = threads.length;

  useEffect(() => {
    writeBoolean(ROOT_STORAGE_KEY, isOpen);
  }, [isOpen]);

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
    <section
      data-testid="agent-tree"
      className="mx-2 mb-2 overflow-hidden rounded-lg border border-sidebar-border bg-sidebar/40"
    >
      <button
        type="button"
        className="flex min-h-8 w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-medium text-sidebar-foreground hover:bg-sidebar-row-hover"
        aria-expanded={isOpen}
        aria-controls="agent-tree-content"
        onClick={() => setIsOpen((current) => !current)}
      >
        <ChevronDownIcon
          className={cn(
            "size-3 text-sidebar-muted-foreground transition-transform",
            !isOpen && "-rotate-90",
          )}
        />
        <span>Agent tree</span>
        <span className="ms-auto tabular-nums text-2xs text-sidebar-muted-foreground">
          {nodeCount}
        </span>
      </button>
      {isOpen ? (
        <ul
          id="agent-tree-content"
          role="tree"
          aria-label="Agent tree"
          className="m-0 space-y-0.5 px-1.5 pb-1.5"
        >
          {nodeCount === 0 ? (
            <li className="px-2 py-1 text-2xs text-sidebar-muted-foreground" role="treeitem">
              No agent threads yet
            </li>
          ) : (
            groups.map((group) => (
              <AgentTreeGroupSection
                key={group.id}
                group={group}
                expanded={expandedGroups[group.id]}
                onToggle={() => toggleGroup(group.id)}
                activeThreadKey={activeThreadKey}
                onOpenThread={onOpenThread}
              />
            ))
          )}
        </ul>
      ) : null}
    </section>
  );
}

export { buildAgentTree, threadStatus };
