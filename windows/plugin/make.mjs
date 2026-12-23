// Makes the Windows copy of the Claude Code plugin from claude-plugin/. The original runs `sh` scripts, which Windows does not have
// without Git for Windows, and a plugin cannot name other commands per system. So the hooks and the connection to the app run PowerShell.
// This copy is only installed by the app itself; Anthropic's directory has the original.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

export function windowsPlugin(from, to) {
  fs.cpSync(from, to, { recursive: true, filter: f => !/[\\/](bridge\.sh|tell-app\.sh|\.DS_Store)$/.test(f) });
  fs.copyFileSync(path.join(here, 'tell-app.ps1'), path.join(to, 'hooks', 'tell-app.ps1'));
  fs.copyFileSync(path.join(here, 'bridge.ps1'), path.join(to, 'mcp', 'bridge.ps1'));
  const powershell = (file, ...args) => ({ command: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', '${CLAUDE_PLUGIN_ROOT}/' + file, ...args] });
  const edit = (f, change) => { const p = path.join(to, f), o = JSON.parse(fs.readFileSync(p, 'utf8')); change(o); fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n'); };
  edit('.claude-plugin/plugin.json', o => { o.mcpServers.viewainius = powershell('mcp/bridge.ps1'); o.description = o.description.replace(' for Mac', ''); });
  edit('hooks/hooks.json', o => {
    o.description = o.description.replace('this Mac', 'this computer').replace('tell-app.sh', 'tell-app.ps1');
    for (const h of Object.values(o.hooks).flat().flatMap(g => g.hooks)) {
      const route = /tell-app\.sh" (hook|event)$/.exec(h.command)?.[1]; if (!route) throw new Error(`no Windows version of this hook: ${h.command}`);
      Object.assign(h, powershell('hooks/tell-app.ps1', route));
    }
  });
}
