// Makes the Windows copy of the Claude Code plugin from claude-plugin/. The original runs `sh` scripts, which Windows does not have
// without Git for Windows, and a plugin cannot name other commands per system. So the hooks run PowerShell, and Claude Code talks to
// the app's address directly. (Anthropic's directory refuses such a local address; this copy is only installed by the app itself.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

export function windowsPlugin(from, to) {
  fs.cpSync(from, to, { recursive: true, filter: f => !/[\\/](mcp|tell-app\.sh|\.DS_Store)$/.test(f) });
  fs.copyFileSync(path.join(here, 'tell-app.ps1'), path.join(to, 'hooks', 'tell-app.ps1'));
  const edit = (f, change) => { const p = path.join(to, f), o = JSON.parse(fs.readFileSync(p, 'utf8')); change(o); fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n'); };
  edit('.claude-plugin/plugin.json', o => { o.mcpServers.viewainius = { type: 'http', url: 'http://127.0.0.1:7733/mcp' }; o.description = o.description.replace(' for Mac', ''); });
  edit('hooks/hooks.json', o => {
    o.description = o.description.replace('this Mac', 'this computer').replace('tell-app.sh', 'tell-app.ps1');
    for (const h of Object.values(o.hooks).flat().flatMap(g => g.hooks)) {
      const route = /tell-app\.sh" (hook|event)$/.exec(h.command)?.[1]; if (!route) throw new Error(`no Windows version of this hook: ${h.command}`);
      h.command = 'powershell.exe'; h.args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', '${CLAUDE_PLUGIN_ROOT}/hooks/tell-app.ps1', route];
    }
  });
}
