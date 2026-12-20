# Companion by VisionsInCode

Choose and name an illustrated animal that sits beside your chat, reacts while you work and plays with you when your chat is idle.

| App | Availability |
| --- | --- |
| Codex desktop on Windows x64 | Private beta |
| GitHub Copilot app | Planned. Installation testing is pending. |
| Antigravity | Planned. Installation testing is pending. |

## Install the Codex private beta

Use Codex desktop on an Intel or AMD Windows x64 PC. Node.js is bundled.

Accept your GitHub repository invitation and check that you can open the repository with your tester account. Local Git on this PC also needs access. If Codex reports an authentication error, set up GitHub authentication for Git with your tester account and verify repository access from Git before retrying.

If Companion is already installed through a setup program or local marketplace folder, use a separate Codex test profile for the Git beta. If you already installed from this private Git repository, follow the upgrade steps below.

1. In Codex desktop, open **Plugins → Add → Add a marketplace**.
2. Paste `https://github.com/VisionsInCode/companion-marketplace.git` into **Source**. Leave **Git ref** and **Sparse paths** empty, then select **Add marketplace**.
3. Choose the **Companion** marketplace and install **Companion**.
4. Open a new local chat and choose **Companion** from the chat's panel menu. If Plugins shows Companion as installed and enabled but the menu still omits it, try restarting Codex.
5. Choose and name your animal, then select **Meet your companion**. Open **About Companion → Check versions** and compare the running and installed versions with the announced beta version.

### Upgrade an existing Git installation

If this Codex profile has the previous Git marketplace, pause voice and close the Companion panel. In **Plugins**, verify that the old marketplace `voicecompanion-codex-marketplace` points to the Git URL above. Turn off its **Companion** plugin, then remove that old marketplace in Codex. Keep the local Companion data folder.

Add the same Git URL again using the steps above. It now registers as `companion-codex-marketplace` and displays as **Companion**. Install Companion once and open its panel in a new local chat. If the panel menu still omits Companion, restart Codex. Your animal, name, diary, Play progress and preferences should still be there. If onboarding appears, stop before saving a new profile.

## Local access, diary and voice

- Companion needs read access to local Codex session records to react to your chat. It saves your companion profile and Play progress on this PC.
- **Keep a diary** in **Avatar** starts on for new companions. It counts supported Codex activity, including earlier chats, and saves local totals without conversation text or audio. Turn it off to stop counting and keep existing totals. If you ask Codex about the diary, selected summary totals can enter the conversation.
- Voice starts off for new companions. In **Talk**, select **Enable voice** and follow the setup. The first local microphone setup downloads about 157 MB. The microphone test transcribes locally and leaves your chat untouched. To send a voice message, verify the chat in **Tools & connection** and explicitly start the **Hands-free microphone**. **Read replies aloud** is a separate choice. Select **Pause** or disable voice when you finish. If you're unsure whether a message was sent, check that chat before speaking it again.
- League in this beta expects a local service at `http://localhost:5143`. Drills, local Spar and coaching work without it.

Bundled third-party licenses and notices are included with the [plugin](plugins/companion-codex).
