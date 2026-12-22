// Picks the prop the pet holds while a tool runs. Only the category leaves the extension, never the arguments.
const SHELLS = new Set(["powershell", "bash", "shell", "terminal"]);
const TEST_COMMAND = /\b(npm (run )?test|npx (jest|vitest|playwright test)|dotnet test|run-tests|jest|vitest|pytest|playwright test|go test|cargo test|mvn test|gradle test)\b/i;
const EDIT_NAMES = new Set(["edit", "create", "apply_patch", "write", "str_replace", "insert"]);
const EDIT_WORDS = /(^|[_-])(write|update|rename|edit|create|patch|replace)/i;
const SEARCH_NAMES = new Set(["grep", "glob", "view", "lsp", "web_search", "web_fetch", "rg", "find"]);
const SEARCH_WORDS = /(^|[_-])(search|find|read|get|list|query|fetch|lookup|inspect)/i;

export function toolProp(toolName, args) {
    if (typeof toolName !== "string" || !toolName) return "";
    const name = toolName.toLowerCase();
    if (SHELLS.has(name)) {
        const command = args && typeof args === "object" ? args.command : undefined;
        return typeof command === "string" && TEST_COMMAND.test(command) ? "test" : "";
    }
    if (EDIT_NAMES.has(name) || EDIT_WORDS.test(name)) return "edit";
    if (SEARCH_NAMES.has(name) || SEARCH_WORDS.test(name)) return "search";
    return "";
}
