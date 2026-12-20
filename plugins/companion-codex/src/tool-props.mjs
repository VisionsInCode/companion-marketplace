// Only a fixed category leaves the observer. Arguments are inspected locally,
// never retained, and wrapper source code is deliberately not parsed as events.
export function toolProp(event) {
  if (!event || typeof event.name !== 'string') return '';
  const name = event.name.toLowerCase(), namespace = event.namespace ?? '';
  if (namespace === 'functions' && name === 'apply_patch') return 'edit';
  if (namespace === 'functions' && name === 'exec_command') {
    let args;
    try { args = JSON.parse(event.arguments); } catch { return ''; }
    if (!args || typeof args.cmd !== 'string' || args.cmd.length > 32768) return '';
    const command = args.cmd.trim();
    if (/^(?:npm(?:\.cmd)?\s+(?:run\s+)?test|node\s+--test|npx\s+(?:jest|vitest|playwright\s+test)|dotnet\s+test|pytest|go\s+test|cargo\s+test)(?:\s|$)/i.test(command)) return 'test';
    if (/^(?:rg|Get-Content|Get-ChildItem|Select-String)(?:\s|$)/i.test(command)) return 'search';
    return '';
  }
  if (namespace === 'web' && ['run', 'search_query', 'open', 'find'].includes(name)) return 'search';
  if (namespace.startsWith('mcp__') && /^(?:search|read|get|list|find|query|fetch|lookup|inspect)(?:_|$)/.test(name)) return 'search';
  return '';
}

// Desktop often wraps several actions in one opaque exec call. A completed
// host item is evidence of a past action only. Never inspect the wrapper,
// its output, or nested code to predict what is running.
export function completedCommandKind(item) {
  if (item?.type !== 'CommandExecution' || item.source !== 'unified_exec_startup' ||
      typeof item.id !== 'string' || !/^exec-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(item.id) ||
      !Number.isSafeInteger(item.exit_code) ||
      item.status !== (item.exit_code === 0 ? 'completed' : 'failed')) return '';
  const argv = item.command;
  if (!Array.isArray(argv) || argv.length !== 3 || !argv.every(arg => typeof arg === 'string' && arg.length <= 32768)) return '';
  const [shell, flag, source] = argv;
  const powershell = /(?:^|[\\/])(?:pwsh|powershell)(?:\.exe)?$/i.test(shell) && /^-command$/i.test(flag);
  if (!powershell && !(/(?:^|[\\/])(?:bash|zsh|sh)$/.test(shell) && /^-l?c$/.test(flag))) return '';
  // A pipeline or compound script has only one exit code for several actions.
  // Limit result claims to a single test invocation with optional file paths.
  const command = source.trim();
  if (!command) return '';
  // POSIX shells can turn an escaped path into an option. PowerShell's
  // provider paths (Env:, Function:, etc.) need not refer to a file.
  if (!powershell && command.includes('\\')) return 'command';
  if (/^(?:npm(?:\.cmd)? (?:run )?test|(?:node --test|pytest|npx (?:jest|vitest run|playwright test)|go test|cargo test|dotnet test)(?: [\w./\\][\w./\\-]*)*)$/i.test(command))
    return item.exit_code === 0 ? 'test-ok' : 'test-failed';
  if (item.exit_code !== 0 || /[|;&\x60$()<>\r\n]/.test(command)) return 'command';
  // A program name alone could be a help screen, stdin, or an option
  // unrelated to file access. Only label simple, literal invocations.
  const literalPath = value => {
    const quoted = /^(['"])(.+)\1$/.exec(value);
    const file = quoted ? quoted[2] : value;
    return (quoted || !file.includes(' ')) && /^(?:[A-Za-z]:[\\/])?[\w./\\][\w ./\\-]*$/.test(file);
  };
  const read = /^(?:Get-Content|cat|head|tail)\s+(?:(?:-LiteralPath|-Path)\s+)?(.+)$/i.exec(command);
  if (read && literalPath(read[1])) return 'read';
  if (/^git (?:diff|status)$/i.test(command) || /^(?:Get-ChildItem|rg --files)$/i.test(command)) return 'search';
  const search = /^(?:rg(?: --files| -n)?|Get-ChildItem|Select-String|git grep)\s+(.+)$/i.exec(command);
  if (search && search[1].split(/\s+/).every(literalPath)) return 'search';
  return 'command';
}
