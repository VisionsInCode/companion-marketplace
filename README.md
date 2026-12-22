# Companion League by VisionsInCode

Choose and name an illustrated animal that sits beside your chat, reacts while you work and plays with you when your chat is idle.

| App | Availability |
| --- | --- |
| Codex desktop on Windows x64 | Private beta |
| GitHub Copilot app | Planned. Installation testing is pending. |
| Antigravity | Planned. Installation testing is pending. |

## New in 0.2.95

Companion shows what to do if you open it before your first Codex message or while Codex is confirming the saved chat. Open **Play → Spar** for a 15-second illustrated practice match. Desktop verification of the new guidance is pending.

## Install the Codex private beta

Use Codex desktop on an Intel or AMD Windows x64 PC. Node.js is bundled.

Accept your GitHub repository invitation and check that you can open the repository with your tester account. Local Git on this PC also needs access. If Codex reports an authentication error, set up GitHub authentication for Git with your tester account and verify repository access from Git before retrying.

If Companion is already installed through a setup program or local marketplace folder, use a separate Codex test profile for the Git beta. If you already installed from this private Git repository, follow the upgrade steps below.

1. In Codex desktop, open **Plugins → Add → Add a marketplace**.
2. Paste `https://github.com/VisionsInCode/companion-marketplace.git` into **Source**. Leave **Git ref** and **Sparse paths** empty, then select **Add marketplace**.
3. In **Plugins → Browse directory**, search for **Companion League** and select **+** to install it.
4. Open an existing local chat, or send your first message in a new local chat. Then choose **Companion** from that chat's panel menu.
5. Choose and name your animal, then select **Meet your companion**. Open **About Companion → Check versions** and confirm both versions show **0.2.95**. If the panel menu still omits Companion or About still shows the old version, restart Codex.

### Upgrade an existing Git installation

For installations under `companion-codex-marketplace` (0.2.88 or later), pause voice and close the Companion panel. In **Plugins → Marketplace**, select **Upgrade** next to **Companion** on 0.2.88 or **Companion League** on later versions. If the plugin is missing from **Plugins** after the upgrade, find **Companion League** in **Browse directory** and select **+**.

Return to an existing local chat, or send your first message in a new local chat. Then open **Companion** from that chat's panel menu. Use **About Companion → Check versions** to confirm **0.2.95**. Restart Codex if About still shows the old version.

#### Migrate the older marketplace

Use these steps only for the earlier `voicecompanion-codex-marketplace` registration. In **Plugins**, verify that the old marketplace `voicecompanion-codex-marketplace` points to the Git URL above. Turn off its **Companion** plugin, then remove that old marketplace in Codex. Keep the local Companion data folder.

Add the same Git URL again using the steps above. It registers as `companion-codex-marketplace` and displays as **Companion League**. In **Plugins → Browse directory**, search for **Companion League** and select **+**. Open an existing local chat, or send your first message in a new local chat. Then open **Companion** from that chat's panel menu. If the panel menu still omits Companion, restart Codex. Your animal, name, diary, Play progress and preferences should still be there. If onboarding appears, stop before saving a new profile.

## Connecting to a new chat

Open Companion in an existing local Codex chat, or send your first message in a new chat before opening it. If you opened Companion too soon, close and reopen just the Companion tab in the same chat after your first message. You don’t need to send it again.

If you leave the tab open, Companion can try to verify the saved chat. The handoff check reads a limited portion of the Windows Store Codex desktop logs on your PC to confirm that the panel moved to the saved chat. **Tools & connection** can show whether the log changed, an entry is incomplete, or confirmation is still pending. If the first reply has already finished when the handoff verifies, you may briefly see **Connected to this chat**.

## Local access, diary and voice

- Companion needs read access to local Codex session records to react to your chat. It saves your companion profile and Play progress on this PC.
- **Keep a diary** in **Avatar** starts on for new companions. It counts supported Codex activity, including earlier chats, and saves local totals without conversation text or audio. Turn it off to stop counting and keep existing totals. If you ask Codex about the diary, selected summary totals can enter the conversation.
- Voice starts off for new companions. In **Talk**, select **Enable voice** and follow the setup. The first local microphone setup downloads about 157 MB. The microphone test transcribes locally and leaves your chat untouched. To send a voice message, verify the chat in **Tools & connection** and explicitly start the **Hands-free microphone**. **Read replies aloud** is a separate choice. Select **Pause** or disable voice when you finish. If you're unsure whether a message was sent, check that chat before speaking it again.
- League in this beta expects a local service at `http://localhost:5143`. Drills, local Spar and coaching work without it.

Bundled third-party licenses and notices are included with the [plugin](plugins/companion-codex).
