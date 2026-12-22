// Where the voice companion keeps files. The plugin folder is replaced when the plugin updates,
// so downloaded speech files and the user's own data live in a folder of their own:
// %LOCALAPPDATA%\VoiceCompanion on Windows, ~/Library/Application Support/VoiceCompanion on a Mac
// (or VOICE_COMPANION_HOME when set).
//   voice-tts\  speech output runtime (node_modules) and voice models
//   voice-id\   speaker recognition models
//   user\       settings, voiceprint (owner.json), meeting notes, panel reports
//   .setup\     download progress and completion markers
const os = require("node:os");
const path = require("node:path");

function dataHome(env = process.env, platform = process.platform) {
    if (env.VOICE_COMPANION_HOME) return path.resolve(env.VOICE_COMPANION_HOME);
    if (platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "VoiceCompanion");
    if (platform !== "win32") return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "VoiceCompanion");
    const local = env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(local, "VoiceCompanion");
}

module.exports = {
    dataHome,
    ttsDir: (home) => path.join(home, "voice-tts"),
    userDir: (home) => path.join(home, "user"),
    setupDir: (home) => path.join(home, ".setup"),
};
