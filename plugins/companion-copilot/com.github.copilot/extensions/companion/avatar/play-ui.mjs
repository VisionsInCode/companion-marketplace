// Modular Milestone 3 Play, Signature-Move Timing Drills, 15s Quick Spar, and Train & Equip UI controller.
// Shared cleanly by the GitHub Copilot Companion panel without bloating page.html.
import {
  animalCoachingInfo,
  COACHING_CUES,
  createMiniSparPlayer,
  createOfflineSparSimulation,
  createSparImageCache,
  keepsakeSvg,
  resolvePanelCoachingVariation,
} from "./play-module.mjs";

import { bindTouch, createShelf } from "./illustrated/interactions.mjs";
import { companionCharacter } from "./illustrated/characters.mjs";

const DRILL_ROUNDS = 5;

export function initCompanionPlayUI({
  token,
  getPet,
  getAnimalId,
  getLook,
  getName,
  getBusyState,
  getLeagueData,
  isQuietBlocked,
  refreshLeagueView,
  closeOtherCards,
  head3dView,
}) {
  const $ = (id) => document.getElementById(id);
  const strip = $("playStrip");
  const waitHint = $("playWaitHint");
  const toastEl = $("playToast");
  const drillOverlay = $("drillOverlay");
  const sparCard = $("sparCard");
  const trainCard = $("trainCard");
  const challengesCard = $("challengesCard");
  if (!strip || !drillOverlay || !sparCard || !trainCard) return null;

  let badgeEl = $("warmedUpBadge");
  if (!badgeEl && head3dView) {
    badgeEl = document.createElement("span");
    badgeEl.id = "warmedUpBadge";
    badgeEl.className = "playWarmBadge";
    badgeEl.textContent = "● Warmed up";
    badgeEl.hidden = true;
    head3dView.append(badgeEl);
  }
  let envelopeEl = $("challengeEnvelopeBtn");
  if (!envelopeEl && head3dView) {
    envelopeEl = document.createElement("button");
    envelopeEl.id = "challengeEnvelopeBtn";
    envelopeEl.type = "button";
    envelopeEl.className = "playEnvelopeBtn";
    envelopeEl.setAttribute("aria-label", "Friendly challenge waiting");
    envelopeEl.hidden = true;
    head3dView.append(envelopeEl);
  }
  let keepsakesEl = $("shelfKeepsakes");
  if (!keepsakesEl && head3dView) {
    keepsakesEl = document.createElement("div");
    keepsakesEl.id = "shelfKeepsakes";
    keepsakesEl.className = "playKeepsakes";
    keepsakesEl.hidden = true;
    head3dView.append(keepsakesEl);
  }

  let playState = {
    todayPlay: 0, dailyPlayCap: 5, bond: 0, bondLevel: 1, bestStreak: 0,
    totalDrills: 0, totalSpars: 0, warmedUpThisWeek: false, keepsakes: [],
    unlockedCues: ["balanced"], scoutingNotes: [], draftCoaching: { variationId: null, cueId: null },
  };
  let toastTimer = null;
  let busySince = null;
  let lastBusy = false;
  let drillState = null;
  let sparPlayer = null;
  let lastSparRival = null;
  let lastSparTip = null;
  let challengesData = null;
  let challengesBusy = false;
  const snoozedChallenges = new Set();
  const seenCompletedChallenges = new Set();
  let lastChallengePollMs = 0;
  let selectedVariationId = null;
  let selectedCueId = null;
  let lastPetMs = 0;

  async function apiGet(path) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await fetch(`${path}${sep}t=${encodeURIComponent(token)}`, { cache: "no-store" });
    return res.ok ? res.json() : null;
  }

  async function openLeagueTarget(payload) {
    try {
      await apiPost("/league/open", payload);
    } catch { /* ignore */ }
  }

  function formatExpiryShort(iso) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "48h window";
    const hrs = Math.ceil((ms - Date.now()) / 3_600_000);
    if (hrs <= 0) return "Expired";
    return hrs === 1 ? "1h left" : `${hrs}h left`;
  }

  function findPendingChallengeFor(rivalId) {
    if (!rivalId || !challengesData) return null;
    const all = [...(challengesData.outgoing || []), ...(challengesData.incoming || [])];
    return all.find((c) => c.status === "pending" && (c.targetCompanionId === rivalId || c.challengerCompanionId === rivalId)) || null;
  }

  function findRivalRecord(rivalId) {
    if (!rivalId || !challengesData) return null;
    const fromRivalries = (challengesData.rivalries || []).find((r) => r.rivalCompanionId === rivalId);
    if (fromRivalries) return { wins: fromRivalries.wins, losses: fromRivalries.losses, totalMatches: fromRivalries.totalMatches };
    const fromOpen = (challengesData.rivals || []).find((r) => r.companionId === rivalId)?.headToHead;
    return fromOpen && fromOpen.totalMatches > 0 ? fromOpen : null;
  }

  function renderSparTip() {
    const box = $("sparTipBox");
    if (!box) return;
    if (!lastSparTip?.headline || !lastSparTip?.advice) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const h = $("sparTipHeadline");
    const a = $("sparTipAdvice");
    const btn = $("sparTipApplyBtn");
    if (h) h.textContent = `🎯 ${lastSparTip.headline}`;
    if (a) a.textContent = lastSparTip.advice;
    if (btn) {
      const info = animalCoachingInfo(getAnimalId());
      const canVar = Boolean(lastSparTip.recommendedVariationId && info.variations.some((v) => v.variationId === lastSparTip.recommendedVariationId));
      const canCue = Boolean(lastSparTip.recommendedCueId);
      btn.hidden = !canVar && !canCue;
      btn.textContent = canVar && lastSparTip.recommendedVariationLabel
        ? `Try ${lastSparTip.recommendedVariationLabel}`
        : lastSparTip.recommendedCueLabel ? `Use ${lastSparTip.recommendedCueLabel}` : "Use tip";
    }
  }

  function renderChallengeEnvelope() {
    if (!envelopeEl) return;
    const st = getBusyState?.();
    const busy = st === "thinking" || st === "working" || st === "writing" || st === "speaking" || Boolean(isQuietBlocked?.());
    const incoming = (challengesData?.incoming || []).filter((c) => c.status === "pending" && !snoozedChallenges.has(c.challengeId));
    const completed = (challengesData?.recent || []).filter((c) => c.status === "accepted" && c.matchPath && !seenCompletedChallenges.has(c.challengeId));
    const tabBadge = $("leagueTabChBadge");
    if (tabBadge) {
      const count = incoming.length + completed.length;
      tabBadge.hidden = count === 0;
      tabBadge.textContent = String(count);
    }
    const show = !busy && (incoming.length > 0 || completed.length > 0);
    envelopeEl.hidden = !show;
    if (show) {
      if (incoming.length > 0) {
        envelopeEl.textContent = `✉ Challenge (${incoming.length})`;
        envelopeEl.title = incoming.length === 1
          ? `${incoming[0].challengerName} wants to challenge your companion!`
          : `${incoming.length} friendly challenges waiting`;
      } else {
        envelopeEl.textContent = `✉ Result! (${completed.length})`;
        envelopeEl.title = `Match complete: ${completed[0].challengerName} vs ${completed[0].targetName}`;
      }
      envelopeEl.style.top = badgeEl && !badgeEl.hidden ? "48px" : "18px";
    }
  }

  function renderSparChallengeBtn() {
    const btn = $("sparChallengeBtn");
    if (!btn) return;
    const linked = Boolean(getLeagueData?.()?.link?.companionId || (challengesData?.linked && !challengesData?.authExpired));
    const rival = lastSparRival;
    if (!linked || !rival?.companionId || rival.companionId.startsWith("spar-")) {
      btn.hidden = true;
      return;
    }
    const existing = findPendingChallengeFor(rival.companionId);
    const capped = (challengesData?.activePendingOutgoing ?? 0) >= (challengesData?.maxPendingOutgoing ?? 3);
    btn.hidden = false;
    if (existing) {
      btn.disabled = false;
      btn.textContent = `Pending · Open ${rival.name}`;
    } else if (capped) {
      btn.disabled = true;
      btn.textContent = "3/3 pending";
    } else {
      btn.disabled = challengesBusy;
      btn.textContent = `⚔️ Challenge ${rival.name}`;
    }
  }

  function renderChallengesCard() {
    if (!challengesCard || challengesCard.hidden) return;
    const data = challengesData;
    const linked = Boolean(data?.linked && !data?.authExpired);
    const unlinkedNote = $("challengesUnlinkedNote");
    if (unlinkedNote) unlinkedNote.hidden = linked;
    const incoming = (data?.incoming || []).filter((c) => c.status === "pending");
    const outgoing = (data?.outgoing || []).filter((c) => c.status === "pending");
    const recent = (data?.recent || []).filter((c) => c.status === "accepted");
    const maxOut = data?.maxPendingOutgoing ?? 3;
    for (const c of recent) seenCompletedChallenges.add(c.challengeId);
    renderChallengeEnvelope();

    const openBar = $("challengesOpenBar");
    if (openBar) {
      openBar.hidden = !linked;
      if (linked) {
        const isOpen = data?.openToChallenges === true;
        openBar.dataset.open = isOpen ? "true" : "false";
        const lbl = $("challengesOpenLabel");
        const toggleBtn = $("challengesOpenToggleBtn");
        if (lbl) lbl.textContent = `Open to challenges · ${isOpen ? "ON" : "OFF"}`;
        if (toggleBtn) {
          toggleBtn.disabled = challengesBusy;
          toggleBtn.textContent = isOpen ? "Turn OFF" : "Turn ON";
        }
      }
    }
    const outHead = $("challengesOutHeading");
    if (outHead) outHead.textContent = `Outgoing (${outgoing.length}/${maxOut})`;
    const inEmpty = $("challengesInEmpty");
    const outEmpty = $("challengesOutEmpty");
    if (inEmpty) inEmpty.hidden = incoming.length > 0;
    if (outEmpty) outEmpty.hidden = outgoing.length > 0;

    const inList = $("challengesInList");
    if (inList) {
      inList.replaceChildren(...incoming.map((ch) => {
        const li = document.createElement("li");
        li.className = "challengeCardItem";
        const title = document.createElement("strong");
        title.textContent = `${ch.challengerName} challenges ${ch.targetName}`;
        const meta = document.createElement("div");
        meta.className = "muted";
        meta.style.fontSize = "11px";
        meta.textContent = [ch.challengerCoachName && `Coached by ${ch.challengerCoachName}`, ch.arenaName, formatExpiryShort(ch.expiresAt)].filter(Boolean).join(" · ");
        const row = document.createElement("div");
        row.className = "row";
        row.style.gap = "6px";
        const viewBtn = document.createElement("button");
        viewBtn.type = "button";
        viewBtn.textContent = "Accept & Watch";
        viewBtn.onclick = () => { void openLeagueTarget({ kind: "challenge", challengeId: ch.challengeId }); };
        const laterBtn = document.createElement("button");
        laterBtn.type = "button";
        laterBtn.className = "leagueSubtleBtn";
        laterBtn.textContent = "Later";
        laterBtn.onclick = () => {
          snoozedChallenges.add(ch.challengeId);
          renderChallengeEnvelope();
          challengesCard.hidden = true;
        };
        row.append(viewBtn, laterBtn);
        if (!ch.localOnly && ch.canDecline) {
          const decBtn = document.createElement("button");
          decBtn.type = "button";
          decBtn.className = "leagueSubtleBtn";
          decBtn.disabled = challengesBusy;
          decBtn.textContent = "Decline";
          decBtn.onclick = () => { void declineChallenge(ch.challengeId); };
          row.append(decBtn);
        }
        li.append(title, meta, row);
        return li;
      }));
    }

    const outList = $("challengesOutList");
    if (outList) {
      outList.replaceChildren(...outgoing.map((ch) => {
        const li = document.createElement("li");
        li.className = "challengeCardItem";
        const title = document.createElement("strong");
        title.textContent = `${ch.challengerName} → ${ch.targetName}`;
        const meta = document.createElement("div");
        meta.className = "muted";
        meta.style.fontSize = "11px";
        meta.textContent = [
          ch.targetCoachName && `Coached by ${ch.targetCoachName}`,
          ch.arenaName,
          formatExpiryShort(ch.expiresAt),
        ].filter(Boolean).join(" · ");
        const row = document.createElement("div");
        row.className = "row";
        row.style.gap = "6px";
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.textContent = ch.isSeededTarget ? `Open (${ch.targetName} ready)` : "Open";
        openBtn.onclick = () => { void openLeagueTarget({ kind: "challenge", challengeId: ch.challengeId }); };
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "leagueSubtleBtn";
        cancelBtn.disabled = challengesBusy;
        cancelBtn.textContent = "Cancel";
        cancelBtn.onclick = () => { void declineChallenge(ch.challengeId); };
        row.append(openBtn, cancelBtn);
        li.append(title, meta, row);
        return li;
      }));
    }

    const oppWrap = $("challengesOpponentsWrap");
    const oppList = $("challengesOpponentsList");
    const oppEmpty = $("challengesOpponentsEmpty");
    const oppHead = $("challengesOpponentsHeading");
    const openRivals = Array.isArray(data?.rivals) ? data.rivals : [];
    if (oppWrap && oppList) {
      oppWrap.hidden = !linked;
      if (linked) {
        if (oppHead) oppHead.textContent = `Available opponents (${openRivals.length})`;
        if (oppEmpty) oppEmpty.hidden = openRivals.length > 0;
        const capped = outgoing.length >= maxOut;
        const labels = { antigravity: "Antigravity", codex: "Codex", copilot: "Copilot" };
        oppList.replaceChildren(...openRivals.map((r) => {
          const li = document.createElement("li");
          li.className = "challengeCardItem";
          const top = document.createElement("div");
          top.className = "row";
          top.style.justifyContent = "space-between";
          top.style.alignItems = "center";
          const left = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = r.coachName ? `${r.name} · ${r.coachName}` : r.name;
          const badges = document.createElement("div");
          for (const h of r.harnesses || []) {
            if (!labels[h]) continue;
            const b = document.createElement("span");
            b.className = "rivalBadge";
            b.textContent = labels[h];
            badges.append(b);
          }
          const rec = r.headToHead;
          const recBadge = document.createElement("span");
          recBadge.className = rec && rec.losses > rec.wins ? "rivalBadge rivalBadgeTrailing" : "rivalBadge";
          recBadge.textContent = rec && rec.totalMatches > 0 ? `${rec.wins}W · ${rec.losses}L` : "Never played";
          badges.append(recBadge);
          left.append(title, badges);
          const btn = document.createElement("button");
          btn.type = "button";
          const pending = r.pendingChallenge || findPendingChallengeFor(r.companionId);
          if (pending) {
            btn.textContent = pending.direction === "incoming" ? "Accept" : "Pending";
            btn.onclick = () => { void openLeagueTarget({ kind: "challenge", challengeId: pending.challengeId }); };
          } else if (capped) {
            btn.disabled = true;
            btn.textContent = "3/3";
          } else {
            btn.disabled = challengesBusy;
            btn.textContent = rec && rec.totalMatches > 0 ? "Rematch" : "⚔️ Challenge";
            btn.onclick = () => {
              if (rec && rec.losses >= 2 && rec.losses > rec.wins) {
                showToast(`${getName() || "Companion"} looks nervous facing ${r.name} (${rec.wins}W · ${rec.losses}L)…`);
              }
              void sendChallenge(r.companionId, r.name);
            };
          }
          top.append(left, btn);
          li.append(top);
          return li;
        }));
      }
    }

    const rivWrap = $("challengesRivalriesWrap");
    const rivList = $("challengesRivalriesList");
    const rivalries = Array.isArray(data?.rivalries) ? data.rivalries : [];
    if (rivWrap && rivList) {
      rivWrap.hidden = rivalries.length === 0;
      if (rivalries.length > 0) {
        const capped = outgoing.length >= maxOut;
        rivList.replaceChildren(...rivalries.slice(0, 8).map((r) => {
          const li = document.createElement("li");
          li.className = "challengeCardItem";
          const title = document.createElement("strong");
          title.textContent = `${r.rivalName} · ${r.wins}W – ${r.losses}L`;
          const row = document.createElement("div");
          row.className = "row";
          row.style.gap = "6px";
          if (r.lastMatchPath) {
            const watch = document.createElement("button");
            watch.type = "button";
            watch.className = "leagueSubtleBtn";
            watch.textContent = "Watch replay";
            watch.onclick = () => { void openLeagueTarget({ kind: "match", matchPath: r.lastMatchPath }); };
            row.append(watch);
          }
          if (linked && !capped && !findPendingChallengeFor(r.rivalCompanionId)) {
            const rem = document.createElement("button");
            rem.type = "button";
            rem.disabled = challengesBusy;
            rem.textContent = "Rematch";
            rem.onclick = () => { void sendChallenge(r.rivalCompanionId, r.rivalName); };
            row.append(rem);
          }
          li.append(title, row);
          return li;
        }));
      }
    }

    const pickerWrap = $("challengesPickerWrap");
    if (pickerWrap) pickerWrap.hidden = true;
  }

  async function toggleOpenToChallenges() {
    if (challengesBusy || !challengesData?.linked) return;
    const next = !(challengesData.openToChallenges === true);
    challengesBusy = true;
    const statusEl = $("challengesStatus");
    if (statusEl) statusEl.textContent = next ? "Opening to challenges…" : "Closing challenges…";
    renderChallengesCard();
    try {
      const res = await apiPost("/league/challenges/open", { openToChallenges: next });
      if (res?.challenges) challengesData = res.challenges;
      if (res?.status === "ok") {
        const openNow = res.openToChallenges === true;
        const msg = openNow ? "🟢 Open to challenges ON!" : "Open to challenges turned OFF.";
        if (statusEl) statusEl.textContent = msg;
        showToast(msg);
      } else if (statusEl) {
        statusEl.textContent = res?.error || "Could not update availability.";
      }
    } catch {
      if (statusEl) statusEl.textContent = "Companion League is unreachable.";
    } finally {
      challengesBusy = false;
      renderChallengesCard();
    }
  }

  async function refreshChallenges({ includeRivals = false, silent = false } = {}) {
    lastChallengePollMs = Date.now();
    if (!silent) {
      challengesBusy = true;
      renderChallengesCard();
    }
    try {
      const data = await apiGet(includeRivals ? "/league/challenges?rivals=1" : "/league/challenges");
      if (data) challengesData = data;
    } catch { /* offline tolerant */ }
    finally {
      if (!silent) challengesBusy = false;
      renderChallengeEnvelope();
      renderChallengesCard();
      renderSparChallengeBtn();
      refreshLeagueView?.();
    }
  }

  async function sendChallenge(targetCompanionId, targetName) {
    if (challengesBusy || !targetCompanionId) return;
    challengesBusy = true;
    const statusEl = $("challengesStatus");
    if (statusEl) statusEl.textContent = `Sending challenge to ${targetName || "rival"}…`;
    renderChallengesCard();
    renderSparChallengeBtn();
    try {
      const res = await apiPost("/league/challenges/send", { targetCompanionId });
      if (res?.challenges) challengesData = res.challenges;
      if (res?.status === "created") {
        const msg = `✓ Challenge sent to ${targetName || res.challenge?.targetName || "rival"}! (48h)`;
        if (statusEl) statusEl.textContent = msg;
        showToast(msg);
      } else {
        const msg = res?.error || "Could not send challenge.";
        if (statusEl) statusEl.textContent = msg;
        showToast(msg);
      }
    } catch {
      if (statusEl) statusEl.textContent = "Companion League is unreachable.";
    } finally {
      challengesBusy = false;
      renderChallengeEnvelope();
      renderChallengesCard();
      renderSparChallengeBtn();
      refreshLeagueView?.();
    }
  }

  async function declineChallenge(challengeId) {
    if (challengesBusy || !challengeId) return;
    challengesBusy = true;
    renderChallengesCard();
    try {
      const res = await apiPost("/league/challenges/decline", { challengeId });
      if (res?.challenges) challengesData = res.challenges;
      const statusEl = $("challengesStatus");
      if (statusEl) statusEl.textContent = res?.status === "declined" ? "Challenge updated." : (res?.error || "Could not update challenge.");
    } catch { /* ignore */ }
    finally {
      challengesBusy = false;
      renderChallengeEnvelope();
      renderChallengesCard();
      renderSparChallengeBtn();
      refreshLeagueView?.();
    }
  }

  function openChallengesCard() {
    if (!challengesCard) return;
    if (typeof window !== "undefined" && typeof window.__openLeagueTab === "function") {
      window.__openLeagueTab("challenges");
      const statusEl = $("challengesStatus");
      if (statusEl) statusEl.textContent = "";
      renderChallengesCard();
      void refreshChallenges({ includeRivals: true });
      return;
    }
    const opening = challengesCard.hidden;
    if (!opening) {
      challengesCard.hidden = true;
      return;
    }
    closeOtherCards?.("challenges");
    stopDrill(true);
    closeSpar();
    trainCard.hidden = true;
    challengesCard.hidden = false;
    const statusEl = $("challengesStatus");
    if (statusEl) statusEl.textContent = "";
    renderChallengesCard();
    void refreshChallenges({ includeRivals: true });
  }

  async function apiPost(path, body) {
    const res = await fetch(`${path}?t=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.json().catch(() => null);
  }

  let toastRevision = 0;
  function showToast(msg) {
    toastRevision++;
    if (!toastEl || !msg) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }

  function renderPlayChrome() {
    const isWarm = playState.warmedUpThisWeek === true;
    if (badgeEl) badgeEl.hidden = !isWarm;
    if (keepsakesEl.parentNode !== head3dView) head3dView.append(keepsakesEl);
    shelf.render(playState);
    const bondEl = $("playBondSummary");
    if (bondEl) {
      bondEl.textContent = `Play ${playState.todayPlay}/${playState.dailyPlayCap} · Bond Lv.${playState.bondLevel} (${playState.bond})${isWarm ? " · Warmed up" : ""}`;
    }
  }

  async function refreshPlayState() {
    try {
      const data = await apiGet("/play/state");
      if (data?.play) {
        playState = data.play;
        renderPlayChrome();
        if (!trainCard.hidden) renderTrainCard();
      }
    } catch { /* offline tolerant */ }
  }

  async function logPlay(kind, extra = {}, toastPrefix = "", revision = null) {
    try {
      const res = await apiPost("/play/log", { kind, ...extra });
      if (res?.play) {
        playState = res.play;
        renderPlayChrome();
        if (revision !== null && revision !== toastRevision) return;
        const bonus = res.playEarned > 0 ? ` (+1 Play ${playState.todayPlay}/${playState.dailyPlayCap})` : "";
        if (toastPrefix) showToast(`${toastPrefix}${bonus}`);
        else if (res.playEarned > 0) showToast(`+1 Play bonus (${playState.todayPlay}/${playState.dailyPlayCap}) · Bond ${playState.bond}`);
      } else if (revision !== null) {
        if (revision === toastRevision) showToast("Could not confirm the Play bonus.");
      } else if (toastPrefix) showToast(toastPrefix);
    } catch {
      if (revision !== null) {
        if (revision === toastRevision) showToast("Could not confirm the Play bonus.");
      } else if (toastPrefix) showToast(toastPrefix);
    }
  }

  function triggerReaction(kind, message) {
    const pet = getPet();
    const ok = pet?.playReaction?.(kind);
    if (!ok && head3dView) {
      head3dView.classList.remove("playBounce");
      void head3dView.offsetWidth;
      head3dView.classList.add("playBounce");
      setTimeout(() => head3dView.classList.remove("playBounce"), 450);
    }
    const name = getName() || "Companion";
    void logPlay(kind, {}, message.replace("{name}", name));
  }

  // ---- Signature-Move Timing Drills (3 core mechanics mapped across all 11 animals) ----
  function stopDrill(silent = false) {
    if (drillState?.timer) clearTimeout(drillState.timer);
    if (drillState?.raf) cancelAnimationFrame(drillState.raf);
    drillState = null;
    drillOverlay.hidden = true;
    const readyBanner = $("drillReadyBanner");
    if (readyBanner) readyBanner.hidden = true;
    if (!silent) showToast("Drill closed.");
  }

  function activeVariation(info, saving = false) {
    const data = getLeagueData?.();
    const league = data?.status === "ok" ? {
      lineup: data.lineup, owner: data.owner, authRequired: data.authRequired,
      link: { linked: Boolean(data.link?.companionId), companionId: data.link?.companionId },
    } : null;
    return resolvePanelCoachingVariation(info, { selected: selectedVariationId, draft: playState.draftCoaching?.variationId, league, saving });
  }

  function startDrill() {
    closeOtherCards?.("drill");
    closeSpar();
    trainCard.hidden = true;
    const info = animalCoachingInfo(getAnimalId());
    const variation = activeVariation(info);
    const activeVar = variation.variationId;
    const tapLabel = variation.tapLabel ?? (info.animal === "owl" && activeVar === "silent-swoop"
      ? "SWOOP!"
      : info.animal === "penguin" && activeVar === "frost-flurry"
        ? "FLURRY!"
        : info.animal === "penguin" && activeVar === "flipper-parry"
          ? "PARRY!"
          : info.tapLabel);
    drillOverlay.hidden = false;
    $("drillTitle").textContent = info.animal === "panda" ? info.drillTitle : `${info.drillTitle} (${info.moveName})`;
    $("drillTapBtn").textContent = tapLabel;
    const readyBanner = $("drillReadyBanner");
    if (readyBanner) readyBanner.hidden = true;
    drillState = {
      info, variation,
      round: 0,
      hits: 0,
      streak: 0,
      bestStreak: 0,
      paused: false,
      activeWindow: false,
      isFeint: false,
      tapped: false,
      startedAt: 0,
      durationMs: 1350,
      raf: null,
      timer: null,
    };
    nextDrillRound();
  }

  function nextDrillRound() {
    if (!drillState || drillState.paused) return;
    if (drillState.round >= DRILL_ROUNDS) {
      finishDrill();
      return;
    }
    drillState.round++;
    drillState.tapped = false;
    const kind = drillState.info.drillKind;
    drillState.isFeint = kind === "feint-dodge" && (drillState.round === 2 || drillState.round === 4);
    drillState.durationMs = kind === "beat-pulse" ? 1300 : kind === "feint-dodge" ? 1250 : 1400;
    drillState.startedAt = performance.now();
    drillState.activeWindow = true;

    $("drillProgress").textContent = `Round ${drillState.round}/${DRILL_ROUNDS} · Hits ${drillState.hits}`;
    const cueEl = $("drillCueText");
    if (kind === "feint-dodge") {
      cueEl.textContent = drillState.isFeint ? "Rival FEINT! Hold — do NOT tap!" : "REAL COMMIT! Tap NOW!";
      cueEl.dataset.state = drillState.isFeint ? "feint" : "commit";
    } else if (kind === "beat-pulse") {
      const prefix = drillState.info.animal === "panda" ? `${drillState.variation.label} · ` : "";
      cueEl.textContent = `${prefix}Tap when the ring hits the green sweet spot!`;
      cueEl.dataset.state = "beat";
    } else {
      cueEl.textContent = "Tap right as the lock-on bar crosses center!";
      cueEl.dataset.state = "lock";
    }

    const bar = $("drillMeterFill");
    const tick = (ts) => {
      if (!drillState || drillState.paused || !drillState.activeWindow) return;
      const p = Math.min(1, (ts - drillState.startedAt) / drillState.durationMs);
      if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      if (p >= 1) {
        drillState.activeWindow = false;
        if (!drillState.tapped) {
          if (drillState.isFeint) {
            drillState.hits++;
            drillState.streak++;
            drillState.bestStreak = Math.max(drillState.bestStreak, drillState.streak);
            $("drillFeedback").textContent = "Nice patience! Held through the feint.";
          } else {
            drillState.streak = 0;
            $("drillFeedback").textContent = "Missed timing window.";
          }
        }
        drillState.timer = setTimeout(nextDrillRound, 520);
        return;
      }
      drillState.raf = requestAnimationFrame(tick);
    };
    drillState.raf = requestAnimationFrame(tick);
  }

  function handleDrillTap() {
    if (!drillState || drillState.paused || !drillState.activeWindow || drillState.tapped) return;
    drillState.tapped = true;
    drillState.activeWindow = false;
    if (drillState.raf) cancelAnimationFrame(drillState.raf);
    const p = Math.min(1, (performance.now() - drillState.startedAt) / drillState.durationMs);
    if (drillState.isFeint) {
      drillState.streak = 0;
      $("drillFeedback").textContent = "Fooled by the feint! Save your dodge.";
    } else if (p >= 0.42 && p <= 0.88) {
      drillState.hits++;
      drillState.streak++;
      drillState.bestStreak = Math.max(drillState.bestStreak, drillState.streak);
      const { info, variation, streak } = drillState;
      const hit = info.animal === "panda" ? `Clean ${variation.label} hit!` : "Clean hit!";
      $("drillFeedback").textContent = streak >= 3 ? `${hit} ${streak}-streak!` : hit;
      getPet()?.playReaction?.("drill", variation.variationId);
    } else {
      drillState.streak = 0;
      $("drillFeedback").textContent = p < 0.42 ? "Too early!" : "A beat late!";
    }
    drillState.timer = setTimeout(nextDrillRound, 520);
  }

  async function finishDrill() {
    if (!drillState) return;
    const { info, hits, bestStreak } = drillState;
    const score = hits * 20;
    stopDrill(true);
    await logPlay("drill", {
      score,
      streak: bestStreak,
      warmedUp: true,
      scoutingNote: hits >= 3 ? info.scoutingNote : null,
    }, `${getName() || "Companion"} finished ${info.drillTitle} (${hits}/${DRILL_ROUNDS}) · Warmed up!`);
  }

  function pauseForAgentReady() {
    if (drillState && !drillState.paused) {
      drillState.paused = true;
      drillState.activeWindow = false;
      if (drillState.raf) cancelAnimationFrame(drillState.raf);
      if (drillState.timer) clearTimeout(drillState.timer);
      const banner = $("drillReadyBanner");
      if (banner) banner.hidden = false;
      if (drillState.hits > 0) {
        void logPlay("drill", { score: drillState.hits * 20, streak: drillState.bestStreak, warmedUp: true });
      }
    }
    if (sparPlayer && !sparCard.hidden && sparPlayer.isActive?.()) {
      sparPlayer.pause(true);
      const b = $("sparReadyBanner");
      if (b) b.hidden = false;
    }
  }

  // ---- 15-Second Quick Spar ----
  const sparArtwork = createSparImageCache((key) => `/avatar/${encodeURIComponent(token)}/arena/${key === "stadium" ? "stadium-bg" : key}.webp`);

  function closeSpar() {
    sparPlayer?.stop?.();
    sparPlayer = null;
    sparCard.hidden = true;
    const b = $("sparReadyBanner");
    if (b) b.hidden = true;
  }

  async function startQuickSpar() {
    closeOtherCards?.("spar");
    stopDrill(true);
    trainCard.hidden = true;
    sparCard.hidden = false;
    const b = $("sparReadyBanner");
    if (b) b.hidden = true;
    const canvas = $("sparCanvas");
    const caption = $("sparCaption");
    const clock = $("sparClock");
    const practice = $("sparPractice");
    const status = $("sparModeStatus");
    if (caption) caption.textContent = "Starting Quick Spar…";
    if (clock) clock.textContent = "0:00 / 0:15";
    if (practice) practice.hidden = true;
    if (status) status.textContent = "";
    canvas?.scrollIntoView?.({ block: "nearest", behavior: "instant" });

    const animal = getAnimalId();
    const name = getName() || "Companion";
    const info = animalCoachingInfo(animal);
    const variation = activeVariation(info);
    const { variationId } = variation;
    const cueId = selectedCueId || playState.draftCoaching?.cueId || "balanced";
    const cue = COACHING_CUES.find((c) => c.cueId === cueId) ?? COACHING_CUES[0];
    const rivalSel = $("sparRivalSel");
    const rivalId = rivalSel?.value || null;
    const leagueEntrants = getLeagueData?.()?.lineup?.entrants || [];
    const rivalObj = rivalId ? leagueEntrants.find((e) => e.companionId === rivalId) : null;

    let sparData = null;
    let modeLabel = "Local spar";
    let localWardrobe = null;
    try {
      const rawW = localStorage.getItem("voice-spike-wardrobe");
      if (rawW) localWardrobe = JSON.parse(rawW);
    } catch {}
    try {
      const formCrew = globalThis.window?.__companionFormAndCrew?.() || {};
      const res = await apiPost("/league/spar", {
        animal, name, variationId, cueId,
        warmedUp: playState.warmedUpThisWeek === true,
        ...(formCrew.matchForm ? { matchForm: formCrew.matchForm } : {}),
        ...(Array.isArray(formCrew.crewFriends) && formCrew.crewFriends.length ? { crewFriends: formCrew.crewFriends } : {}),
        rivalCompanionId: rivalId,
        scoutingNote: info.scoutingNote,
        ...(localWardrobe ? { wardrobe: localWardrobe } : {}),
      });
      if (res?.play) {
        playState = res.play;
        renderPlayChrome();
      }
      if (res?.status === "ok" && res.spar) {
        sparData = res.spar;
        modeLabel = "Live League Ring";
      }
    } catch { /* fall back offline */ }

    if (!sparData) {
      sparData = createOfflineSparSimulation({
        playerAnimal: animal,
        playerName: name,
        variationId,
        cueId,
        warmedUp: playState.warmedUpThisWeek === true,
        rival: rivalObj,
      });
      if (localWardrobe && sparData?.participants?.[0]) {
        sparData.participants[0].wardrobe = localWardrobe;
      }
      void logPlay("spar", { warmedUp: true, scoutingNote: info.scoutingNote });
    }

    if (practice) {
      practice.textContent = `Practicing ${variation.label} · ${cue.label}`;
      practice.hidden = false;
    }
    if (status) status.textContent = modeLabel;
    lastSparRival = Array.isArray(sparData?.participants) && sparData.participants.length > 1
      ? sparData.participants[1]
      : null;
    renderSparChallengeBtn();
    lastSparTip = null;
    renderSparTip();
    sparPlayer?.stop?.();
    if (canvas) {
      sparPlayer = createMiniSparPlayer(canvas, caption, clock, {
        artwork: sparArtwork,
        reducedMotion: reduced,
        onFinish: (finished) => {
          const won = finished?.winnerCompanionId === finished?.participants?.[0]?.companionId;
          const rivalName = finished?.participants?.[1]?.name || "rival";
          if (won) getPet()?.playReaction?.("highfive");
          lastSparTip = finished?.coachingTip || null;
          renderSparTip();
          showToast(won ? `🏆 ${name} defeated ${rivalName}! Warmed up.` : `Quick Spar done vs ${rivalName}. Warmed up.`);
          renderSparChallengeBtn();
        },
      });
      sparPlayer.load(sparData);
    }
  }

  // ---- Train & Equip Drawer ----
  function renderTrainCard() {
    const animal = getAnimalId();
    const name = getName() || "Companion";
    const info = animalCoachingInfo(animal);
    $("trainTitle").textContent = `Train ${name} · ${info.moveName}`;
    const { variationId } = activeVariation(info);
    const unlocked = new Set(playState.unlockedCues || ["balanced"]);
    selectedCueId = selectedCueId && unlocked.has(selectedCueId)
      ? selectedCueId
      : (playState.draftCoaching?.cueId && unlocked.has(playState.draftCoaching.cueId)
        ? playState.draftCoaching.cueId
        : "balanced");

    const varHost = $("trainVariations");
    if (varHost) {
      varHost.innerHTML = "";
      for (const v of info.variations) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `playChoiceBtn${v.variationId === variationId ? " isSelected" : ""}`;
        btn.innerHTML = `<strong>${v.label}</strong><span>${v.summary}</span>`;
        btn.addEventListener("click", () => { selectedVariationId = v.variationId; renderTrainCard(); });
        varHost.append(btn);
      }
    }

    const cueHost = $("trainCues");
    if (cueHost) {
      cueHost.innerHTML = "";
      for (const c of COACHING_CUES) {
        const isUnlocked = unlocked.has(c.cueId);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.disabled = !isUnlocked;
        btn.className = `playChoiceBtn${c.cueId === selectedCueId ? " isSelected" : ""}`;
        btn.innerHTML = `<strong>${c.label}${isUnlocked ? "" : " 🔒"}</strong><span>${isUnlocked ? c.summary : c.unlockHint}</span>`;
        btn.addEventListener("click", () => { if (isUnlocked) { selectedCueId = c.cueId; renderTrainCard(); } });
        cueHost.append(btn);
      }
    }

    const notesEl = $("trainNotes");
    if (notesEl) {
      const notes = playState.scoutingNotes || [];
      notesEl.textContent = notes.length ? `Scouting note: ${notes[0]}` : "Run a timing drill to unlock rival scouting notes.";
    }
    renderPlayChrome();
  }

  async function saveTrainChoice() {
    const info = animalCoachingInfo(getAnimalId());
    const variation = activeVariation(info, true);
    const statusEl = $("trainSaveStatus");
    if (!variation) { if (statusEl) statusEl.textContent = "Choose the move you want to equip."; return; }
    const { variationId } = variation;
    const cueId = selectedCueId || "balanced";
    if (statusEl) statusEl.textContent = "Saving…";
    try {
      const eventId = getLeagueData?.()?.lineup?.eventId || "current";
      const formCrew = globalThis.window?.__companionFormAndCrew?.() || {};
      const res = await apiPost("/league/coaching", {
        eventId, variationId, cueId, warmedUp: playState.warmedUpThisWeek === true,
        ...(formCrew.matchForm ? { matchForm: formCrew.matchForm } : {}),
        ...(Array.isArray(formCrew.crewFriends) && formCrew.crewFriends.length ? { crewFriends: formCrew.crewFriends } : {}),
      });
      if (res?.play) {
        playState = res.play;
        renderPlayChrome();
      }
      if (res?.status === "equipped") {
        if (statusEl) statusEl.textContent = "Equipped for this week’s Royale!";
        showToast("Move & coaching cue equipped for Royale!");
      } else if (res?.status === "not-linked") {
        if (statusEl) statusEl.textContent = "Saved locally. Link & enter Royale to equip online.";
      } else if (res?.status === "conflict") {
        if (statusEl) statusEl.textContent = `Saved locally (${res.reason || "entry locked"}).`;
      } else {
        if (statusEl) statusEl.textContent = "Saved locally (League API offline).";
      }
    } catch {
      if (statusEl) statusEl.textContent = "Saved locally.";
    }
  }

  // ---- Wire DOM controls ----
  $("playBagBtn")?.addEventListener("click", () => triggerReaction("bag", "{name} works the heavy bag!"));
  $("playLiftBtn")?.addEventListener("click", () => triggerReaction("lift", "{name} pumps out 3 reps!"));
  $("playJamBtn")?.addEventListener("click", () => triggerReaction("jam", "{name} vibes to a lo-fi beat!"));
  $("playSnackBtn")?.addEventListener("click", () => triggerReaction("snack", "{name} unwraps a snackbar!"));
  $("playDrillBtn")?.addEventListener("click", startDrill);
  $("playWaitDrillBtn")?.addEventListener("click", startDrill);
  $("playSparBtn")?.addEventListener("click", () => { void startQuickSpar(); });
  $("playTrainBtn")?.addEventListener("click", () => {
    const opening = trainCard.hidden;
    if (opening) {
      closeOtherCards?.("train");
      stopDrill(true);
      closeSpar();
      renderTrainCard();
      trainCard.hidden = false;
    } else {
      trainCard.hidden = true;
    }
  });
  $("drillTapBtn")?.addEventListener("click", handleDrillTap);
  $("drillCloseBtn")?.addEventListener("click", () => stopDrill(false));
  $("drillResumeBtn")?.addEventListener("click", () => {
    if (!drillState) return;
    drillState.paused = false;
    const b = $("drillReadyBanner");
    if (b) b.hidden = true;
    nextDrillRound();
  });
  $("sparAgainBtn")?.addEventListener("click", () => { void startQuickSpar(); });
  $("sparCloseBtn")?.addEventListener("click", closeSpar);
  $("sparRivalSel")?.addEventListener("change", () => { if (!sparCard.hidden) void startQuickSpar(); });
  $("sparTrainBtn")?.addEventListener("click", () => {
    closeOtherCards?.("train");
    stopDrill(true);
    closeSpar();
    renderTrainCard();
    trainCard.hidden = false;
  });
  $("sparResumeBtn")?.addEventListener("click", () => {
    const b = $("sparReadyBanner");
    if (b) b.hidden = true;
    sparPlayer?.resume?.();
  });
  $("trainCloseBtn")?.addEventListener("click", () => { trainCard.hidden = true; });
  $("trainSaveBtn")?.addEventListener("click", () => { void saveTrainChoice(); });
  envelopeEl?.addEventListener("click", openChallengesCard);
  $("challengesCloseBtn")?.addEventListener("click", () => {
    if (challengesCard) challengesCard.hidden = true;
    if (typeof window !== "undefined" && typeof window.__closeLeagueTab === "function") window.__closeLeagueTab();
  });
  $("challengesRefreshBtn")?.addEventListener("click", () => { void refreshChallenges({ includeRivals: true }); });
  $("challengesSendBtn")?.addEventListener("click", () => {
    const sel = $("challengesRivalSel");
    const id = sel?.value;
    const name = sel?.selectedOptions?.[0]?.textContent?.split(" (")[0] || "rival";
    if (id) void sendChallenge(id, name);
  });
  $("challengesOpenToggleBtn")?.addEventListener("click", () => { void toggleOpenToChallenges(); });
  $("challengesOpenSiteBtn")?.addEventListener("click", () => {
    void openLeagueTarget({ kind: "challenges" });
  });
  $("sparTipApplyBtn")?.addEventListener("click", () => {
    if (!lastSparTip) return;
    if (lastSparTip.recommendedVariationId) selectedVariationId = lastSparTip.recommendedVariationId;
    if (lastSparTip.recommendedCueId) selectedCueId = lastSparTip.recommendedCueId;
    showToast("🎯 Coaching tip applied! Spar again or open Training.");
    if (!trainCard.hidden) renderTrainCard();
  });
  $("sparChallengeBtn")?.addEventListener("click", () => {
    if (!lastSparRival?.companionId) return;
    const existing = findPendingChallengeFor(lastSparRival.companionId);
    if (existing) {
      void openLeagueTarget({ kind: "challenge", challengeId: existing.challengeId });
      return;
    }
    void sendChallenge(lastSparRival.companionId, lastSparRival.name);
  });

  function artBusy() {
    const pet = getPet();
    return !pet || document.hidden || !drillOverlay.hidden || isQuietBlocked?.() ||
      ["thinking","working","writing","speaking","needs-you"].includes(getBusyState?.()) || pet.isSpeaking;
  }

  const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const shelf = createShelf(keepsakesEl, keepsakeSvg, {mug: 3, dumbbell: 7, cone: 12}, {
    stage: head3dView, motion: () => getPet()?.motion, name: () => getName() || "Companion",
    notify: showToast, busy: artBusy, reduced,
  });
  const unbind = bindTouch(head3dView, () => getPet()?.art ?? getPet(), (kind, event) => {
    const pet = getPet();
    if (artBusy() || (event.type === "click" && event.target !== head3dView && !pet.svg?.contains(event.target))) return;
    shelf.stop();
    const name = getName() || "Companion";
    const caption = kind === "highfive" ? "High-five with " + name + "!" : event.type === "keydown"
      ? companionCharacter(getAnimalId()).pet.replaceAll("{name}", () => name)
      : name + " loves head pats!";
    if (!reduced()) {
      pet.motion?.cancelKeepsakeReaction?.();
      if (pet.isIllustrated && !pet.playReaction(kind)) {
        showToast(name + " is busy. Try again in a moment.");
        return;
      }
      if (!pet.isIllustrated) pet.svg?.animate?.([{transform:"none"},{transform:"translateY(-3%)"},{transform:"none"}], {duration:420});
      const pop = document.createElement("span");
      pop.className = "touchSpark";
      pop.textContent = kind === "highfive" ? "✋" : "♥";
      pop.setAttribute("aria-hidden", "true");
      head3dView.append(pop);
      setTimeout(() => pop.remove(), 850);
    }
    showToast(caption);
    const nowMs = Date.now();
    if (nowMs - lastPetMs < 900) return;
    lastPetMs = nowMs;
    void logPlay(kind, {}, caption, toastRevision);
  });

  // Wait-awareness (>10s busy turn quietly shows warm-up hint; turn completion auto-pauses active drill/spar)
  const waitTimer = setInterval(() => {
    const state = getBusyState?.();
    const busy = state === "thinking" || state === "working" || state === "writing";
    if (artBusy() || reduced()) shelf.stop();
    if (busy && !lastBusy) {
      busySince = Date.now();
    } else if (!busy && lastBusy) {
      busySince = null;
      if (waitHint) waitHint.hidden = true;
      pauseForAgentReady();
    }
    lastBusy = busy;
    if (waitHint) {
      const showHint = busy && busySince && (Date.now() - busySince >= 10_000) && drillOverlay.hidden && sparCard.hidden;
      waitHint.hidden = !showHint;
    }
    renderChallengeEnvelope();
    if (!busy && Date.now() - lastChallengePollMs >= 25_000) {
      void refreshChallenges({ silent: true });
    }
  }, 1000);

  void refreshPlayState();
  void refreshChallenges({ silent: true });

  return {
    onAvatarMounted() {
      for (const el of [badgeEl, envelopeEl, keepsakesEl]) if (el && el.parentNode !== head3dView) head3dView.append(el);
      renderPlayChrome();
    },
    stopArt() { shelf.stop(); },
    closeAll() {
      stopDrill(true);
      closeSpar();
      trainCard.hidden = true;
      if (challengesCard) challengesCard.hidden = true;
    },
    openChallengesCard,
    getChallengesData: () => challengesData,
    refreshChallenges,
    sendChallenge,
    openLeagueUrl: openLeagueTarget,
    getPendingChallengeCount() {
      return (challengesData?.incoming?.length || 0) + (challengesData?.outgoing?.length || 0);
    },
    decorateLeagueEntrant(li, entrant) {
      if (!li || !entrant?.companionId) return;
      const existing = findPendingChallengeFor(entrant.companionId);
      const capped = (challengesData?.activePendingOutgoing ?? 0) >= (challengesData?.maxPendingOutgoing ?? 3);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "leagueChallengeMiniBtn";
      if (existing) {
        btn.dataset.pending = "true";
        btn.textContent = "Pending";
        btn.onclick = () => { void openLeagueTarget({ kind: "challenge", challengeId: existing.challengeId }); };
      } else if (capped) {
        btn.disabled = true;
        btn.textContent = "3/3 pending";
      } else {
        btn.disabled = challengesBusy;
        btn.textContent = "⚔️ Challenge";
        btn.onclick = () => { void sendChallenge(entrant.companionId, entrant.name); };
      }
      li.append(btn);
    },
    onAnimalChanged() {
      selectedVariationId = null;
      if (!trainCard.hidden) renderTrainCard();
    },
    onCoachingUpdated() {
      if (!trainCard.hidden) renderTrainCard();
    },
    onLeagueUpdated() {
      const rivalSel = $("sparRivalSel");
      const entrants = getLeagueData?.()?.lineup?.entrants || [];
      if (rivalSel && entrants.length) {
        const cur = rivalSel.value;
        rivalSel.textContent = "";
        rivalSel.add(new Option("Random League rival", ""));
        for (const e of entrants) {
          if (!e.isYours) rivalSel.add(new Option(`${e.name} (${e.coachName})`, e.companionId));
        }
        rivalSel.value = cur;
      }
      void refreshChallenges({ silent: true });
    },
    destroy() {
      unbind();
      shelf.stop();
      clearInterval(waitTimer);
      stopDrill(true);
      closeSpar();
    },
  };
}
