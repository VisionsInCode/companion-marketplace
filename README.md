# Companion League by VisionsInCode

Choose and name an illustrated animal that sits beside your chat, reacts while you work and plays with you when your chat is idle.

| App | Availability |
| --- | --- |
| Codex desktop on Windows x64 | Private beta |
| GitHub Copilot app | Planned. Installation testing is pending. |
| Antigravity | Planned. Installation testing is pending. |

## New in 0.2.94

Open **Play → Spar** for a 15-second illustrated practice match. Returning to Companion after the first message in a new chat prompts a fresh check of the saved-chat connection. Desktop verification of the revised connection is pending.

## Install the Codex private beta

Use Codex desktop on an Intel or AMD Windows x64 PC. Node.js is bundled.

Accept your GitHub repository invitation and check that you can open the repository with your tester account. Local Git on this PC also needs access. If Codex reports an authentication error, set up GitHub authentication for Git with your tester account and verify repository access from Git before retrying.

If Companion is already installed through a setup program or local marketplace folder, use a separate Codex test profile for the Git beta. If you already installed from this private Git repository, follow the upgrade steps below.

1. In Codex desktop, open **Plugins → Add → Add a marketplace**.
2. Paste `https://github.com/VisionsInCode/companion-marketplace.git` into **Source**. Leave **Git ref** and **Sparse paths** empty, then select **Add marketplace**.
3. In **Plugins → Browse directory**, search for **Companion League** and select **+** to install it.
4. Open a new local chat and choose **Companion** from the chat's panel menu.
5. Choose and name your animal, then select **Meet your companion**. Open **About Companion → Check versions** and confirm both versions show **0.2.94**. If the panel menu still omits Companion or About still shows the old version, restart Codex.

### Upgrade an existing Git installation

For installations under `companion-codex-marketplace` (0.2.88 or later), pause voice and close the Companion panel. In **Plugins → Marketplace**, select **Upgrade** next to **Companion** on 0.2.88 or **Companion League** on later versions. If the plugin is missing from **Plugins** after the upgrade, find **Companion League** in **Browse directory** and select **+**.

Open **Companion** from the panel menu in a new chat. Use **About Companion → Check versions** to confirm **0.2.94**. Restart Codex if About still shows the old version.

#### Migrate the older marketplace

Use these steps only for the earlier `voicecompanion-codex-marketplace` registration. In **Plugins**, verify that the old marketplace `voicecompanion-codex-marketplace` points to the Git URL above. Turn off its **Companion** plugin, then remove that old marketplace in Codex. Keep the local Companion data folder.

Add the same Git URL again using the steps above. It registers as `companion-codex-marketplace` and displays as **Companion League**. In **Plugins → Browse directory**, search for **Companion League** and select **+**. Open **Companion** from the panel menu in a new local chat. If the panel menu still omits Companion, restart Codex. Your animal, name, diary, Play progress and preferences should still be there. If onboarding appears, stop before saving a new profile.

## Connecting to a new chat

If you open Companion before typing your first message, the quiet panel says **Waiting for this chat. I’ll keep checking.** When you send a message, Companion waits for Codex to open the saved chat and verifies its first observed turn. Automatic handoff uses a bounded local read of the Windows Store Codex desktop logs to corroborate that the same panel moved to the saved chat.

In the revised source, returning to the panel prompts a fresh check of the same handoff. If confirmation stays pending, open **Tools & connection** to see whether the desktop log changed during the check, an entry is incomplete, or confirmation has yet to appear. If the check persists or fails, or the logs are unavailable, close just Companion and reopen it from the saved chat. If the reply has already finished, you may briefly see **Connected to this chat**.

Desktop verification of the revised handoff is pending.

## Local access, diary and voice

- Companion needs read access to local Codex session records to react to your chat. It saves your companion profile and Play progress on this PC.
- **Keep a diary** in **Avatar** starts on for new companions. It counts supported Codex activity, including earlier chats, and saves local totals without conversation text or audio. Turn it off to stop counting and keep existing totals. If you ask Codex about the diary, selected summary totals can enter the conversation.
- Voice starts off for new companions. In **Talk**, select **Enable voice** and follow the setup. The first local microphone setup downloads about 157 MB. The microphone test transcribes locally and leaves your chat untouched. To send a voice message, verify the chat in **Tools & connection** and explicitly start the **Hands-free microphone**. **Read replies aloud** is a separate choice. Select **Pause** or disable voice when you finish. If you're unsure whether a message was sent, check that chat before speaking it again.
- League in this beta expects a local service at `http://localhost:5143`. Drills, local Spar and coaching work without it.

Bundled third-party licenses and notices are included with the [plugin](plugins/companion-codex).
