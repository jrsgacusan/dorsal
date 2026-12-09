import json
import subprocess
import sys

name = sys.argv[1]
raw = subprocess.run(["orca", "worktree", "ps", "--agent-wait", "--json"], capture_output=True, text=True).stdout
data = json.loads(raw)


def find(node):
    if isinstance(node, dict):
        if node.get("displayName") == name and "agents" in node:
            return node
        for value in node.values():
            hit = find(value)
            if hit:
                return hit
    if isinstance(node, list):
        for value in node:
            hit = find(value)
            if hit:
                return hit
    return None


row = find(data) or {}
agents = row.get("agents", [])
print(json.dumps([{k: a.get(k) for k in ("state", "agentWait", "toolName", "toolInput", "lastAssistantMessage", "programStatus", "interrupted")} for a in agents], indent=1))
