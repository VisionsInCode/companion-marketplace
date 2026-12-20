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
