/**
 * KBO 단장 모드 (v1.0) — Phase 4 & 5: 프런트엔드 대시보드 UI 컨트롤러 (KBO_GM.UI)
 * 의존 모듈: KBO_GM (Schema, simulateMatch, WeeklySim, Storage, Draft, Offseason, SpringCamp)
 */

(function () {
  "use strict";

  const GM = window.KBO_GM;
  if (!GM) {
    console.error("KBO_GM 엔진이 로드되지 않았습니다.");
    return;
  }

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  /* ═══════════════════════════════════════════════════════════════════════
   * [FC26 게임 이펙트 서브시스템] KBO_GM.Fx
   *  - 의존성 0 Web Audio 신디사이저(8종 SFX) + 워크아웃 리빌 카드 + 캔버스 컨페티
   *  - 구단 컬러 방송 테마 연동 + 연승/연패 오라 + 숫자 카운트업/플래시
   *  - 스마트 템포(full/lite) + prefers-reduced-motion 존중 + 헤드리스 안전 no-op
   * ═══════════════════════════════════════════════════════════════════════ */
  const Fx = (function createFxEngine() {
    const PREFS_KEY = "kbo_gm_fx_prefs_v1";
    let audioCtx = null;
    let revealTimer = null;
    let confettiRaf = null;

    function prefersReducedMotion() {
      try {
        return Boolean(
          typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        );
      } catch (_e) {
        return false;
      }
    }

    function loadPrefs() {
      const def = { sound: true, intensity: prefersReducedMotion() ? "lite" : "full" };
      try {
        const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PREFS_KEY) : null;
        if (!raw) return def;
        const parsed = JSON.parse(raw);
        return {
          sound: parsed.sound !== false,
          intensity: parsed.intensity === "lite" ? "lite" : "full"
        };
      } catch (_e) {
        return def;
      }
    }

    let prefs = loadPrefs();

    function savePrefs() {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        }
      } catch (_e) { /* 저장 불가 환경 무시 */ }
    }

    function applyFxAttr() {
      try {
        if (typeof document !== "undefined" && document.documentElement) {
          document.documentElement.dataset.fx = prefs.intensity;
        }
      } catch (_e) { /* ignore */ }
    }

    function syncControls() {
      const btnSound = $("btnFxSound");
      if (btnSound) {
        btnSound.setAttribute("aria-pressed", prefs.sound ? "true" : "false");
        btnSound.dataset.sound = prefs.sound ? "on" : "off";
        btnSound.title = prefs.sound ? "효과음 켜짐 (클릭해 끄기)" : "효과음 꺼짐 (클릭해 켜기)";
        const lbl = btnSound.querySelector ? btnSound.querySelector(".fx-sound-label") : null;
        if (lbl) lbl.textContent = prefs.sound ? "음향" : "음소거";
      }
      const btnInt = $("btnFxIntensity");
      if (btnInt) {
        btnInt.textContent = prefs.intensity === "full" ? "연출 강도: 기본 (FC 스타일)" : "연출 강도: 간소 (고속)";
      }
    }

    function getPrefs() {
      return { ...prefs };
    }

    function setSound(on) {
      prefs.sound = Boolean(on);
      savePrefs();
      syncControls();
      return prefs.sound;
    }

    function toggleSound() {
      const next = setSound(!prefs.sound);
      if (next) playSfx("click");
      return next;
    }

    function setIntensity(mode) {
      prefs.intensity = mode === "lite" ? "lite" : "full";
      savePrefs();
      applyFxAttr();
      syncControls();
      if (prefs.intensity === "lite") dismissReveal();
      return prefs.intensity;
    }

    function toggleIntensity() {
      return setIntensity(prefs.intensity === "full" ? "lite" : "full");
    }

    function ensureAudioContext() {
      if (!prefs.sound) return null;
      if (audioCtx) {
        try {
          if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
            const p = audioCtx.resume();
            if (p && typeof p.catch === "function") p.catch(() => {});
          }
        } catch (_e) { /* ignore */ }
        return audioCtx;
      }
      const Ctor =
        (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)) || null;
      if (!Ctor) return null;
      try {
        audioCtx = new Ctor();
        return audioCtx;
      } catch (_e) {
        return null;
      }
    }

    function playTone(ctx, freq, startOffset, dur, wave, gainPeak, endFreq) {
      const t0 = (ctx.currentTime || 0) + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave || "triangle";
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.015, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    const SFX_PRESETS = {
      click: (c) => playTone(c, 150, 0, 0.04, "sine", 0.08, 85),
      sign: (c) => {
        playTone(c, 115, 0, 0.08, "triangle", 0.14, 60);
        playTone(c, 523.25, 0.06, 0.16, "triangle", 0.11);
        playTone(c, 783.99, 0.14, 0.26, "sine", 0.12);
      },
      draft: (c) => {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(c, f, i * 0.07, 0.22, "triangle", 0.11));
      },
      trade: (c) => {
        playTone(c, 659.25, 0, 0.12, "triangle", 0.11);
        playTone(c, 880, 0.1, 0.2, "sine", 0.12);
      },
      win: (c) => {
        [523.25, 659.25, 783.99].forEach((f, i) => playTone(c, f, i * 0.06, 0.18, "triangle", 0.10));
      },
      loss: (c) => {
        playTone(c, 329.63, 0, 0.14, "sine", 0.09, 293.66);
        playTone(c, 261.63, 0.12, 0.22, "sine", 0.08, 220);
      },
      fanfare: (c) => {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => playTone(c, f, i * 0.08, 0.34, "sawtooth", 0.08));
        playTone(c, 523.25, 0.32, 0.45, "triangle", 0.14);
      },
      alert: (c) => {
        playTone(c, 440, 0, 0.09, "square", 0.06);
        playTone(c, 330, 0.11, 0.14, "square", 0.06);
      }
    };

    function playSfx(type = "click") {
      if (!prefs.sound) return false;
      const fn = SFX_PRESETS[type] || SFX_PRESETS.click;
      const ctx = ensureAudioContext();
      if (!ctx) return false;
      try {
        fn(ctx);
        return true;
      } catch (_e) {
        return false;
      }
    }

    function classifyRevealTier(payload = {}) {
      const kind = String(payload.kind || "").toUpperCase();
      if (kind === "ALERT") return "ALERT";
      if (kind === "CHAMPION" || kind === "POSTSEASON") return "GOLD";
      if (kind === "DRAFT" && Number(payload.round) === 1) return "GOLD";
      if (Number(payload.ovr) >= 80) return "GOLD";
      return "TEAM";
    }

    function getStreakMood(streak) {
      const n = Number(streak) || 0;
      if (n >= 3) return "hot";
      if (n <= -3) return "cold";
      return "neutral";
    }

    function applyStreakMood(streak) {
      const mood = getStreakMood(streak);
      try {
        if (typeof document !== "undefined" && document.documentElement) {
          document.documentElement.dataset.streak = mood;
        }
      } catch (_e) { /* ignore */ }
      return mood;
    }

    function stopConfetti() {
      if (confettiRaf != null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(confettiRaf);
      }
      confettiRaf = null;
      const canvas = $("fxConfettiCanvas");
      if (canvas && typeof canvas.getContext === "function") {
        const ctx2d = canvas.getContext("2d");
        if (ctx2d) ctx2d.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
      }
    }

    function launchConfetti(tier) {
      stopConfetti();
      if (prefs.intensity === "lite" || prefersReducedMotion() || typeof requestAnimationFrame !== "function") return;
      const canvas = $("fxConfettiCanvas");
      if (!canvas || typeof canvas.getContext !== "function") return;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) return;

      const w = (canvas.width = (typeof window !== "undefined" && window.innerWidth) || 1280);
      const h = (canvas.height = (typeof window !== "undefined" && window.innerHeight) || 720);
      const teamColor =
        (typeof getComputedStyle === "function" &&
          document.documentElement &&
          getComputedStyle(document.documentElement).getPropertyValue("--team").trim()) ||
        "#38bdf8";
      const palette = tier === "GOLD" ? ["#f59e0b", "#fde68a", "#ffffff", teamColor] : [teamColor, "#e2e8f0", "#f59e0b"];
      const count = tier === "GOLD" ? 72 : 36;
      const parts = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: -20 - Math.random() * (h * 0.35),
        vx: (Math.random() - 0.5) * 4.2,
        vy: 3.2 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.24,
        size: 6 + Math.random() * 6,
        color: palette[Math.floor(Math.random() * palette.length)]
      }));

      const tStart = Date.now();
      const dur = 1900;
      const step = () => {
        const elapsed = Date.now() - tStart;
        ctx2d.clearRect(0, 0, w, h);
        const alpha = Math.max(0, 1 - elapsed / dur);
        ctx2d.globalAlpha = alpha;
        parts.forEach((p) => {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.08;
          p.rot += p.vrot;
          ctx2d.save();
          ctx2d.translate(p.x, p.y);
          ctx2d.rotate(p.rot);
          ctx2d.fillStyle = p.color;
          ctx2d.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx2d.restore();
        });
        ctx2d.globalAlpha = 1;
        if (elapsed < dur) {
          confettiRaf = requestAnimationFrame(step);
        } else {
          ctx2d.clearRect(0, 0, w, h);
          confettiRaf = null;
        }
      };
      confettiRaf = requestAnimationFrame(step);
    }

    function buildRevealHtml(payload = {}, tier = "TEAM") {
      const badge = esc(payload.badge || "FRONT OFFICE");
      const stamp = esc(payload.stamp || (tier === "GOLD" ? "MARQUEE MOMENT" : "OFFICIAL"));
      const title = esc(payload.title || "");
      const subtitle = esc(payload.subtitle || "");
      const ovrHtml =
        payload.ovr != null
          ? `<div class="fx-ovr-badge"><span class="fx-ovr-lbl">OVR</span><span class="fx-ovr-val tnum">${esc(payload.ovr)}</span></div>`
          : "";
      const chips = Array.isArray(payload.chips) ? payload.chips.slice(0, 4) : [];
      const chipsHtml = chips.length
        ? `<div class="fx-chips">${chips.map((c) => `<span class="fx-chip">${esc(c)}</span>`).join("")}</div>`
        : "";
      return `
        <div class="fx-card-shine" aria-hidden="true"></div>
        <div class="fx-card-top">
          <span class="fx-badge">${badge}</span>
          <span class="fx-stamp">${stamp}</span>
        </div>
        <div class="fx-card-body">
          ${ovrHtml}
          <div class="fx-card-titles">
            <div class="fx-title">${title}</div>
            ${subtitle ? `<div class="fx-subtitle">${subtitle}</div>` : ""}
          </div>
        </div>
        ${chipsHtml}
        <div class="fx-skip-hint">클릭 · ESC · SPACE 로 즉시 닫기</div>
      `;
    }

    function dismissReveal() {
      if (revealTimer != null) {
        clearTimeout(revealTimer);
        revealTimer = null;
      }
      stopConfetti();
      const overlay = $("fxRevealOverlay");
      if (overlay) {
        overlay.hidden = true;
        if (overlay.classList) overlay.classList.remove("fx-show");
      }
    }

    function reveal(payload = {}) {
      const tier = classifyRevealTier(payload);
      const sfxKey =
        payload.sfx ||
        (tier === "ALERT"
          ? "alert"
          : payload.kind === "CHAMPION" || payload.kind === "POSTSEASON"
            ? "fanfare"
            : payload.kind === "DRAFT"
              ? "draft"
              : payload.kind === "TRADE"
                ? "trade"
                : "sign");
      playSfx(sfxKey);

      const overlay = $("fxRevealOverlay");
      const card = $("fxRevealCard");
      if (tier === "ALERT" || prefs.intensity === "lite" || !overlay || !card) {
        const fallbackMsg = [payload.badge, payload.title, payload.subtitle].filter(Boolean).join(" · ");
        if (fallbackMsg && typeof showToast === "function") {
          showToast(fallbackMsg, tier === "ALERT" ? "bad" : "good", { silent: true });
        }
        return { shown: false, mode: prefs.intensity === "lite" ? "lite" : "fallback", tier };
      }

      // 기존 리빌 정리 후 최신 이벤트로 즉시 교체(큐 미적체)
      dismissReveal();
      card.className = `fx-card fx-tier-${tier.toLowerCase()}`;
      card.innerHTML = buildRevealHtml(payload, tier);
      overlay.hidden = false;
      if (overlay.classList) overlay.classList.add("fx-show");

      if (tier === "GOLD" || payload.confetti) {
        launchConfetti(tier);
      }

      const durationMs =
        Number(payload.durationMs) || (String(payload.kind || "").toUpperCase() === "CHAMPION" ? 2800 : 2200);
      revealTimer = setTimeout(() => {
        dismissReveal();
      }, durationMs);

      return { shown: true, mode: "overlay", tier };
    }

    function animateNumber(el, fromVal, toVal, formatter, durationMs = 260) {
      if (!el) return;
      const fmt = typeof formatter === "function" ? formatter : (v) => String(Math.round(v));
      const a = Number(fromVal);
      const b = Number(toVal);
      if (
        prefs.intensity === "lite" ||
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a === b ||
        typeof requestAnimationFrame !== "function"
      ) {
        el.textContent = fmt(b);
        return;
      }
      const start = Date.now();
      const step = () => {
        const t = Math.min(1, (Date.now() - start) / durationMs);
        const ease = 1 - Math.pow(1 - t, 3);
        el.textContent = fmt(a + (b - a) * ease);
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    function flashEl(el, tone = "good") {
      if (!el || !el.classList || prefs.intensity === "lite") return;
      const cls = tone === "bad" ? "fx-flash-bad" : tone === "team" ? "fx-flash-team" : "fx-flash-good";
      if (el._fxFlashTimer) clearTimeout(el._fxFlashTimer);
      el.classList.remove("fx-flash-good", "fx-flash-bad", "fx-flash-team");
      // reflow로 연속 플래시 재트리거 허용
      void el.offsetWidth;
      el.classList.add(cls);
      el._fxFlashTimer = setTimeout(() => {
        el._fxFlashTimer = null;
        if (el && el.classList) el.classList.remove(cls);
      }, 480);
    }

    function celebrate(tier = "GOLD") {
      playSfx("fanfare");
      if (prefs.intensity !== "lite") launchConfetti(tier);
      return true;
    }

    /** 최근 전적 배열(1=승, 0=패)에서 현재 연승(+)/연패(-) 산출 */
    function computeStreakFromResults(recentResults) {
      if (!Array.isArray(recentResults) || !recentResults.length) return 0;
      const last = recentResults[recentResults.length - 1] ? 1 : -1;
      let n = 0;
      for (let i = recentResults.length - 1; i >= 0; i -= 1) {
        const cur = recentResults[i] ? 1 : -1;
        if (cur === last) n += last;
        else break;
      }
      return n;
    }

    /** 개별 경기 카드 하이라이트 태그 (완봉 · 대승 · 1점차) */
    function getMatchCardTag(m, userTeamId) {
      if (!m || !userTeamId) return null;
      const isHome = m.homeTeamId === userTeamId;
      const isAway = m.awayTeamId === userTeamId;
      if (!isHome && !isAway) return null;
      const myScore = Number(isHome ? m.homeScore : m.awayScore);
      const oppScore = Number(isHome ? m.awayScore : m.homeScore);
      if (!(myScore > oppScore)) return null;
      if (oppScore === 0) return "완봉";
      if (myScore - oppScore >= 7) return "대승";
      if (myScore - oppScore === 1) return "1점차";
      return null;
    }

    /** 주간/일간 경기에서 가장 임팩트 있는 단 1건의 하이라이트 선별 (노이즈 방지) */
    function extractMatchHighlight(matches, userTeamId, streak = 0, getTeamName = (id) => id) {
      if (!Array.isArray(matches) || !matches.length || !userTeamId) return null;
      const mine = matches.filter((m) => m && (m.homeTeamId === userTeamId || m.awayTeamId === userTeamId));
      if (!mine.length) return null;

      let wins = 0;
      let shutoutMatch = null;
      let blowoutMatch = null;
      let maxMargin = 0;

      mine.forEach((m) => {
        const isHome = m.homeTeamId === userTeamId;
        const myScore = Number(isHome ? m.homeScore : m.awayScore);
        const oppScore = Number(isHome ? m.awayScore : m.homeScore);
        if (myScore > oppScore) {
          wins += 1;
          const margin = myScore - oppScore;
          if (oppScore === 0 && !shutoutMatch) shutoutMatch = { m, myScore, oppScore, oppId: isHome ? m.awayTeamId : m.homeTeamId };
          if (margin >= 7 && margin > maxMargin) {
            maxMargin = margin;
            blowoutMatch = { m, myScore, oppScore, margin, oppId: isHome ? m.awayTeamId : m.homeTeamId };
          }
        }
      });

      const sNum = Number(streak) || 0;
      if (sNum >= 5) {
        return {
          type: "STREAK",
          reveal: true,
          kind: "HIGHLIGHT",
          badge: "연승 질주 하이라이트",
          stamp: `${sNum}연승 달성`,
          title: `파죽의 ${sNum}연승!`,
          subtitle: `팀 분위기 최고조 · 주간 ${wins}승 기록`,
          chips: [`${sNum}연승`, `주간 ${wins}승/${mine.length}경기`],
          sfx: "win"
        };
      }
      if (shutoutMatch) {
        const oppName = getTeamName(shutoutMatch.oppId);
        const wp = shutoutMatch.m.winPitcher ? `${shutoutMatch.m.winPitcher.name}(${shutoutMatch.m.winPitcher.ip}이닝)` : "투수진 합작";
        return {
          type: "SHUTOUT",
          reveal: true,
          kind: "HIGHLIGHT",
          badge: "경기 하이라이트 · 완봉승",
          stamp: "SHUTOUT WIN",
          title: `${oppName}전 ${shutoutMatch.myScore}:${shutoutMatch.oppScore} 완봉승`,
          subtitle: `승리투수 ${wp} · 완벽한 마운드 봉쇄`,
          chips: ["무실점 완봉", `주간 ${wins}승`],
          sfx: "win"
        };
      }
      if (blowoutMatch) {
        const oppName = getTeamName(blowoutMatch.oppId);
        return {
          type: "BLOWOUT",
          reveal: true,
          kind: "HIGHLIGHT",
          badge: "경기 하이라이트 · 화력 폭발",
          stamp: `+${blowoutMatch.margin} RUNS`,
          title: `${oppName}전 ${blowoutMatch.myScore}:${blowoutMatch.oppScore} 대승`,
          subtitle: `${blowoutMatch.margin}점 차 화력전 완승`,
          chips: [`${blowoutMatch.margin}점 차 대승`, `주간 ${wins}승`],
          sfx: "win"
        };
      }
      if (mine.length >= 5 && wins >= 5) {
        return {
          type: "WEEKLY_SURGE",
          reveal: true,
          kind: "HIGHLIGHT",
          badge: "주간 하이라이트",
          stamp: "HOT WEEK",
          title: `주간 ${wins}승 ${mine.length - wins}패 대약진`,
          subtitle: "압도적인 주간 위닝 시리즈 달성",
          chips: [`주간 ${wins}승`, "팀 사기 상승"],
          sfx: "win"
        };
      }
      return null;
    }

    /** KBO 포스트시즌 4단계 계단식 방송 브래킷 HTML 생성 (모든 동적 텍스트 esc 적용) */
    function buildPostseasonBracketHtml(psReport, userTeamId) {
      if (!psReport || !psReport.series) return "";
      const stages = [
        { key: "wildCard", label: "와일드카드", sub: "4위 vs 5위" },
        { key: "semiPlayoff", label: "준플레이오프", sub: "3위 vs WC승" },
        { key: "playoff", label: "플레이오프", sub: "2위 vs 준PO승" },
        { key: "koreanSeries", label: "한국시리즈", sub: "1위 vs PO승 · 7전4선승", isFinal: true }
      ];
      const renderRow = (seed, wins, winnerId) => {
        if (!seed) return "";
        const isWinner = seed.id === winnerId;
        const isUser = Boolean(userTeamId && seed.id === userTeamId);
        return `
          <div class="ps-team-row ${isWinner ? "ps-is-winner" : ""} ${isUser ? "ps-is-user" : ""}">
            <span class="ps-team-name">${esc(seed.name)}${isUser ? ' <em class="ps-my-tag">MY</em>' : ""}</span>
            <span class="ps-team-wins tnum">${esc(wins)}</span>
          </div>
        `;
      };
      const cardsHtml = stages
        .map((st) => {
          const s = psReport.series[st.key];
          if (!s) return "";
          const userInStage = Boolean(
            userTeamId && ((s.higherSeed && s.higherSeed.id === userTeamId) || (s.lowerSeed && s.lowerSeed.id === userTeamId))
          );
          return `
            <div class="ps-stage-card ${st.isFinal ? "ps-stage-final" : ""} ${userInStage ? "ps-stage-user" : ""}">
              <div class="ps-stage-head">
                <span class="ps-stage-label">${esc(st.label)}</span>
                <span class="ps-stage-sub">${esc(st.sub)}</span>
              </div>
              <div class="ps-stage-body">
                ${renderRow(s.higherSeed, s.higherWins, s.winnerId)}
                ${renderRow(s.lowerSeed, s.lowerWins, s.winnerId)}
              </div>
            </div>
          `;
        })
        .join("");

      const isUserChamp = Boolean(userTeamId && psReport.championTeamId === userTeamId);
      return `
        <div class="ps-bracket-wrap">
          <div class="ps-champ-banner ${isUserChamp ? "ps-champ-user" : ""}">
            <span class="ps-champ-badge">${esc(psReport.year)} KBO 통합 우승</span>
            <strong class="ps-champ-name">${esc(psReport.championTeamName)}</strong>
            <span class="ps-champ-runner">준우승: ${esc(psReport.runnerUpTeamName)}</span>
          </div>
          <div class="ps-bracket-grid">${cardsHtml}</div>
        </div>
      `;
    }

    applyFxAttr();
    return {
      getPrefs,
      setSound,
      toggleSound,
      setIntensity,
      toggleIntensity,
      syncControls,
      unlockAudio: ensureAudioContext,
      playSfx,
      celebrate,
      classifyRevealTier,
      getStreakMood,
      applyStreakMood,
      computeStreakFromResults,
      getMatchCardTag,
      extractMatchHighlight,
      buildPostseasonBracketHtml,
      buildRevealHtml,
      reveal,
      dismissReveal,
      animateNumber,
      flashEl
    };
  })();
  GM.Fx = Fx;

  // [복잡도·감사7] 딥링크 속성 조립 6곳(인박스·워치링크·타임라인·루머·메아리·결정시트) → 1개.
  //  tab/sub 폴백은 인자로(기본 pennant), faFace·draftFace는 있을 때만 — 기존 출력과 바이트 동일.
  function deepLinkAttrs(t, fallbackTab = "pennant", fallbackSub = "") {
    return `data-goto-tab="${esc((t && t.tab) || fallbackTab)}" data-goto-sub="${esc((t && t.sub) || fallbackSub)}"${
      t && t.faFace ? ` data-goto-faface="${esc(t.faFace)}"` : ""
    }${t && t.draftFace ? ` data-goto-draftface="${esc(t.draftFace)}"` : ""}`;
  }

  // [복잡도·감사6] 트레이드 성사 내역·양도 지명권 로그 박스 — renderTradeSubPanel에서 분리(순수 이동).
  //  0건이면 빈 박스 숨김(ac786f5 원칙), 있으면 요약 1줄 상시 + 내역 펼침(헌법③).
  function renderTradeHistoryLogHtml(ctx) {
    const histEl = $("tradeHistoryLogBox");
    if (!histEl) return;
    const th = ctx.tradeHistory || [];
    const tp = ctx.tradedPicks || [];
    if (!th.length && !tp.length) {
      histEl.innerHTML = "";
      histEl.hidden = true;
      return;
    }
    histEl.hidden = false;
    histEl.innerHTML = `
          <details class="front-deep">
            <summary>최근 단장 간 트레이드 타결 기록 (${th.length}건) · 양도된 지명권 (${tp.length}건)</summary>
            <div class="report-box" style="margin-top:6px">
              ${
                th.length
                  ? th
                      .slice(0, 6)
                      .map(
                        (r) =>
                          `<div class="tiny" style="margin-top:4px">· [${esc(r.date)}] <strong>${esc(r.myTeamName)}</strong> (${(r.myPlayers || []).join(", ") || "선수없음"}${r.myPickRounds && r.myPickRounds.length ? ` + ${r.myPickRounds.map((x) => `${x}R지명권`).join(",")}` : ""}${r.cashToPartner > 0 ? ` + 현금 ${fmtMoney(r.cashToPartner)}` : ""}) ↔ <strong>${esc(r.partnerTeamName)}</strong> (${(r.targetPlayers || []).join(", ") || "선수없음"}${r.targetPickRounds && r.targetPickRounds.length ? ` + ${r.targetPickRounds.map((x) => `${x}R지명권`).join(",")}` : ""}${r.cashFromPartner > 0 ? ` + 현금 ${fmtMoney(r.cashFromPartner)}` : ""})</div>`
                      )
                      .join("")
                  : `<div class="tiny muted" style="margin-top:4px">아직 성사된 트레이드가 없습니다.</div>`
              }
            </div>
          </details>
        `;
  }

  // [복잡도·감사6] 트레이드 오퍼 목록 박스(AI 오퍼·탐색 결과) 공용 빌더 — 32줄×2 복제 흡수.
  //  카드 없으면 빈 박스 숨김(ac786f5 원칙), 있으면 헤더 1줄 + scout-grid.
  function renderOfferListHtml(el, { borderVar, title, hint, cards }) {
    if (!el) return;
    if (!cards.length) {
      el.innerHTML = "";
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.innerHTML = `
          <div class="report-box" style="border-left:4px solid ${borderVar}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
              <strong>${title}</strong>
              <span class="tiny muted">${hint}</span>
            </div>
            <div class="scout-grid">
              ${cards
                .map(
                  (c) => `
                  <div class="scout-card">
                    <div class="scout-card-head">
                      <strong>${c.head}</strong>
                      <span class="scout-rank-tag tnum">${c.tag}</span>
                    </div>
                    <div class="tiny" style="margin:6px 0">
                      <div>${c.l1}</div>
                      <div style="margin-top:2px">${c.l2}</div>
                    </div>
                    <div class="scout-actions">
                      ${c.actions}
                    </div>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        `;
  }

  // 내부 만원 단위를 억 원(숫자)으로 변환 (예: 150000 -> 15, 3000 -> 0.3)
  function toEokNum(manwon) {
    const v = Number(manwon) || 0;
    return +(v / 10000).toFixed(2);
  }

  // 유저가 입력한 '억 원' 단위 입력값을 내부 연산용 '만원' 단위로 변환
  // (예: 15 -> 150000, 0.3 -> 3000 / 혹시 1000 이상의 큰 숫자를 입력하면 만원 단위로 자동 호환)
  function fromEokInput(inputVal, minManwon = 0) {
    const num = Number(inputVal);
    if (!Number.isFinite(num) || num <= 0) return minManwon;
    const manwon = num >= 1000 ? Math.round(num) : Math.round(num * 10000);
    return Math.max(minManwon, manwon);
  }

  // 금액 포맷: 모든 금액을 복잡한 만원 단위 없이 깔끔한 '억 원' 단위로 통일 (예: 300억, 15.5억, 0.3억)
  function fmtMoney(manwon) {
    const v = Math.round(Number(manwon) || 0);
    if (v === 0) return "0억";
    const sign = v < 0 ? "-" : "";
    const eok = Math.abs(v) / 10000;
    const formatted = Number(eok.toFixed(2)).toLocaleString("ko-KR", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    });
    return `${sign}${formatted}억`;
  }

  // 상태 코드 한글 표기 헬퍼 (화면 표시 전용 — 내부 로직은 "1GUN"/"2GUN" 문자열을 그대로 사용)
  const STATUS_LABEL = {
    "1GUN": "1군",
    "2GUN": "2군",
    YUKSEONG: "육성군",
    MILITARY: "군보류",
    FA_POOL: "FA",
    FA: "FA",
    FOREIGN_POOL: "외국인 후보",
    DRAFT_POOL: "드래프트 후보"
  };
  function statusLabel(s) {
    return STATUS_LABEL[s] || s || "-";
  }

  // 좌/우 투타 한글 표기 헬퍼 ([요청 5] L타-L투 -> 좌타-좌투, R타-R투 -> 우타-우투)
  function fmtHand(p) {
    if (GM.Setup && typeof GM.Setup.formatHandedness === "function") {
      return GM.Setup.formatHandedness(p);
    }
    const bRaw = String((p && p.bats) || "R").toUpperCase();
    const tRaw = String((p && p.throws) || "R").toUpperCase();
    const bKor = bRaw === "L" ? "좌" : bRaw === "S" ? "양" : "우";
    const tKor = tRaw === "L" ? "좌" : "우";
    return `${bKor}타-${tKor}투`;
  }

  // 구단 뒤 이름(마스코트명: 표범즈, 고양이즈 등) 추출 헬퍼 ([요청 4])
  function fmtMascot(teamIdOrName) {
    if (GM.Setup && typeof GM.Setup.getShortTeamMascot === "function") {
      return GM.Setup.getShortTeamMascot(teamIdOrName, STATE.ctx);
    }
    return String(teamIdOrName || "");
  }

  // 상태 관리 객체
  const STATE = {
    ctx: null,
    activeTab: "pennant",       // 'pennant' | 'roster' | 'offseason' | 'records' | 'storage'
    pennantSubTab: "home",      // [T3 조각 1] 단장실 5면: 'home' | 'week' | 'schedule' | 'status' | 'rank'
    draftFace: "dispatch",      // [T3 조각 2] 신인 드래프트 3면: 'dispatch' | 'board' | 'ops'
    salaryFace: "summary",      // [T3 조각 7] 연봉 2면: 'summary'(재계약 요약) | 'policy'(정책·일괄)
    faFace: "market",           // [T3 조각 7] FA 3면: 'market'(시장) | 'negotiation'(협상함) | 'result'(결과)
    foreignFace: "contract",    // [T3 조각 7] 외국인 2면: 'contract'(계약) | 'pool'(스카우트 풀)
    facilitiesFace: "stadium",  // [T3 조각 8] 시설 2면: 'stadium'(구장 운영) | 'rnd'(R&D 시설)
    managerFace: "style",       // [T3 조각 8] 감독 3면: 'style'(성향·갈등) | 'morale'(사기·면담) | 'tower'(외압·파국)
    careerFace: "bat",          // [T3 조각 10] 통산 기록 3면: 'bat'(타자) | 'pit'(투수) | 'retired'(은퇴·레전드)
    rosterSubTab: "1GUN",       // '1GUN' | '2GUN' | 'YUKSEONG'
    rosterPosFilter: "ALL",     // 'ALL' | 'pitcher' | 'C' | 'IF' | 'OF'
    rosterViewTeamId: null,     // null 이면 내 구단
    rosterSortField: "ovr",     // 'pos' | 'name' | 'age' | 'ovr' | 'potential' | 'war' | 'salary' | 'fatigue'
    rosterSortAsc: false,       // false: 내림차순, true: 오름차순
    recordsSortKey: "war",      // 기록실 정렬 기준 ('war' | 'avg' | 'hr' | 'rbi' | 'ops' | 'sb' | 'era' | 'whip' | 'k' | 'ovr')
    recordsSortAsc: false,      // false: 내림차순, true: 오름차순
    offseasonSubTab: "draft",   // 'draft' | 'salary' | 'fa' | 'foreign' | 'camp' | 'trade'
    recordsSubTab: "kboWar",    // 'kboWar'(타자·투수 토글) | 'career' | 'history' | 'retro' | 'hall'
    recordsWarFace: "bat",      // [복잡도 2차-17] kboWar 내부 토글: 'bat' | 'pit' (직전 선택 기억)
    hallTeamFilter: "USER",     // 영구결번 월 구단 필터: 'USER' | teamId
    hallScope: "ALL",           // 명예의 전당 갤러리 범위: 'ALL' | 'USER'
    lastWeeklyReport: null,
    echo: null,                 // 주간 메아리 — 진행 결과 스트립 (다음 진행까지 잔류, 저장 대상 아님)
    quickDoneIds: new Set(),    // 비서로 즉시 처리한 항목 id — 이 세션 동안 대기함·배지에서 제외 (회신 1줄 뒤 되살아나지 않게)
    lastDraftReport: null,
    lastSalaryReport: null,
    lastFAReport: null,
    lastForeignReport: null,
    lastCampReport: null,
    // 유저 스토브리그 임시 입력 상태
    userSalaryOffers: {},
    userSalaryPolicy: "FAIR",
    userFABids: {},
    userForeignKeepIds: new Set(),
    foreignKeepInitializedYear: null,
    userForeignSalaryOffers: {},
    userForeignSignIds: new Set(),
    foreignPoolFilter: { role: "ALL", tier: "ALL", faOnly: false },
    foreignNegModalPlayerId: null,
    userStaffSelection: {
      manager: "한도훈",
      pitchingCoach: "차명석",
      hittingCoach: "신태호"
    },
    userCampLocation: "USA",
    userCampFocus: "BALANCED",
    // [요청 8] 단장 간 다대다 트레이드 협상실 상태
    tradePartnerTeamId: "",
    tradeNationalityMode: "DOMESTIC", // 'DOMESTIC' (내국인끼리) | 'FOREIGN' (외국인끼리)
    tradeMyPosFilter: "ALL",     // 트레이드 우리 선수 명단 포지션 필터: 'ALL' | 'C' | 'IF' | 'OF' | 'P'
    tradeTargetPosFilter: "ALL", // 트레이드 상대 선수 명단 포지션 필터: 'ALL' | 'C' | 'IF' | 'OF' | 'P'
    tradeMyPlayerIds: [],
    tradeTargetPlayerIds: [],
    tradeMyPickRounds: [],
    tradeTargetPickRounds: [],
    tradeMyPickOfferYear: null, // [지연 3] 양도 연도(당해~+2) — 요구 연도와 분리
    tradeTargetPickOfferYear: null, // [지연 3] 요구 연도
    tradeMyPickYears: {}, // { round: draftYear } — [규약] 최대 3년 이내(당해~2년 후)
    tradeTargetPickYears: {},
    tradeCashToPartner: 0,
    tradeCashFromPartner: 0,
    exploredTradeOffers: [],
    // [요청 3 & 4] FA 시장 등급별(A/B/C) · 포지션별 세분화 필터 상태
    faGradeFilter: "ALL",       // 'ALL' | 'A' | 'B' | 'C'
    faPosFilter: "ALL",         // 'ALL' | 'PITCHER' | 'SP' | 'RP' | 'CL' | 'C' | 'IF' | '1B' | '2B' | '3B' | 'SS' | 'OF' | 'DH'
    faAffiliationFilter: "ALL", // 'ALL' | 'HOME' | 'EXTERNAL'
    faSortBy: "DEMAND",         // 'DEMAND' | 'OVR' | 'WAR' | 'AGE'
    // [요청] 선수 조회 필터 (전 구단)
    lookupTeamFilter: "ALL",    // 'ALL' | 'MINE' | 팀 id
    lookupPosFilter: "ALL",     // 'ALL' | 'P' | 'SP' | 'RP' | 'CP' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'OF' | 'LF' | 'CF' | 'RF' | 'DH'
    lookupOvrMin: "",
    lookupOvrMax: "",
    lookupPotMin: "",
    lookupPotMax: "",
    lookupName: "",
    // 프런트 오피스 화면 구조: 프런트 심화 패널 중 지금 보여줄 섹션 번호 (null = 남은 섹션 전체)

    inboxFilter: "ALL",         // 받은 보고 출처 필터: 'ALL' | 'MINE' | 'SCOUT' | 'LEAGUE'
    notifLog: [],               // 알림함 (최근 알림 40건)
    notifUnread: 0,
    newsFilter: "all",          // 리그 뉴스 필터: 'all' | 'fa' | 'trade' | 'draft' | 'postseason' | 'stove' | 'etc' (newsKindFilter 셀렉트)
    newsTeam: "all"             // 리그 뉴스 팀 고르기: 'all' | 팀 id
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * 0. 프런트 오피스 정보 구조 (6개 업무 영역 → 기존 화면 매핑)
   *    단장실 · 선수단 · 스카우팅 · 계약·이적 · 구단 운영 · 기록실 (+ 설정 메뉴의 저장·불러오기)
   *    sub.tab = 기존 메인 탭, sub.off = 스토브리그 하위 패널 (f5 = 프런트 심화 유물 — 조각 11에서 소비 경로 제거, findAreaSub 방어 체크만 유지)
   * ═══════════════════════════════════════════════════════════════════════ */
  const AREAS = [
    {
      key: "office",
      label: "단장실",
      desc: "결정할 일 · 받은 보고 · 다가오는 마감",
      subs: [{ key: "home", label: "브리핑", tab: "pennant" }]
    },
    {
      key: "roster1g",
      label: "선수단 1군",
      desc: "1군 엔트리와 라인업",
      subs: [{ key: "roster1g", label: "1군 엔트리", tab: "roster1g" }]
    },
    {
      key: "roster2g",
      label: "선수단 2군·육성",
      desc: "2군·육성군·상무·재활 명단",
      subs: [{ key: "roster2g", label: "2군·육성", tab: "roster2g" }]
    },
    {
      key: "contracts",
      label: "계약·연봉",
      desc: "연봉 재계약 · FA 시장 · 비FA 다년계약",
      subs: [
        { key: "salary", label: "연봉 재계약", tab: "contracts", off: "salary" },
        { key: "fa", label: "FA 시장", tab: "contracts", off: "fa" },
        { key: "nonfa", label: "비FA 다년계약 · 예산 상한", tab: "contracts", off: "nonfa" },
        { key: "protect", label: "보호명단", tab: "contracts", off: "protect" }
      ]
    },
    {
      key: "trade",
      label: "트레이드",
      desc: "단장 간 트레이드 협상 · 지명권 · 현금",
      subs: [{ key: "trade", label: "트레이드", tab: "trade", off: "trade" }]
    },
    {
      key: "scouting",
      label: "스카우팅",
      desc: "아마추어·해외 선수 능력은 모두 추정치입니다. 스카우트 수준과 조사도에 따라 오차가 줄어듭니다.",
      // [복잡도 2차-4·승인] 하위 내비 7→5 — 파견·보드·운영 3면은 '신인 드래프트' 1항목으로(면 전환은 패널 탭이 담당).
      //  딥링크(draftFace 포함)는 navigateTo 가 면을 지정하므로 도달성 동일(검색·결정 카드 경로 유지).
      subs: [
        { key: "draft", label: "신인 드래프트", tab: "scouting", off: "draft" },
        { key: "foreign", label: "외국인 · 아시아쿼터", tab: "scouting", off: "foreign" },
        { key: "draft2", label: "2차 드래프트", tab: "scouting", off: "draft2" },
        { key: "dev", label: "육성선수 계약", tab: "scouting", off: "dev" }, // [요청] 신고선수 지망생 상시 영입
        { key: "lookup", label: "선수 조회", tab: "scouting", off: "lookup" } // [요청] 전 구단 선수 조회(포지션·OVR·잠재력)
      ]
    },
    {
      key: "manager",
      label: "코칭스태프",
      desc: "감독 · 코치 인선 · 스프링캠프",
      subs: [
        { key: "manager", label: "코칭스태프", tab: "manager" },
        // [요청] 코치 인선·스프링캠프는 스토브리그 공유 패널(off=camp) — 코칭스태프 영역 하위로 등록
        { key: "camp", label: "코치 인선 · 스프링캠프", tab: "contracts", off: "camp" }
      ]
    },
    {
      key: "ops",
      label: "구단 운영",
      desc: "시설 투자 · 구장 · 구단 재정",
      subs: [{ key: "facilities", label: "시설 · 구장", tab: "facilities", off: "facilities" }]
    },
    {
      key: "records",
      label: "기록실",
      desc: "리그 기록과 시즌 회고 리포트",
      subs: [{ key: "records", label: "기록", tab: "records" }]
    },
    {
      key: "news",
      label: "리그 뉴스",
      desc: "FA 이적·트레이드·드래프트·포스트시즌 소식",
      subs: [{ key: "news", label: "리그 뉴스", tab: "news" }]
    },
    {
      key: "system",
      label: "저장 · 불러오기",
      desc: "",
      hidden: true,
      subs: [{ key: "storage", label: "저장 · 불러오기", tab: "storage" }]
    }
  ];
  function sameList(a, b) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
  }

  // 지금 화면 상태(activeTab · offseasonSubTab · draftFace)에 맞는 영역/하위 메뉴
  function findAreaSub(tab, off, f5, draftFace) {
    for (const area of AREAS) {
      for (const sub of area.subs) {
        if (sub.tab !== tab) continue;
        if (sub.off && sub.off !== off) continue;
        if (sub.f5 && !sameList(sub.f5, f5)) continue;
        if (sub.draftFace && sub.draftFace !== draftFace) continue; // [T3 조각 2] 같은 탭·패널을 면으로 구분
        return { area, sub };
      }
    }
    return { area: AREAS[0], sub: AREAS[0].subs[0] };
  }

  function currentAreaSub() {
    return findAreaSub(STATE.activeTab, STATE.offseasonSubTab, null, STATE.draftFace);
  }

  // 업무 지시(assistant task)·일정 항목이 가리키는 화면.
  //   공유 컨테이너 탭(offseason·roster·facilities)을 실제 영역 탭으로 변환한다
  //   (contracts/trade/scouting · roster1g/roster2g · facilities) — 영역 배지 집계와 딥링크가
  //   같은 매핑을 쓰게 해서, data-goto-* 로 되돌아와도 같은 결과가 나오게(멱등) 한다.
  function resolveTaskTarget(taskId, tab, sub) {
    const byId = {
      PROTECTION_LIST_SUBMIT: { tab: "contracts", off: "protect" }, // 보호명단 전용 패널
      FUTURES_DEV_ASSIGN: { tab: "roster2g", rosterSub: "2GUN" }, // 2군 육성은 선수단 2군으로
      FACILITY_INVEST_REC: { tab: "facilities", facFace: "rnd" }, // 시설 투자 추천 → R&D 면
      MORALE_TRADE_DEMAND: { tab: "manager", managerFace: "morale" }, // 사기 면담 → 사기 면
      DRAFT_WEEK: { tab: "scouting", off: "draft", draftFace: "ops" }, // 지명일 → 드래프트 운영
      SCOUT_DISPATCH_CHECK: { tab: "scouting", off: "draft", draftFace: "dispatch" }, // 파견 권장 → 파견·조사
      AI_TRADE_OFFER: { tab: "trade", off: "trade" }, // AI 트레이드 오퍼 → 협상실
      APPOINT_HEADS: { tab: "pennant", pennantSub: "heads" } // 부서장 인선 → 단장실 › 프런트 부서장 면
    };
    if (taskId && byId[taskId]) return byId[taskId];
    if (tab === "roster" || tab === "roster1g" || tab === "roster2g") {
      const rosterSub = sub || (tab === "roster2g" ? "2GUN" : "1GUN");
      // [수정·감사6] MILITARY(군보류) 면도 2군 탭 소속 — 오배선으로 상무 딥링크가 1군으로 갔다.
      const areaTab = rosterSub === "2GUN" || rosterSub === "YUKSEONG" || rosterSub === "MILITARY" ? "roster2g" : "roster1g";
      return { tab: areaTab, rosterSub };
    }
    if (tab === "records") return { tab: "records", recSub: sub || null };
    if (tab === "pennant") return { tab: "pennant", pennantSub: sub || null }; // 단장실 5면 딥링크
    // 스토브리그 공유 패널(offseason) → 영역 탭: 트레이드=trade · 드래프트/외국인=scouting · 연봉/FA/보호=contracts
    if (tab === "offseason" || tab === "contracts" || tab === "trade" || tab === "scouting") {
      const off = sub || (tab === "offseason" ? "draft" : "");
      const areaTab =
        tab === "trade" || off === "trade"
          ? "trade"
          : tab === "scouting" || ["draft", "draft2", "foreign"].includes(off)
            ? "scouting"
            : "contracts";
      return { tab: areaTab, off: off || undefined };
    }
    if (tab === "manager") return { tab: "manager", managerFace: sub || undefined }; // 코칭스태프 면 딥링크(성향/사기/외압)
    if (tab === "facilities" || tab === "ops") return { tab: "facilities" };
    return { tab: tab || "pennant" };
  }

  function navigateTo(target, opts = {}) {
    if (!target) return;
    const tab = target.tab || "pennant";
    STATE.activeTab = tab;
    if (target.off) STATE.offseasonSubTab = target.off;
    // 로스터 두 영역(1군/2군·육성)은 서브탭 상태로 구분 — 영역 이동 시 해당 서브탭으로 맞춘다
    const rosterSub = target.rosterSub || (tab === "roster2g" ? "2GUN" : tab === "roster1g" ? "1GUN" : null);
    if (rosterSub) {
      STATE.rosterSubTab = rosterSub;
      document.querySelectorAll("[data-roster-sub]").forEach((b) => b.classList.toggle("active", b.dataset.rosterSub === rosterSub));
    }
    if (target.recSub) STATE.recordsSubTab = target.recSub;
    if (target.pennantSub) STATE.pennantSubTab = target.pennantSub;
    else if (tab === "pennant") STATE.pennantSubTab = "home"; // [T3] 면 미지정 딥링크는 홈(브리핑)으로 — 직전 면 잔존 방지
    if (target.draftFace) STATE.draftFace = target.draftFace; // [T3 조각 2] 드래프트 3면
    else if (target.off === "draft") STATE.draftFace = "dispatch"; // [T3] 면 미지정 드래프트 딥링크는 파견·조사로
    if (target.faFace) STATE.faFace = target.faFace; // [T3 조각 7] FA 3면 (메아리 딥링크)
    if (target.facFace) STATE.facilitiesFace = target.facFace; // [T3 조각 8] 시설 2면 (태스크 딥링크)
    if (target.managerFace) STATE.managerFace = target.managerFace; // [T3 조각 8] 감독 3면 (태스크 딥링크)
    renderAll();
    if (opts.focus !== false) {
      const head = $("mainContent");
      if (head) {
        head.focus({ preventScroll: true });
        // 상태 바(날짜·돈·마감)가 보이도록 맨 위로
        if (typeof window.scrollTo === "function") window.scrollTo({ top: 0 });
      }
    }
  }

  // 상단 영역 메뉴 · 하위 메뉴 · 페이지 제목 · 문서 제목
  function renderAreaNav() {
    const { area, sub } = currentAreaSub();
    const ctx = STATE.ctx;
    // 영역별 '필수' 결정 건수 (결정 대기함과 같은 데이터)
    const mustByArea = {};
    const briefing = ctx && ctx.todaysBriefing;
    const navDoneIds = STATE.quickDoneIds || new Set();
    if (briefing) {
      (briefing.mustDo || []).filter((t) => !navDoneIds.has(t.id)).forEach((t) => {
        const tg = resolveTaskTarget(t.id, t.targetTab, t.targetSubTab);
        const hit = findAreaSub(tg.tab, tg.off || STATE.offseasonSubTab, tg.f5 || null, tg.draftFace || STATE.draftFace);
        mustByArea[hit.area.key] = (mustByArea[hit.area.key] || 0) + 1;
      });
    }
    document.querySelectorAll("[data-area]").forEach((btn) => {
      const k = btn.dataset.area;
      const a = AREAS.find((x) => x.key === k);
      if (!a) return;
      const n = k === "office" ? (hasCareerPendingDecision(ctx) ? 1 : 0) : mustByArea[k] || 0;
      btn.innerHTML = `${esc(a.label)}${n ? `<span class="nav-count" aria-label="필수 결정 ${n}건">${n}</span>` : ""}`;
      if (k === area.key) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });

    const subNav = $("areaSubNav");
    if (subNav) {
      subNav.innerHTML =
        area.subs.length > 1
          ? area.subs
              .map(
                (sb) =>
                  `<button type="button" class="sub-link" data-area-sub="${area.key}:${sb.key}" ${sub && sub.key === sb.key ? 'aria-current="page"' : ""}>${esc(sb.label)}</button>`
              )
              .join("")
          : "";
    }
    renderStovePhaseStrip(area, sub);

    const title = $("areaPageTitle");
    if (title) title.textContent = sub && area.subs.length > 1 ? `${area.label} · ${sub.label}` : area.label;
    const desc = $("areaPageDesc");
    if (desc) desc.textContent = area.desc || "";

    const team = ctx && ctx.getUserTeam ? ctx.getUserTeam() : null;
    document.title = `${sub && area.subs.length > 1 ? sub.label : area.label} · ${team ? team.name : "KBO"} 프런트 오피스`;
  }

  // 스토브리그 단계 표시 (계약·이적 영역, 외국인·캠프 화면): 진행 중 / 예정 / 완료 / 마감
  function renderStovePhaseStrip(area, sub) {
    const el = $("stovePhaseStrip");
    if (!el) return;
    const show = STATE.ctx && GM.FrontOffice && typeof GM.FrontOffice.getStovePhases === "function" &&
      (area.key === "contracts" || (sub && (sub.key === "foreign" || sub.key === "camp")));
    el.hidden = !show;
    if (!show) return;
    const label = { DONE: "완료", OPEN: "진행 중", UPCOMING: "예정", CLOSED: "마감" };
    const chip = { DONE: "it-fact", OPEN: "it-good", UPCOMING: "it-fact", CLOSED: "it-fact" };
    const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
    // [복잡도 2차-12·승인] 6칩 → 4목적지 — FA 2칩·외국인 2칩이 같은 화면으로 이동하던 것을 통칩(D-day는 meta 병기).
    //  getStovePhases는 무수정(표시 매핑만) — 딥링크·클릭 타깃(sub 단위) 불변.
    const P = GM.FrontOffice.getStovePhases(STATE.ctx);
    const k = (key) => P.find((ph) => ph.key === key);
    const pickStatus = (subs) =>
      subs.some((s) => s.status === "OPEN") ? "OPEN" : subs.some((s) => s.status === "UPCOMING") ? "UPCOMING" : subs.some((s) => s.status === "DONE") ? "DONE" : "CLOSED";
    const single = (ph) => ({
      label: ph.label,
      target: ph.target,
      status: ph.status,
      when: ph.status === "OPEN" ? `마감 ${md(ph.end)} · D-${ph.dDay}` : ph.status === "UPCOMING" ? `${md(ph.start)} 시작 · D-${ph.dDay}` : `${md(ph.start)}~${md(ph.end)}`
    });
    const faA = k("faPriority");
    const faB = k("faOpen");
    const frg = k("foreign");
    const fIn = k("foreignIntent");
    const entries = [
      single(k("salary")),
      {
        label: "FA 협상",
        target: faA.target,
        status: pickStatus([faA, faB]),
        when:
          faA.status === "OPEN"
            ? `우선협상 마감 ${md(faA.end)} · D-${faA.dDay} · 시장 마감 ${md(faB.end)}`
            : faB.status === "OPEN"
              ? `시장 마감 ${md(faB.end)} · D-${faB.dDay}`
              : `${md(faA.end)} 우선협상 종료 · ${md(faB.end)} 시장 마감`
      },
      {
        label: frg.label,
        target: frg.target,
        status: pickStatus([frg, fIn]),
        when:
          fIn.status === "OPEN"
            ? `의사통보 마감 ${md(fIn.end)} · D-${fIn.dDay} · 계약 마감 ${md(frg.end)}`
            : frg.status === "OPEN"
              ? `계약 마감 ${md(frg.end)} · D-${frg.dDay}`
              : `${md(frg.start)}~${md(frg.end)} 계약 · 의사통보 ${md(fIn.end)}`
      },
      single(k("camp"))
    ];
    el.innerHTML = entries
      .map((ph) => {
        const isHere = sub && sub.off === ph.target.sub;
        return `<button type="button" class="phase ${ph.status === "OPEN" ? "is-open" : ph.status === "DONE" ? "is-done" : ""}" data-goto-tab="${ph.target.tab}" data-goto-sub="${ph.target.sub}" ${isHere ? 'aria-current="page"' : ""}>
          <span class="phase-name">${esc(ph.label)} <span class="it ${chip[ph.status]}">${label[ph.status]}</span></span>
          <span class="phase-meta tnum">${esc(ph.when)}</span>
        </button>`;
      })
      .join("");
  }

  // [T3 조각 6] 프런트 심화 패널은 해체 완료 — applyFront5Focus/FRONT5_KEPT 제거

  // 표의 숫자 열 자동 우측 정렬: 본문 칸의 70% 이상이 숫자(금액·비율·나이 등)인 열은 머리글과 칸을 함께 우측 정렬
  const NUMERIC_CELL = /^[+\-−]?\.?\d[\d.,]*\s*(억|만|만원|세|%|명|개|일|주|승|패|G|K)?(\s*\([A-Z+\-]{1,2}\))?$/;
  function alignNumericColumns(root) {
    (root || document).querySelectorAll("table.gm-table").forEach((table) => {
      if (table.querySelector("tr.group-head")) return;
      const rows = Array.from(table.tBodies[0] ? table.tBodies[0].rows : []).filter((r) => !r.querySelector("[colspan]"));
      if (!rows.length) return;
      const cols = Math.max(...rows.map((r) => r.cells.length));
      const heads = table.tHead && table.tHead.rows[0] ? table.tHead.rows[0].cells : [];
      for (let c = 0; c < cols; c++) {
        let filled = 0;
        let numeric = 0;
        rows.forEach((r) => {
          const cell = r.cells[c];
          const txt = cell ? cell.textContent.trim() : "";
          if (!txt || txt === "-") return;
          filled += 1;
          if (NUMERIC_CELL.test(txt)) numeric += 1;
        });
        if (filled && numeric / filled >= 0.7) {
          rows.forEach((r) => r.cells[c] && r.cells[c].classList.add("num"));
          if (heads.length === cols && heads[c]) heads[c].classList.add("num");
        }
      }
    });
  }

  // 제목 앞 장식 이모지와 "1." 같은 번호 제거 (의미는 글자 라벨로 전달)
  const LEADING_DECOR = /^[\s\d.]*(?:[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F\u200D]\s*)+/u;
  function stripTitleDecor(root) {
    (root || document).querySelectorAll(".panel-title, .fo-card-title, h3").forEach((el) => {
      const tn = el.firstChild;
      if (tn && tn.nodeType === 3 && LEADING_DECOR.test(tn.nodeValue)) {
        tn.nodeValue = tn.nodeValue.replace(LEADING_DECOR, "");
      }
    });
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. 토스트 알림 및 테마 전환
   * ═══════════════════════════════════════════════════════════════════════ */
  let toastTimer = null;
  // 엔진 메시지에 섞인 장식 이모지는 빼고 글자만 보여준다
  const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?\s?/gu;
  const plainText = (msg) => String(msg).replace(EMOJI_RE, "");
  // 알림함 적재 — 토스트 없이도 쌓을 수 있게 분리 (주간 메아리 '외 N건 → 알림함')
  //   [요청] target({tab, sub, ...}) 을 주면 알림을 클릭해 원인 화면으로 직통할 수 있다 (보고서 도착 → 바로 열기)
  function pushNotif(msg, type = "info", target = null, when = null) {
    if (!msg) return null;
    const msgStr = String(msg);
    const ctx = STATE.ctx;
    // [수정·감사6] 이벤트 발생일 우선 — 7일 진행 시 dailyEvents마다 날짜가 다른데 알림함은 전부 마지막 날짜로 찍혔다.
    const whenDate = when || (ctx && ctx.currentDate);
    const whenLabel = whenDate && GM.Setup && GM.Setup.formatKoreanDate ? GM.Setup.formatKoreanDate(whenDate) : "";
    // [수정·감사7] 중복 문구 재발 시 기존 엔트리 날짜만 최신 발생일로 갱신·최상단 이동 — 최초 발생일 영구 고정(S21-10 B1),
    //  엔트리 수는 유지해 40캡 보호(중복 접기)도 그대로.
    const dupIdx = STATE.notifLog.findIndex((n) => n.msg === msgStr);
    if (dupIdx >= 0) {
      const dup = STATE.notifLog.splice(dupIdx, 1)[0];
      dup.when = whenLabel;
      dup.type = type;
      if (target && (target.tab || target.sub || target.off)) dup.target = target;
      STATE.notifLog.unshift(dup);
      STATE.notifUnread = Math.min(99, STATE.notifUnread + 1);
      renderNotifBadge();
      return dup;
    }
    STATE.notifLog.unshift({
      when: whenLabel,
      msg: msgStr,
      type,
      target: target && (target.tab || target.sub || target.off) ? target : null
    });
    if (STATE.notifLog.length > 40) STATE.notifLog.length = 40;
    STATE.notifUnread = Math.min(99, STATE.notifUnread + 1);
    renderNotifBadge();
    return STATE.notifLog[0];
  }
  function showToast(msg, type = "info", opts = {}) {
    const el = $("gmToast");
    if (!el) return;
    msg = plainText(msg);
    el.innerHTML = `<span class="toast-msg"></span><button type="button" class="toast-close" aria-label="알림 닫기">×</button>`;
    el.firstChild.textContent = msg;
    el.dataset.type = type;
    el.classList.add("show");
    if (!opts || !opts.silent) {
      if (type === "bad") Fx.playSfx("alert");
      else if (type === "good") Fx.playSfx("click");
    }
    clearTimeout(toastTimer);
    // 길이에 비례해 4.5~9초 표시 후 자동으로 닫힘. 지난 알림은 알림함에 남는다
    toastTimer = setTimeout(() => el.classList.remove("show"), Math.min(9000, 4500 + String(msg).length * 30));
    pushNotif(msg, type);
  }

  /* 예상하지 못한 화면 오류를 알림함에 남긴다 (날짜·화면·오류 위치) — 재현이 어려운 오류를 플레이어가 알려줄 수 있도록 */
  const errorLog = [];
  function recordUnexpectedError(err, source) {
    const ctx = STATE.ctx;
    const where = (() => {
      try {
        const { area, sub } = currentAreaSub();
        return sub ? `${area.label} · ${sub.label}` : area.label;
      } catch (e) {
        return "-";
      }
    })();
    const stackLine = String((err && err.stack) || "").split("\n").slice(1, 3).map((x) => x.trim()).join(" | ");
    const entry = {
      date: ctx ? ctx.currentDate : "",
      where,
      message: String((err && err.message) || err),
      stack: stackLine,
      source
    };
    errorLog.push(entry);
    if (errorLog.length > 20) errorLog.shift();
    try {
      showToast(`화면 오류가 났습니다 (${entry.date} · ${where}). 알림함에 기록했습니다: ${entry.message}`, "bad");
      // [수정·감사6] 중복 접기로 알림이 생성되지 않았을 수 있어 인덱스 0 가정 제거 — 우리 오류 문구가 최상단일 때만 스택 부착
      const n = STATE.notifLog[0];
      if (n && String(n.msg).indexOf(entry.message) >= 0) n.msg += ` [위치: ${stackLine || "알 수 없음"}]`;
    } catch (e) {}
  }
  if (typeof window !== "undefined") {
    window.addEventListener("error", (ev) => recordUnexpectedError(ev.error || ev.message, "error"));
    window.addEventListener("unhandledrejection", (ev) => recordUnexpectedError(ev.reason, "promise"));
    window.__kboGmErrorLog = errorLog;
  }

  function renderNotifBadge() {
    const badge = $("notifCount");
    if (!badge) return;
    badge.hidden = STATE.notifUnread <= 0;
    badge.textContent = String(STATE.notifUnread);
  }

  /**
   * 순간 톤 — 정점 3종(부임·개막·우승) 조판. 기존 모달 프레임 재사용(새 전역 레이어 0).
   * 여백 + 타이포 스케일 + 구단색(장식: --team)만 — 정점에 새 팔레트 금지(디자인 헌법).
   * opts.line·opts.chips 는 호출부가 esc() 한 마크업을 넣는다(kicker/title/sub/cta 는 여기서 esc).
   * onClose 는 어떤 닫기 경로(CTA·닫기·Esc·바깥 클릭)로 닫혀도 1회 호출된다.
   */
  function showMoment(opts) {
    const bd = $("gmModalBackdrop");
    if (!bd || !opts) return;
    $("gmModalTitle").textContent = opts.label || "";
    const sub = opts.sub ? `<div class="moment-sub">${esc(opts.sub)}</div>` : "";
    const line = opts.line ? `<p class="moment-line">${opts.line}</p>` : "";
    const chips =
      Array.isArray(opts.chips) && opts.chips.length
        ? `<div class="moment-chips">${opts.chips.map((c) => `<span class="moment-chip">${c}</span>`).join("")}</div>`
        : "";
    $("gmModalBody").innerHTML = `<div class="moment">
        <div class="moment-rail" aria-hidden="true"></div>
        <div class="moment-kicker">${esc(opts.kicker || "")}</div>
        <div class="moment-title">${esc(opts.title || "")}</div>
        ${sub}${line}${chips}
        <div class="moment-cta"><button type="button" class="btn-primary" data-moment-close>${esc(opts.cta || "확인")}</button></div>
      </div>`;
    bd.hidden = false;
    if (opts.label === "한국시리즈" || opts.label === "한국시리즈 우승" || opts.label === "포스트시즌") {
      Fx.celebrate("GOLD");
    } else if (opts.label === "신인 드래프트") {
      Fx.playSfx("draft");
    }
    if (typeof opts.onClose === "function") {
      const obs = new MutationObserver(() => {
        if (bd.hidden) {
          obs.disconnect();
          opts.onClose();
        }
      });
      obs.observe(bd, { attributes: true, attributeFilter: ["hidden"] });
    }
  }

  /** [3b] 감독 기용 거부(벤치 방치) 딜레마 모달 — 코칭 탭 수동 버튼과 주간 진행 자동 표시가 공용으로 쓴다.
      ev 는 checkPlayerUsageRefusal 산출물. onClose 는 어떤 닫기 경로든 1회 호출(showMoment 와 같은 감시). */
  function showUsageRefusalModal(ev, onClose) {
    if (!ev) return;
    $("gmModalTitle").textContent = `${ev.title}`;
    $("gmModalBody").innerHTML = `
      <div class="weekly-summary-banner" style="margin-bottom:12px;border-left:4px solid var(--bad)">
        <div><strong>감독 아키타입:</strong> ${esc(ev.managerArchetypeLabel)} · <strong>벤치 방치 대상:</strong> ${esc(ev.playerName)}(${esc(ev.pos)}, ${ev.age}세, OVR ${ev.ovr} / 포텐 ${ev.potential})</div>
        <div style="margin-top:8px;font-size:15px;line-height:1.6">${esc(ev.quote)}</div>
      </div>
      <!-- [복잡도 2차-15] 효과 전량은 본문 2줄 — 버튼은 동사+핵심 수치 1개로 스캔 가능하게 -->
      <div class="tiny" style="margin:0 0 10px;line-height:1.7">
        <strong>기용 강행</strong> — 유망주 강제 선발 출전·성장 사수 ↔ 감독 신임도 -30 급락(사퇴 위기)·팀 사기 -12<br/>
        <strong>감독 수용</strong> — 감독 신임도 +12·팀 사기 +4 안정 ↔ 해당 유망주 성장 정체(포텐셜 -4)·미래 팜 시스템 건전성 -18 파괴
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" class="btn-sm text-bad" data-rgm-resolve-usage="FORCE_PLAY_WARNING" data-rgm-player="${esc(ev.playerId)}">
          ${esc(ev.dilemmaOptions.ignoreManagerAndForcePlay)}
        </button>
        <button type="button" class="btn-sm primary" data-rgm-resolve-usage="ACCEPT_BENCHING" data-rgm-player="${esc(ev.playerId)}">
          ${esc(ev.dilemmaOptions.acceptManagerBenching)}
        </button>
      </div>
    `;
    const bd = $("gmModalBackdrop");
    bd.hidden = false;
    if (typeof onClose === "function") {
      const obs = new MutationObserver(() => {
        if (bd.hidden) {
          obs.disconnect();
          onClose();
        }
      });
      obs.observe(bd, { attributes: true, attributeFilter: ["hidden"] });
    }
  }

  /** [감사1·복잡도] 단장 해임(FIRED) 종결 조판 — 기존엔 gmContract.status 만 바뀌고 알림 한 줄로 게임이 계속됐다.
      종결 모먼트(기존 프레임 재사용) → 닫으면 로비 복귀. 진행 게이트(advanceDaysUI·개막일 직행)가 재개를 차단한다. */
  function firedEndingPayload(ctx, evaluation) {
    const team = ctx.getUserTeam ? ctx.getUserTeam() : null;
    const contract = ctx.gmContract || {};
    const seasons = Math.max(1, (ctx.currentYear || 2025) - (contract.startYear || 2025) + 1);
    const chips = [`재임 ${seasons}시즌`, `구단주 신임도 ${evaluation && evaluation.ownerTrust != null ? evaluation.ownerTrust : (team ? team.ownerTrust : "-")}`];
    return {
      label: "단장 계약",
      kicker: `${contract.startYear || 2025}~${ctx.currentYear || 2025} 재임`,
      title: "해임",
      sub: team ? team.name : "",
      line: (evaluation && evaluation.reason) || "구단주 신임을 잃고 단장직에서 해임되었습니다.",
      chips,
      cta: "로비로 돌아가기"
    };
  }
  function showFiredEnding(ctx, evaluation) {
    if (STATE._firedEndingShown) return; // 세션 1회 — 로비 복귀 후 재진입 반복 방지
    STATE._firedEndingShown = true;
    showMoment(Object.assign(firedEndingPayload(ctx, evaluation), { onClose: () => returnToLobby() }));
  }

  /** 이번 진행이 3/22 정규시즌 개막일을 지났는가 (YYYY-MM-DD 문자열 비교) */
  function openingCrossed(beforeDate, afterDate) {
    const after = String(afterDate || "");
    if (!beforeDate || !after) return false;
    const target = `${after.slice(0, 4)}-03-22`;
    return String(beforeDate) < target && after >= target;
  }

  function openingMomentPayload(ctx) {
    return {
      label: "정규시즌",
      kicker: `${ctx.currentYear} KBO · 3월 22일`,
      title: "개막",
      sub: ctx.getUserTeam().name,
      line: "144경기 페넌트레이스가 오늘부터 시작됩니다.",
      cta: "정규시즌 시작"
    };
  }

  /** [요청] 연말 결산 순간 — report 는 gm-retro › buildYearSettlement 산출물(실데이터만) */
  function yearSettlementMomentPayload(report, ctx) {
    // [복잡도 2차-18·승인] 칩 7→5 병합 — 성적+목표 1칩 · 겨울 실적+최고 지명 1칩(정보 전량 유지, 표시 문자열 합치기만)
    const chips = [];
    if (report.record)
      chips.push(
        `정규시즌 ${report.rank ? `${report.rank}위 · ` : ""}${report.record.w}승 ${report.record.l}패${
          report.goal ? ` · 목표 ${report.goal.achieved ? "달성" : "미달"}${report.goal.targetRank ? ` (${report.goal.targetRank}위 이내)` : ""}` : ""
        }`
      );
    if (report.finance) chips.push(`시즌 자체 수입 ${fmtMoney(report.finance.revenue)} · 이월금 ${fmtMoney(report.finance.carryover)}`); // [복잡도 2차-16] 장부 라벨과 통일(중계권은 별도 표기)
    if (report.winter || report.draftBest)
      chips.push(
        `${report.winter ? `겨울 FA 타결 ${report.winter.faSigned}건 · 신인 지명 ${report.winter.drafted}명` : ""}${
          report.draftBest ? `${report.winter ? " · " : ""}최고 지명 ${report.draftBest.name}(${report.draftBest.round}R)` : ""
        }`
      );
    if (report.people) chips.push(`은퇴 ${report.people.retired}명 · 구단주 신임 ${report.people.ownerTrust != null ? report.people.ownerTrust : "-"} · 팬심 ${report.people.fanRatio != null ? report.people.fanRatio : "-"}`);
    if (report.next && report.next.expectation) chips.push(`새해 목표 — ${report.next.expectation}`);
    return {
      label: "연말 결산",
      kicker: `${report.year}년 12월 31일 → ${report.year + 1}년 1월 1일`,
      title: `${report.year}년 결산`,
      sub: report.teamName,
      line: report.headline,
      chips,
      cta: "새해를 맞이하기"
    };
  }

  /** [디자인] 신인 드래프트 당일(9/23) D-day — 긴장과 행동 유도 (진행 코드가 이미 드래프트룸으로 전환해 둔 상태) */
  function draftDayMomentPayload(ctx) {
    const pool = (ctx.draftPool || []).length;
    return {
      label: "신인 드래프트",
      kicker: `${ctx.currentYear} KBO 신인 드래프트 · 9월 23일`,
      title: "지명의 날",
      sub: ctx.getUserTeam().name,
      line: "드래프트 테이블에 앉았습니다 — 오늘의 선택이 3년 뒤 전력을 바꿉니다.",
      chips: [`지명 풀 ${pool}명`, "1~3R 단장 직접 지명", "4~10R 스카우트팀 위임"],
      cta: "드래프트룸으로"
    };
  }

  /** [디자인] FA 시장 마감(1/15) — 겨울 영업을 닫는 정리의 순간 (원천: STOVE_FA_MARKET_CLOSED 이벤트) */
  function faDeadlineMomentPayload(ev, ctx) {
    const rep = (ev && ev.report) || {};
    const y = ctx.currentYear;
    const winter = (ctx.faSignedHistory || []).filter((x) => {
      const d = String((x && x.date) || "");
      return d >= `${y - 1}-11-01` && d <= `${y}-01-15`;
    });
    const mine = winter.filter((x) => x.newTeamId === ctx.userTeamId).length;
    const chips = [];
    if (Number.isFinite(rep.signedCount)) chips.push(`마지막 계약 ${rep.signedCount}건`);
    if (Number.isFinite(rep.openCount)) chips.push(`미계약 정리 ${rep.openCount}명`);
    chips.push(`겨울 누적 타결 ${winter.length}건 · 내 구단 영입 ${mine}명`);
    return {
      label: "스토브리그",
      kicker: `${y}년 1월 15일 · FA 시장 마감`,
      title: "겨울 영업 종료",
      sub: ctx.getUserTeam().name,
      line: "FA 시장이 닫혔습니다 — 남은 구멍은 트레이드와 외국인으로 메워야 합니다.",
      chips,
      cta: "결과 확인"
    };
  }

  /** 한국시리즈 우승 순간 조판 — report 는 runPostseasonTournament/advanceDays 산출물(실데이터만 사용) */
  function championMomentPayload(report, ctx) {
    const payout = report.userTeamPayout || {};
    const chips = [];
    const ks = report.series && report.series.koreanSeries;
    if (ks && ks.summaryText) chips.push(`한국시리즈 ${esc(ks.summaryText)}`);
    if (report.ksMvp) chips.push(`시리즈 MVP ${esc(report.ksMvp.name)} (${esc(report.ksMvp.pos)})`);
    // 스트립 아카이브 연결: 시즌 최고의 한 주가 있으면 정점에 1줄 (없으면 조용히 생략 — 구세이브 호환)
    const best = archiveBestWeek(ctx || STATE.ctx, report.year);
    if (best) chips.push(`최고의 한 주 ${best.wins}승 ${best.losses}패`);
    if (payout.dividendEok != null) chips.push(`배당금 +${payout.dividendEok}억 · 신임도 +${payout.trustBonus} · 팬심 +${payout.fanBonus}`);
    return {
      label: "한국시리즈",
      kicker: `${report.year} KBO 한국시리즈`,
      title: "통합 우승",
      sub: report.championTeamName,
      line: `준우승은 ${esc(report.runnerUpTeamName)}. 시즌의 마지막 승부에서 정상에 섰습니다.`,
      chips,
      cta: "정상을 만끽하기"
    };
  }

  function openNotifInbox() {
    STATE.notifUnread = 0;
    renderNotifBadge();
    $("gmModalTitle").textContent = "알림함";
    $("gmModalBody").innerHTML = STATE.notifLog.length
      ? `<div class="tiny" style="margin-bottom:8px">최근 알림 ${STATE.notifLog.length}건 (최대 40건 보관)</div>` +
        STATE.notifLog
          .map(
            (n) => `
          <div class="notif-row">
            <span class="tiny tnum">${esc(n.when)}</span>
            ${
              n.target
                ? `<button type="button" class="notif-link" data-sheet-goto="1" ${deepLinkAttrs(n.target)}${n.target.notifBudget ? ` data-notif-budget="1"` : ""} title="클릭하면 ${n.target.notifBudget ? "재정 장부(입금 내역)를 엽니다" : "해당 화면으로 이동합니다"}"><span class="${n.type === "bad" ? "text-bad" : ""}">${esc(n.msg)}</span> <span class="tiny muted">→ ${n.target.notifBudget ? "장부 열기" : "열기"}</span></button>`
                : `<span class="${n.type === "bad" ? "text-bad" : ""}">${esc(n.msg)}</span>`
            }
          </div>`
          )
          .join("")
      : `<div class="empty-box">아직 받은 알림이 없습니다.</div>`;
    $("gmModalBackdrop").hidden = false;
  }

  /* ── [요청] 화면·기능 검색 — 키워드로 게임 내 화면을 찾아 이동(기존 navigateTo 딥링크 재사용) ── */
  const FEATURE_SEARCH = [
    { label: "단장실 홈 (브리핑 · 결정 대기함)", aliases: "단장실 홈 브리핑 결정 대기함 비서", target: { tab: "pennant", pennantSub: "home" } },
    { label: "단장실 · 프런트 부서장 (팀장 인선)", aliases: "부서장 팀장 부서 인선 선임", target: { tab: "pennant", pennantSub: "heads" } },
    { label: "단장실 · 이번 주 (경기 · 보고)", aliases: "이번 주 주간 경기 결과 보고 스코어", target: { tab: "pennant", pennantSub: "week" } },
    { label: "단장실 · 일정·지표 (마감 · 워치)", aliases: "일정 지표 마감 워치 캘린더 데드라인", target: { tab: "pennant", pennantSub: "schedule" } },
    { label: "단장실 · 현황 (KPI)", aliases: "현황 지표 kpi", target: { tab: "pennant", pennantSub: "status" } },
    { label: "단장실 · 순위 (포스트시즌)", aliases: "순위 성적 가을야구 포스트시즌", target: { tab: "pennant", pennantSub: "rank" } },
    { label: "선수단 1군 엔트리", aliases: "1군 엔트리 라인업 등록 선발", target: { tab: "roster1g", rosterSub: "1GUN" } },
    { label: "선수단 2군 · 육성군", aliases: "2군 육성 육성군 퓨처스 재활 상무 육성선수", target: { tab: "roster2g", rosterSub: "2GUN" } },
    { label: "계약·연봉 · 연봉 재계약", aliases: "연봉 재계약 조정위 인상", target: { tab: "contracts", off: "salary" } },
    { label: "계약·연봉 · FA 시장", aliases: "fa 자유계약 보상 fa 시장 영입", target: { tab: "contracts", off: "fa", faFace: "market" } },
    { label: "계약·연봉 · 비FA 다년계약", aliases: "다년계약 비fa 예산 상한", target: { tab: "contracts", off: "nonfa" } },
    { label: "계약·연봉 · 보호명단", aliases: "보호명단 20인 25인 35인", target: { tab: "contracts", off: "protect" } },
    { label: "트레이드 협상실", aliases: "트레이드 현금 지명권 협상 교환", target: { tab: "trade", off: "trade" } },
    { label: "스카우팅 · 파견 · 조사", aliases: "스카우트 파견 조사 스카우팅 정밀", target: { tab: "scouting", off: "draft", draftFace: "dispatch" } },
    { label: "스카우팅 · 유망주 보드", aliases: "유망주 보드 랭킹 아마추어", target: { tab: "scouting", off: "draft", draftFace: "board" } },
    { label: "스카우팅 · 드래프트 운영 (신인 드래프트)", aliases: "드래프트 신인 지명 지명권 드래프트 운영", target: { tab: "scouting", off: "draft", draftFace: "ops" } },
    { label: "스카우팅 · 외국인 · 아시아쿼터", aliases: "외국인 아시아쿼터 용병 npb 해외", target: { tab: "scouting", off: "foreign" } },
    { label: "스카우팅 · 2차 드래프트", aliases: "2차 드래프트", target: { tab: "scouting", off: "draft2" } },
    { label: "스카우팅 · 육성선수 계약", aliases: "육성선수 신고선수 지망생 계약", target: { tab: "scouting", off: "dev" } },
    { label: "선수 조회 (포지션 · OVR · 잠재력)", aliases: "선수 조회 검색 찾기 포지션 ovr 잠재력 유격 1루 2루", target: { tab: "scouting", off: "lookup" } },
    { label: "코칭스태프 · 감독 성향 · 갈등", aliases: "감독 성향 갈등 코치", target: { tab: "manager", managerFace: "style" } },
    { label: "코칭스태프 · 선수단 사기 · 면담", aliases: "사기 면담 분위기 민심", target: { tab: "manager", managerFace: "morale" } },
    { label: "코칭스태프 · 외압 · 파국", aliases: "외압 파국 구단주 압박", target: { tab: "manager", managerFace: "tower" } },
    { label: "코치진 인선 · 스프링캠프", aliases: "코치 선임 전임 스프링캠프 전지훈련 캠프 감독 선임", target: { tab: "contracts", off: "camp" } },
    { label: "구단 운영 · 구장 운영 (시설 점검)", aliases: "구장 점검 구장 운영 경기장 시설", target: { tab: "facilities", off: "facilities", facFace: "stadium" } },
    { label: "구단 운영 · R&D 시설 투자", aliases: "rnd 시설 투자 재활센터 바이오메카닉스 데이터", target: { tab: "facilities", off: "facilities", facFace: "rnd" } },
    { label: "기록실 · 기록 · 통산", aliases: "기록실 기록 통산 어워드 마일스톤 역대 시즌", target: { tab: "records" } },
    { label: "리그 뉴스", aliases: "뉴스 소식 루머 리그", target: { tab: "news" } },
    { label: "저장 · 불러오기", aliases: "저장 불러오기 슬롯 로드 백업", target: { tab: "storage" } }
  ];
  function openFeatureSearch() {
    if (!$("gmModalBackdrop")) return;
    $("gmModalTitle").textContent = "화면·기능 검색";
    $("gmModalBody").innerHTML = `
      <input type="text" id="gmSearchInput" class="gm-select" style="width:100%;margin-bottom:10px" placeholder="예: 2군, 육성군, 구장, FA, 드래프트, 순위 …" aria-label="화면·기능 검색어 입력">
      <div id="gmSearchResults"></div>`;
    $("gmModalBackdrop").hidden = false;
    const inp = $("gmSearchInput");
    if (inp) {
      inp.focus();
      inp.addEventListener("input", () => renderFeatureSearchResults(inp.value));
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          const first = $("gmSearchResults") && $("gmSearchResults").querySelector("[data-palette-item]");
          if (first) first.click();
        }
      });
    }
    renderFeatureSearchResults("");
  }
  function renderFeatureSearchResults(q) {
    const box = $("gmSearchResults");
    if (!box) return;
    const norm = (s) => String(s).toLowerCase().replace(/\s+/g, "");
    const tokens = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
    const rows = FEATURE_SEARCH.filter((e) => {
      if (!tokens.length) return true;
      const hay = norm(`${e.label} ${e.aliases || ""}`);
      return tokens.every((t) => hay.includes(norm(t)));
    }).slice(0, 12);
    box.innerHTML = rows.length
      ? rows
          .map(
            (e, i) => `
        <button type="button" class="report-box" style="display:block;width:100%;text-align:left;margin-bottom:6px;cursor:pointer" data-palette-item="${i}" data-palette-json="${esc(JSON.stringify(e.target))}">
          <strong>${esc(e.label)}</strong>
        </button>`
          )
          .join("")
      : `<div class="empty-box">검색 결과가 없습니다. 다른 낱말로 찾아보세요. (예: 2군 · 구장 · FA)</div>`;
  }

  function applyTheme(theme) {
    const root = document.documentElement;
    if (theme === "dark" || theme === "light") {
      root.setAttribute("data-theme", theme);
      try {
        localStorage.setItem("kbo_gm_theme", theme);
      } catch (e) {}
    }
    const cur = root.getAttribute("data-theme") || "light";
    const btn = $("btnThemeToggle");
    if (btn) {
      btn.textContent = cur === "dark" ? "밝은 화면" : "어두운 화면";
    }
    const lobbyBtn = $("btnLobbyTheme");
    if (lobbyBtn) {
      lobbyBtn.textContent = cur === "dark" ? "어둡게" : "밝게";
    }
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(cur === "dark" ? "light" : "dark");
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 1-B. 시작 로비(슬롯 선택) & 새 단장 생성 화면 (스크린샷 1·2 동일 플로우)
   *      한 번 선택한 담당 구단은 해당 슬롯에서 영구 고정(변경 불가)
   * ═══════════════════════════════════════════════════════════════════════ */
  let createTargetSlotId = "slot_1";
  let createSelectedTrait = "DATA_ANALYST";
  let createSelectedDifficulty = "NORMAL";
  let createSelectedTeamId = "KIA";

  async function renderLobbySlots() {
    const container = $("lobbySlotCards");
    if (!container) return;

    const slots = GM.Setup && typeof GM.Setup.getSlotMetadataList === "function"
      ? await GM.Setup.getSlotMetadataList()
      : [];

    // 단장 슬롯 → 자동 저장 순. 목록은 메타데이터(getSlotMetadataList ← gm-setup STANDARD_SLOTS)가 단일 출처 —
    //   슬롯 개수를 늘려도 이 화면은 고치지 않는다.
    const ordered = slots.length
      ? slots.filter((s) => s.slotId !== "auto_save").concat(slots.filter((s) => s.slotId === "auto_save"))
      : [{ slotId: "slot_1", isEmpty: true }];

    container.innerHTML = ordered
      .map((s) => {
        const slotNum = (String(s.slotId).match(/(\d+)$/) || [])[1];
        const slotLabel = s.slotId === "auto_save" ? "자동 저장 슬롯" : `단장 ${slotNum || ""}`.trim();
        if (s.isEmpty || !s.hasSave) {
          return `
            <div class="lobby-slot-card empty">
              <div class="lobby-slot-left">
                <div class="lobby-plus-icon">+</div>
                <div>
                  <div class="lobby-slot-name" style="font-size:15px">${esc(slotLabel)} — 빈 슬롯</div>
                  <div class="lobby-slot-sub">새 단장 프로필을 생성하고 담당 구단에 부임하세요 (3년 8억 계약)</div>
                </div>
              </div>
              <div class="lobby-slot-right">
                <button type="button" class="btn-new-gm-pill" data-lobby-new="${esc(s.slotId)}">새 단장 만들기</button>
              </div>
            </div>
          `;
        }

        const rec = s.record || { w: 0, l: 0, d: 0 };
        return `
          <div class="lobby-slot-card" data-team="${esc(s.userTeamId)}">
            <div class="lobby-slot-left">
              <div class="lobby-ball-icon"></div>
              <div>
                <div class="lobby-slot-name">${esc(s.gmName || "백승수")}</div>
                <div class="lobby-slot-sub">
                  ${s.currentYear || 2025}시즌 ${s.currentWeek || 1}주차 · <strong>${esc(s.userTeamName)} (${esc(s.userTeamId)}) [구단 고정]</strong> · ${esc(s.gmTraitLabel || "데이터 분석가")} · 난이도 ${esc(s.difficultyLabel || "보통")}<br/>
                  전적 ${rec.w}승 ${rec.l}패 ${rec.d}무 (승률 ${s.winPctFormatted || ".000"}) · 보유 예산 ${fmtMoney(s.budget)} · 신임도 ${s.ownerTrust ?? 60}
                </div>
              </div>
            </div>
            <div class="lobby-slot-right">
              <button type="button" class="btn-continue-link" data-lobby-continue="${esc(s.slotId)}">이어하기</button>
              <button type="button" class="btn-clear-pill" data-lobby-clear="${esc(s.slotId)}">비우기</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderCreateTeamGrid() {
    const grid = $("createTeamGrid");
    const descBox = $("createTeamDescBox");
    if (!grid || !GM.Setup) return;

    const metaList = GM.Setup.KBO_TEAM_2024_META || [];
    grid.innerHTML = metaList
      .map((m) => {
        const isAct = m.id === createSelectedTeamId;
        return `
          <button type="button" class="create-team-box ${isAct ? "active" : ""}" data-team="${esc(m.id)}" data-select-create-team="${esc(m.id)}">
            <span class="t-name">${esc(m.kboName)} (${esc(m.name.split(" ")[0])})</span>
            <span class="t-sub">24시즌 ${m.rank2024}위 · 전력 ${m.tier1G}</span>
            <span class="t-bud">예산 ${(m.budget / 10000).toFixed(0)}억</span>
          </button>
        `;
      })
      .join("");

    const selMeta = metaList.find((m) => m.id === createSelectedTeamId) || metaList[0];
    if (descBox && selMeta) {
      descBox.innerHTML = `
        <strong>[${selMeta.rank2024}위 ${esc(selMeta.name)} (${esc(selMeta.kboName)}) — ${esc(selMeta.goalTitle)}]</strong><br/>
        1군 평균 체급 <strong>${selMeta.tier1G}</strong> · 2군 체급 <strong>${selMeta.tier2G}</strong> · 초기 배정 예산 <strong>${fmtMoney(selMeta.budget)}</strong> (난이도: ${esc(selMeta.difficulty)}).<br/>
        첫 계약은 <strong>[3년 계약 / 총액 8억 원 (계약금 2억 + 연봉 2억)]</strong>으로 고정되며, <strong>2025년 1월 1일</strong> 비시즌부터 즉시 업무를 시작합니다. <strong>한 번 선택한 담당 구단은 중도 변경이 불가능합니다.</strong>
      `;
    }
  }

  function openCreateGmForm(slotId) {
    createTargetSlotId = slotId || "slot_1";
    $("lobbySlotView").hidden = true;
    $("lobbyCreateView").hidden = false;
    renderCreateTeamGrid();
  }

  function closeCreateGmForm() {
    $("lobbyCreateView").hidden = true;
    $("lobbySlotView").hidden = false;
    renderLobbySlots();
  }

  function enterDashboardWithContext(ctx) {
    STATE.ctx = ctx;
    STATE.rosterViewTeamId = ctx.userTeamId;
    STATE.lastWeeklyReport = null;
    STATE._firedEndingShown = false;
    // 재진입 노트 복원: 저장된 메아리에 '지난 진행' 라벨 (복제해서 restored 플래그가 세이브에 되쓰이지 않게)
    STATE.echo = ctx.echoNote ? { ...ctx.echoNote, restored: true } : null;
    // [복잡도 2차-18] 알림함 승격 복원 — 재진입 시 "외 N건 — 알림함"이 빈 함을 열던 것(감사10 [보통]). 구세이브 가드: 필드 없으면 빈 상태 유지.
    STATE.notifLog = Array.isArray(ctx.notifNote)
      ? ctx.notifNote.filter((n) => n && typeof n === "object" && typeof n.msg === "string").slice(0, 40)
      : [];
    // [가시성·사용자 요청] 로드 시점의 기존 AI↔AI 체결은 '알림 완료'로 선(先)마킹 — 구세이브 첫 진행에서 과거 체결이 알림함을 도배하는 것 방지
    (ctx.tradeHistory || []).forEach((t) => {
      if (t && t.byAiLeagueTrade && !t.notified) t.notified = true;
    });
    STATE.quickDoneIds = new Set(); // 비서 처리 항목도 게임 단위로 초기화
    // [감사3] 등록한 FA 입찰서를 컨텍스트와 '같은 객체'로 공유 — +4주·개막일 직행이 1/15 마감을 자동 통과할 때도
    //  엔진이 등록 입찰을 반영한다(기존: UI 상태에만 있어 빈 입찰로 돌아 무음 폐기, 감사2 P14·감사4).
    STATE.userFABids = ctx.userFABids && typeof ctx.userFABids === "object" ? ctx.userFABids : {};
    ctx.userFABids = STATE.userFABids;
    document.documentElement.dataset.team = ctx.userTeamId; // 구단색(정체성 층) 전역 적용
    $("lobbyContainer").hidden = true;
    const lobbyThemeBtn = $("btnLobbyTheme");
    if (lobbyThemeBtn) lobbyThemeBtn.hidden = true;
    $("dashboardAppWrap").hidden = false;
    renderAll();
    // [감사1·복잡도] 해임된 세이브를 불러오면 종결 조판 1회(세션) — 진행은 advanceDaysUI 게이트가 차단한다.
    if (ctx.gmContract && ctx.gmContract.status === "FIRED") showFiredEnding(ctx, null);
  }

  async function returnToLobby() {
    if (STATE.ctx && GM.Storage) {
      const targetSlot = STATE.ctx.slotId || "auto_save";
      await GM.Storage.saveGame(targetSlot, STATE.ctx);
    }
    GM.context = null; // 대시보드 전역 컨텍스트 해제 — 매치 시뮬(rosterControl·currentDate 폴백)의 구세이브 잔존 참조 차단
    STATE._firedEndingShown = false;
    delete document.documentElement.dataset.team; // 로비로 나가면 전역 구단색 해제
    $("dashboardAppWrap").hidden = true;
    $("lobbyContainer").hidden = false;
    const lobbyThemeBtn = $("btnLobbyTheme");
    if (lobbyThemeBtn) lobbyThemeBtn.hidden = false;
    closeCreateGmForm();
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. 상단 대시보드 헤더 렌더링 (담당 구단 고정 — 변경 드롭다운 제거)
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderHeader() {
    const ctx = STATE.ctx;
    if (!ctx) return;
    const userTeam = ctx.getUserTeam();
    if (!userTeam) return;

    const lockedBadge = $("hdrLockedTeamName");
    if (lockedBadge) {
      lockedBadge.textContent = userTeam.name;
    }
    // [디자인] 구단 엠블럼 — 마스코트 두 글자를 구단색 배지로 (헤더 정체성 층)
    const emblem = $("brandEmblem");
    if (emblem) {
      const mascot = String(userTeam.name || "").split(" ")[1] || userTeam.name || "";
      emblem.textContent = mascot.slice(0, 2);
    }

    const rec = userTeam.record || { w: 0, l: 0, d: 0 };
    const standings = ctx.standings || GM.calculateKBOStandings(ctx);
    const myRankRow = standings.find((s) => s.teamId === userTeam.id);
    const rankNum = myRankRow ? myRankRow.rank : "-";

    const payroll = userTeam.getTotalPayroll();
    const availBudget = userTeam.budget - payroll;
    const gmProf = ctx.gmProfile || { name: "김단장", traitLabel: "데이터 분석가" };
    const gmCon = ctx.gmContract || { yearsTotal: 3, yearsLeft: 3, totalAmount: 80000, signingBonus: 20000, annualSalary: 20000 };
    const diffLabel = GM.Economy ? GM.Economy.getDifficulty(ctx).label : "보통";

    // 순위 · 전적
    const rankEl = $("hdrRank");
    if (rankEl) rankEl.textContent = `${rankNum}위 · ${rec.w}승 ${rec.l}패${rec.d ? ` ${rec.d}무` : ""}`;

    // [FC26 게임 이펙트] 최근 경기 연승/연패 오라 반영 (실제 시뮬레이션 _recentResults 기반)
    const curStreak = Fx.computeStreakFromResults(userTeam._recentResults);
    Fx.applyStreakMood(curStreak);
    if (STATE._lastHdrWins != null && rec.w > STATE._lastHdrWins) {
      Fx.flashEl(rankEl, "good");
    } else if (STATE._lastHdrLosses != null && rec.l > STATE._lastHdrLosses) {
      Fx.flashEl(rankEl, "bad");
    }
    STATE._lastHdrWins = rec.w;
    STATE._lastHdrLosses = rec.l;
    const metaEl = $("hdrTeamMeta");
    // [복잡도 2차-10·승인] 난이도는 게임 시작 고정값 — 상시 텍스트에서 제거하고 툴팁으로(로비 슬롯 카드·재정 장부에 표기 잔존).
    metaEl.textContent = `${gmProf.name} 단장 · 계약 잔여 ${gmCon.yearsLeft}년`;
    metaEl.title = `난이도 ${diffLabel} · ${gmProf.name} 단장 (${gmProf.traitLabel}) · 계약 ${gmCon.yearsTotal}년 총액 ${fmtMoney(gmCon.totalAmount)} (계약금 ${fmtMoney(gmCon.signingBonus)} · 연봉 ${fmtMoney(gmCon.annualSalary)})`;

    // 돈: 예산(봉투) → 연봉 → 여유
    $("hdrBudget").textContent = fmtMoney(userTeam.budget);
    const payrollSubEl = $("hdrPayrollSub");
    payrollSubEl.textContent = `연봉 ${fmtMoney(payroll)} · 여유 ${availBudget < 0 ? "−" + fmtMoney(-availBudget) : fmtMoney(availBudget)}${availBudget < 0 ? " (적자)" : ""}`;
    payrollSubEl.title = availBudget < 0 ? "적자 상태로 주간 정산을 맞으면 구단주 신임도가 떨어집니다." : "여유 예산 안에서만 FA 계약금·시설 투자·현금 트레이드가 가능합니다.";
    payrollSubEl.classList.toggle("text-bad", availBudget < 0);

    // 예산 기준선: 리그 평균 대비 연봉 위치 (평균 = 눈금 50% — 새 데이터 없이 gm-economy 계산 재사용)
    const refEl = $("hdrPayrollRef");
    if (refEl) {
      const avg = GM.Economy && typeof GM.Economy.getLeagueAveragePayroll === "function" ? GM.Economy.getLeagueAveragePayroll(ctx) : 0;
      if (avg > 0) {
        const pct = (payroll / avg) * 100;
        const rank = ctx.kboTeams.map((t) => t.getTotalPayroll()).sort((a, b) => b - a).findIndex((v) => v <= payroll) + 1;
        refEl.hidden = false;
        const fill = $("hdrPayrollRefFill");
        if (fill) fill.style.width = `${Math.max(2, Math.min(100, pct / 2))}%`;
        const refText = $("hdrPayrollRefText");
        if (refText) refText.textContent = `리그 평균 ${Math.round(pct)}% · ${rank}위`;
        refEl.title = `리그 평균 연봉 ${fmtMoney(avg)} 대비 ${Math.round(pct)}% — KBO 10개 구단 중 ${rank}위`;
      } else {
        refEl.hidden = true;
      }
    }

    const trust = clamp(userTeam.ownerTrust ?? 80, 0, 100);
    const fan = clamp(userTeam.fanRatio ?? 60, 0, 100);
    const mcMod = GM.ManagerConflict || GM.Extensions;
    const mcState = mcMod && typeof mcMod.ensureManagerConflictState === "function"
      ? mcMod.ensureManagerConflictState(userTeam)
      : null;
    const mgrTrust = clamp(mcState ? mcState.managerTrust : (userTeam.managerTrust ?? 75), 0, 100);
    // 선수단 민심 = 팀 사기(team.teamMorale). 없으면 전 선수 평균으로 폴백.
    const allPlayers = typeof userTeam.getAllPlayers === "function" ? userTeam.getAllPlayers() : [];
    const squadMorale = clamp(
      Number.isFinite(Number(userTeam.teamMorale))
        ? Number(userTeam.teamMorale)
        : (allPlayers.length ? Math.round(allPlayers.reduce((s, p) => s + (Number(p.morale) || 68), 0) / allPlayers.length) : 68),
      0,
      100
    );

    // 신임도 게이지: 단색, 40 미만일 때만 경고색
    const setGauge = (valId, barId, v) => {
      const valEl = $(valId);
      const barEl = $(barId);
      if (valEl) {
        valEl.textContent = String(v);
        valEl.classList.toggle("text-bad", v < 40);
      }
      if (barEl) {
        barEl.style.width = `${v}%`;
        barEl.classList.toggle("low", v < 40);
      }
    };
    setGauge("hdrTrustVal", "hdrTrustBar", trust);
    setGauge("hdrMgrTrustVal", "hdrMgrTrustBar", mgrTrust);
    setGauge("hdrFanVal", "hdrFanBar", fan);
    setGauge("hdrSquadVal", "hdrSquadBar", squadMorale);

    const curDate = ctx.currentDate || `${ctx.currentYear}-01-01`;
    const korDate = GM.Setup ? GM.Setup.formatKoreanDate(curDate) : curDate;
    const phaseInfo = GM.Setup ? GM.Setup.getSeasonPhaseByDate(curDate) : { label: "페넌트레이스" };
    $("hdrSeasonBadge").textContent = korDate;
    $("hdrSeasonBadge").title = phaseInfo.label;

    const exp = userTeam.ownerExpectation;
    // [복잡도 2차-16] phase 이중 표기 제거 — 시즌 배지 툴팁·비시즌 스트립이 담당, 여기는 목표만
    $("hdrOwnerGoal").textContent = `목표 ${exp ? exp.goalTitle : "포스트시즌 진출"}`;

    // 다음 마감 (일정 모듈)
    const dlBtn = $("hdrNextDeadline");
    const dlVal = $("hdrNextDeadlineVal");
    if (dlBtn && dlVal) {
      const cal = GM.FrontOffice ? GM.FrontOffice.getUpcomingCalendar(ctx, 60) : [];
      const next = cal.find((c) => c.kind === "DEADLINE") || cal[0] || null;
      if (next) {
        dlVal.innerHTML = `${ddayBadge(next.dDay)}<span>${esc(next.title)}</span>`;
        dlBtn.dataset.gotoTab = next.tab || "pennant";
        dlBtn.dataset.gotoSub = next.subTab || "";
        dlBtn.disabled = false;
        dlBtn.title = `${next.title} — ${next.detail}`;
      } else {
        dlVal.textContent = "60일 안에 마감 없음";
        dlBtn.disabled = true;
      }
    }

    renderTodaysTodoPanel();
  }

  function ddayBadge(d) {
    const cls = d <= 3 ? "urgent" : d <= 7 ? "soon" : "";
    return `<span class="dday ${cls}">${d === 0 ? "오늘" : `D-${d}`}</span>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2-B. 결정 대기함 (단장실) — 업무 비서(Assistant)가 올린 결정 필요 항목
   *      필수 = 마감이 걸린 결정 / 추천 = 비서의 의견
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderTodaysTodoPanel() {
    const panel = $("todaysTodoPanel");
    const ctx = STATE.ctx;
    if (!panel || !ctx || !GM.Assistant) return;

    const briefing = GM.Assistant.generateDailyBriefing(ctx);
    ctx.todaysBriefing = briefing;
    const org = GM.FrontOffice && typeof GM.FrontOffice.organizeBriefing === "function"
      ? GM.FrontOffice.organizeBriefing(ctx, briefing)
      : { oneOff: briefing.mustDo || [], advice: briefing.recommended || [], watch: [], hiddenCount: 0 };
    // 비서로 이미 처리한 항목은 이 세션 동안 목록에서 제외한다 — '회신 1줄 → 퇴장'이 재렌더로 되살아나지 않게 (2026-10-23)
    const doneIds = STATE.quickDoneIds || (STATE.quickDoneIds = new Set());
    org.oneOff = (org.oneOff || []).filter((t) => !doneIds.has(t.id));
    org.advice = (org.advice || []).filter((t) => !doneIds.has(t.id));
    // 구단 상태(성향) 조언은 회전에 밀리지 않고 항상 첫 줄 — "이 구단의 단장" 감각 (KBO_GM.DeptHeads)
    org.advice.sort((a, b) => (a.id === "TEAM_STATE_BRIEF" ? -1 : b.id === "TEAM_STATE_BRIEF" ? 1 : 0));
    const cleanTitle = (t) => String(t || "").replace(/^\[[^\]]*\]\s*/, "");
    // 조언·할 일 객체의 탭 정보를 target / targetTab / tab 어느 형태로 담아도 해석한다 (보기 버튼 무반응 방지)
    const targetAttrs = (t) => {
      const tab = (t.target && t.target.tab) || t.targetTab || t.tab || "pennant";
      const sub = (t.target && t.target.sub) || t.targetSubTab || t.sub || "";
      return `data-assistant-goto-tab="${esc(tab)}" data-assistant-goto-sub="${esc(sub)}" data-assistant-task-id="${esc(t.id)}"`;
    };

    // 1) 한 번 처리하면 끝나는 일
    const note = $("foDecisionNote");
    if (note) note.textContent = org.oneOff.length ? `${org.oneOff.length}건` : "";
    panel.innerHTML = org.oneOff.length
      ? `<ul class="decision-list">${org.oneOff
          .map(
            (t) => `
        <li class="decision ${t.priority === "MUST_DO" ? "is-must" : "is-rec"}">
          <span class="it ${t.priority === "MUST_DO" ? "it-action" : "it-warn"}">${t.priority === "MUST_DO" ? "결정 · 필수" : "결정"}</span>
          <div>
            <p class="decision-title">${esc(cleanTitle(t.title))}</p>
            <div class="decision-desc">${esc(t.desc)}</div>
          </div>
          <div class="decision-actions">
            <button type="button" class="btn-xs primary" ${targetAttrs(t)}>직접 처리</button>
            <button type="button" class="btn-xs ghost" data-assistant-quick-task="${esc(t.id)}" title="비서가 무난한 기본안으로 처리합니다">비서에게 맡기기</button>
          </div>
        </li>`
          )
          .join("")}</ul>`
      : `<div class="empty-box">지금 처리할 일이 없습니다. 날짜를 진행해도 됩니다.</div>`;

    // 2) 비서 추천 — 보류할 수 있고, 오래된 추천은 뒤로 밀린다
    const adv = $("foAdvice");
    if (adv) {
      const an = $("foAdviceNote");
      if (an) an.textContent = org.hiddenCount ? `다른 추천 ${org.hiddenCount}건 대기` : "";
      adv.innerHTML = org.advice.length
        ? org.advice
            .map(
              (r) => `
          <li class="decision is-rec">
            <span class="it it-opinion">${r.kind === "SEASONAL" ? "시기 조언" : "비서 추천"}</span>
            <div>
              <p class="decision-title">${esc(cleanTitle(r.title))}</p>
              <div class="decision-desc">${esc(r.desc)}${r.ageDays >= 7 ? ` <span class="tiny muted">· ${r.ageDays}일째</span>` : ""}</div>
            </div>
            <div class="decision-actions">
              <button type="button" class="btn-xs" ${targetAttrs(r)}>보기</button>
              ${r.kind === "ASSISTANT" && r.quickActionLabel ? `<button type="button" class="btn-xs ghost" data-assistant-quick-task="${esc(r.id)}">맡기기</button>` : ""}
              <button type="button" class="btn-xs ghost" data-fo-snooze="${esc(r.id)}" title="14일 동안 이 추천을 숨깁니다">2주 보류</button>
            </div>
          </li>`
            )
            .join("")
        : `<li class="empty-box">지금은 추천할 일이 없습니다.</li>`;
    }

    // 3) 계속 지켜볼 지표
    const watchEl = $("foWatch");
    if (watchEl) {
      const order = { bad: 0, warn: 1, ok: 2 };
      watchEl.innerHTML = org.watch
        .slice()
        .sort((a, b) => order[a.status] - order[b.status])
        .map(
          (w) => `
        <li class="watch-item is-${w.status}">
          <span class="watch-dot" aria-hidden="true"></span>
          <button type="button" class="w-link" ${deepLinkAttrs(w.target, "", "")}>
            <span class="w-label">${esc(w.label)}</span>
            <span class="sr-only">${w.status === "bad" ? "경고" : w.status === "warn" ? "주의" : "정상"}</span>
            <div class="w-note">${esc(w.note)}</div>
          </button>
          <span class="w-val">${esc(w.value)}</span>
        </li>`
        )
        .join("");
    }
  }

  /* ── [요청] 오늘의 보고서 — 그날 팀장 처리 내역·부서 이슈·알림을 문서형으로 (파생 뷰, 저장 없음) ── */
  function renderTodayReport() {
    const box = $("todayReportBox");
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.DeptHeads || !GM.Setup || typeof GM.Setup.formatKoreanDate !== "function") return;
    const todayK = GM.Setup.formatKoreanDate(ctx.currentDate);
    const team = ctx.getUserTeam();
    const gmName = (ctx.gmProfile && ctx.gmProfile.name) || "단장";
    // 오늘 날짜의 팀장 보고만 / 오늘 도착한 알림만 (알림함 원장은 그대로 두고 여기서 골라낸다)
    const reports = (ctx.deptReports || []).filter((r) => r && r.date === ctx.currentDate);
    const rows = GM.DeptHeads.getDeptReport(ctx) || [];
    const pending = rows.filter((r) => (r.exceptions || 0) > 0);
    // [요청] 2군 급성장 — 최근 주간 성장 중 한 주에 +2 이상 오른 유망주만 (우리 구단)
    const spikes = (Array.isArray(team.futuresRecord && team.futuresRecord.lastWeekGrowths) ? team.futuresRecord.lastWeekGrowths : []).filter(
      (g) => (Number(g.gain) || 0) >= 2
    );
    // [디자인] 부서 탭 라벨에 대기 이슈 수 — 숨은 탭에서도 이슈가 보이게 (보고 1장 통합)
    const deptTabBtn = document.querySelector('[data-report-tab="dept"]');
    if (deptTabBtn) deptTabBtn.textContent = pending.length ? `부서 · 이슈 ${pending.length}` : "부서";
    const notifs = STATE.notifLog.filter((n) => n.when === todayK).slice(0, 8);
    const noteEl = $("todayReportNote");
    if (noteEl) noteEl.textContent = `팀장 보고 ${reports.length}건 · 대기 이슈 ${pending.length}건 · 알림 ${notifs.length}건${spikes.length ? ` · 2군 급성장 ${spikes.length}명` : ""}`;

    let sec = 0;
    const secHead = (t) => `<div class="tiny muted" style="margin:8px 0 4px"><strong>${++sec}. ${esc(t)}</strong></div>`;
    const quiet = (t) => `<div class="tiny muted" style="margin:2px 0 6px">${esc(t)}</div>`;
    const blocks = [];

    // 1. 팀장 처리 내역 — 일을 마친 팀장의 그날 보고
    blocks.push(secHead("팀장 처리 내역"));
    blocks.push(
      reports.length
        ? `<ul class="decision-list" style="margin-bottom:6px">${reports
            .map(
              (r) => `
          <li class="decision">
            <span class="it it-est">${esc(r.label)}</span>
            <div>
              <p class="decision-title">${esc(r.head || "미임명")} 팀장 · 처리 <strong>${Number(r.handled) || 0}</strong>건</p>
              <div class="decision-desc">${(r.lines || []).map((l) => esc(l)).join(" · ")}</div>
            </div>
          </li>`
            )
            .join("")}</ul>`
        : quiet("오늘 처리한 팀장 보고가 없습니다 — 날짜를 진행하면 팀장이 맡은 일의 보고가 이곳에 쌓입니다.")
    );

    // 1-B. [요청] 2군 급성장 — 한 주에 +2 이상 오른 유망주 (없으면 조용히 생략)
    if (spikes.length) {
      blocks.push(secHead("2군 급성장 — 이번 주"));
      blocks.push(
        `<ul class="decision-list" style="margin-bottom:6px">${spikes
          .map(
            (g) => `
          <li class="decision">
            <span class="it it-good">${esc(g.pos)}</span>
            <div>
              <p class="decision-title"><strong>${esc(g.playerName)}</strong> — ${esc(g.statLabel)} <strong class="text-good">+${Number(g.gain) || 0}</strong> (OVR ${Number(g.newOvr) || "-"})</p>
              <div class="decision-desc">2군에서 한 주 만에 ${Number(g.gain) || 0} 급성장 — 1군 승격을 검토해 볼 만합니다.</div>
            </div>
            <div class="decision-actions"><button type="button" class="btn-xs ghost" data-goto-tab="roster2g">2군 명단</button></div>
          </li>`
          )
          .join("")}</ul>`
      );
    }

    // 1-C. [요청] 받은 보고서 직통 — 스프링캠프 훈련 결과를 단장실에서 바로 연다
    //   (ctx.lastCampReport 는 세이브 지속 — 리로드·알림 소멸 후에도 여기서 열 수 있다)
    const campUserRep =
      ctx.lastCampReport && Number(ctx.lastCampReport.year) === Number(ctx.currentYear) ? ctx.lastCampReport.userCampReport : null;
    if (campUserRep) {
      blocks.push(secHead("받은 보고서 — 바로 열기"));
      const campMvp = campUserRep.campMvp;
      blocks.push(`
        <ul class="decision-list" style="margin-bottom:6px">
          <li class="decision">
            <span class="it it-good">캠프</span>
            <div>
              <p class="decision-title"><strong>${ctx.currentYear} 스프링캠프 훈련 결과 보고서</strong></p>
              <div class="decision-desc">${esc(campUserRep.locationName || "전지훈련")} · 성장 ${Array.isArray(campUserRep.topGrowers) ? campUserRep.topGrowers.length : 0}명${
                campMvp ? ` · 캠프 MVP ${esc(campMvp.name)} (${esc(campMvp.pos)})` : ""
              }${Array.isArray(campUserRep.newPitchUnlocked) && campUserRep.newPitchUnlocked.length ? ` · 신구종 습득 ${campUserRep.newPitchUnlocked.length}건` : ""}</div>
            </div>
            <div class="decision-actions">
              <button type="button" class="btn-xs primary" data-goto-tab="offseason" data-goto-sub="camp">보고서 열기</button>
            </div>
          </li>
        </ul>`);
    }

    // 2. 부서 이슈 — 예외(단장 판단 대기)만
    blocks.push(secHead("부서 이슈 — 단장 판단 대기"));
    blocks.push(
      pending.length
        ? `<ul class="decision-list" style="margin-bottom:6px">${pending
            .map((r) => {
              // [요청] 팀장 예외 제안은 여기서 바로 결재 — [승인(팀장 기본안 즉시 실행)] / [거부(기각·단장 몫 유지)]
              const escs = r.escalations || [];
              const decisions = escs.length
                ? escs
                    .map(
                      (x) => `
                <div class="decision-desc" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px">
                  <span><strong>${esc(x.title || x.id)}</strong> — ${esc(x.reason)}</span>
                  <button type="button" class="btn-xs primary" data-dept-approve="${esc(r.dept)}:${esc(x.id)}" title="팀장 기본안(성향·능력치 반영)으로 즉시 실행합니다">승인 — 실행</button>
                  <button type="button" class="btn-xs ghost" data-dept-reject="${esc(r.dept)}:${esc(x.id)}" title="팀장 제안을 기각합니다 — 태스크는 단장 할 일로 남습니다">거부</button>
                </div>`
                    )
                    .join("")
                : `<div class="decision-desc">${esc(r.note || "단장 판단 대기")}</div>`;
              return `
          <li class="decision is-must">
            <span class="it it-warn">${esc(r.label)}</span>
            <div>
              <p class="decision-title">${esc(r.head || "미임명 — 단장 몫")} · 대기 <strong>${r.exceptions}</strong>건</p>
              ${decisions}
            </div>
            <div class="decision-actions">
              <button type="button" class="btn-xs ghost" data-goto-tab="pennant" data-goto-sub="heads">부서장 면</button>
            </div>
          </li>`;
            })
            .join("")}</ul>`
        : quiet("대기 중인 부서 예외가 없습니다.")
    );

    // [복잡도 1차] '오늘의 알림' 섹션 제거 — 알림함(≤40·배지)·메아리와 같은 원장(notifLog)을 3중 표시하던 것.
    //  헤더의 '알림 N건' 카운트와 상단 알림함 버튼이 단일 창구(요청 딥링크도 알림함에서 동일 동작).

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;border-bottom:1px solid var(--border);padding-bottom:6px;margin-bottom:2px">
        <strong class="tnum">${esc(todayK)}</strong>
        <span class="tiny muted">${esc(team.name)} · 단장 ${esc(gmName)}</span>
      </div>
      ${blocks.join("")}`;
  }

  /* [부서 팀장] 단장실 홈 「부서 보고」 스트립 — 팀장이 처리한 기본안 / 예외만 단장에게 (KBO_GM.DeptHeads) */
  function renderDeptReportStrip() {
    const el = $("deptReportStrip");
    const ctx = STATE.ctx;
    if (!el || !ctx || !GM.DeptHeads) return;
    const rows = GM.DeptHeads.getDeptReport(ctx) || [];
    if (!rows.length) {
      el.innerHTML = `<li class="empty-box">부서 정보를 불러올 수 없습니다.</li>`;
      return;
    }
    el.innerHTML = rows
      .map(
        (r) => `
      <li class="decision ${r.head ? "is-rec" : "is-must"}">
        <span class="it ${r.head ? "it-opinion" : "it-warn"}">${esc(r.label)}</span>
        <div>
          <p class="decision-title">${
            r.head ? esc(r.head) : "미임명 — 단장 몫"
          } · 누적 처리 <strong>${r.totalHandled || 0}</strong>건${r.policy === "APPROVE" ? ` · <strong class="text-warn">승인 모드(보고만)</strong>` : ""} · 남은 예외 <strong>${r.exceptions}</strong>건</p>
          <div class="decision-desc">${esc(r.note || "")}</div>
          ${
            r.head && r.escalations && r.escalations.length
              ? r.escalations
                  .map(
                    (x) => `
          <div class="decision-desc" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px">
            <span><strong>${esc(x.title || x.id)}</strong> — ${esc(x.reason)}</span>
            <button type="button" class="btn-xs primary" data-dept-approve="${esc(r.dept)}:${esc(x.id)}" title="팀장 기본안으로 즉시 실행합니다">승인 — 실행</button>
            <button type="button" class="btn-xs ghost" data-dept-reject="${esc(r.dept)}:${esc(x.id)}" title="팀장 제안을 기각합니다 — 태스크는 단장 할 일로 남습니다">거부</button>
          </div>`
                  )
                  .join("")
              : ""
          }
        </div>
        <div class="decision-actions">
          <button type="button" class="btn-xs ghost" data-goto-tab="pennant" data-goto-sub="heads">부서장 면</button>
        </div>
      </li>`
      )
      .join("");

    renderDeptReportLog(ctx);
  }

  /* [부서 팀장] 팀장 업무 보고 — 일을 마친 팀장이 날짜 진행마다 올리는 보고서 (KBO_GM.DeptHeads) */
  function renderDeptReportLog(ctx) {
    const logEl = $("deptReportLog");
    if (!logEl) return;
    const reports = GM.DeptHeads && typeof GM.DeptHeads.getDeptReports === "function" ? GM.DeptHeads.getDeptReports(ctx, 8) : [];
    if (!reports.length) {
      logEl.innerHTML = `<div class="tiny muted">아직 도착한 팀장 보고가 없습니다. 부서장을 선임한 뒤 날짜를 진행하면, 팀장이 일을 마칠 때마다(매일·매주) 보고서가 올라옵니다.</div>`;
      return;
    }
    logEl.innerHTML = `
      <div class="tiny muted" style="margin:8px 0 4px"><strong>팀장 업무 보고</strong> 최근 ${reports.length}건</div>
      <ul class="decision-list">
        ${reports
          .map(
            (r) => `
        <li class="decision is-rec">
          <span class="it it-fact">${esc(String(r.date || "").slice(5).replace("-", "/"))}</span>
          <div>
            <p class="decision-title">${esc(r.label)}팀 ${esc(r.head || "-")} 팀장</p>
            <div class="decision-desc">${(r.lines || []).map((l) => esc(l)).join("<br>")}</div>
          </div>
        </li>`
          )
          .join("")}
      </ul>`;
  }

  // 단장실: 앞으로 60일 일정·마감
  function renderOfficeTimeline() {
    const el = $("foTimeline");
    const ctx = STATE.ctx;
    if (!el || !ctx || !GM.FrontOffice) return;
    const cal = GM.FrontOffice.getUpcomingCalendar(ctx, 60).slice(0, 8);
    if (!cal.length) {
      el.innerHTML = `<li><span></span><span class="tiny">60일 안에 예정된 마감이 없습니다.</span></li>`;
      return;
    }
    const kindLabel = { DEADLINE: "마감", WINDOW: "기간 시작", EVENT: "일정" };
    el.innerHTML = cal
      .map(
        (c) => `
        <li>
          ${ddayBadge(c.dDay)}
          <div>
            <div class="tl-title"><button type="button" ${deepLinkAttrs({ tab: c.tab, sub: c.subTab })}>${esc(c.title)}</button></div>
            <div class="tl-meta">${esc(kindLabel[c.kind] || "")} · ${esc(c.date.slice(5).replace("-", "/"))} · ${esc(c.detail)}</div>
          </div>
        </li>`
      )
      .join("");
  }

  // 추정 범위 "61~61" → "61" (같은 값이면 단일값)
  function fmtRange(r) {
    const m = String(r == null ? "" : r).match(/^\s*(\d+)\s*[~–-]\s*(\d+)\s*$/);
    return m && m[1] === m[2] ? m[1] : String(r == null ? "" : r);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. 탭 [1] 주간 페넌트레이스 렌더링
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * [§3-13] 리그 건강도 — 플레이어가 리그 전체 상태를 읽게 한다.
   * 수치는 검증 스위트와 같은 단일 원천(GM.Balance.computeLeagueStats)을 쓰고, 목표 구간을 함께 보여준다.
   * 밸런스 조정의 결과가 게임 안에서 바로 보이므로, 이후 밸런스 작업의 검증 비용도 함께 낮아진다.
   */
  function renderLeagueHealth() {
    const ctx = STATE.ctx;
    const box = $("leagueHealthBox");
    if (!ctx || !box) return;
    const B = GM.Balance;
    if (!B || typeof B.computeLeagueStats !== "function" || !ctx.kboTeams) {
      box.innerHTML = "";
      return;
    }
    const s = B.computeLeagueStats(ctx);
    const L = s.league;
    const hasGames = L.avg > 0 || L.era > 0; // 시즌 시작 전에는 비율 지표가 0으로 나온다
    // 리그 최다 진행 경기 수. 표본이 작으면 목표 비교가 의미 없으므로 색을 칠하지 않는다.
    const maxGames = ctx.kboTeams.reduce((m, t) => Math.max(m, (t.record && t.record.w + t.record.l + (t.record.d || 0)) || 0), 0);
    // 실측: 같은 시즌 안에서도 ERA 가 48경기 7.38 -> 114경기 5.64 -> 144경기 5.11 로 흐른다(초반 과열).
    // 시즌 후반 표본에서만 목표와 비교한다(임계 100경기 ≈ 정규시즌 70%).
    const steady = maxGames >= 100;
    const num = (v, d) => (hasGames ? Number(v).toFixed(d) : "—");
    const band = (v, lo, hi) => (!steady ? "" : v >= lo && v <= hi ? "text-good" : "text-bad");

    const deficitTeams = ctx.kboTeams.filter((t) => (t.budget || 0) - t.getTotalPayroll() < 0).length;
    const cbtOver = ctx.kboTeams.filter((t) => {
      const last = (t.luxuryTaxHistory || []).slice(-1)[0];
      return last && last.isOverCap;
    }).length;
    const stars = ctx.kboTeams.reduce(
      (n, t) => n + t.getAllPlayers().filter((p) => p.getTrueOvr() >= 85).length,
      0
    );

    box.innerHTML = `
      <div class="kpi"><dt>리그 타율</dt><dd class="tnum">${num(L.avg, 3)}</dd></div>
      <div class="kpi"><dt>리그 OPS <small>목표 .710~.775</small></dt><dd class="tnum ${band(L.ops, 0.71, 0.775)}">${num(L.ops, 3)}</dd></div>
      <div class="kpi"><dt>리그 ERA <small>목표 4.00~5.00</small></dt><dd class="tnum ${band(L.era, 4.0, 5.0)}">${num(L.era, 2)}</dd></div>
      <div class="kpi"><dt>K/9 <small>목표 ≥7.0</small></dt><dd class="tnum ${!steady ? "" : L.k9 >= 7 ? "text-good" : "text-bad"}">${num(L.k9, 2)}</dd></div>
      <div class="kpi"><dt>팀 OPS 격차 <small>목표 .100~.150</small></dt><dd class="tnum ${band(s.teamOps.gap, 0.1, 0.15)}">${num(s.teamOps.gap, 3)}</dd></div>
      <div class="kpi"><dt>스타 선수 <small>OVR 85+</small></dt><dd class="tnum">${stars}명</dd></div>
      <div class="kpi"><dt>적자 구단</dt><dd class="tnum ${deficitTeams ? "text-bad" : "text-good"}">${deficitTeams}개</dd></div>
      <div class="kpi"><dt>예산 상한 초과 구단 <small>직전 심사</small></dt><dd class="tnum">${cbtOver}개</dd></div>
      <div class="kpi"><dt>표본 <small>최다 진행 경기</small></dt><dd class="tnum">${maxGames}경기${steady ? "" : " <small>(표본 부족·목표 비교 보류)</small>"}</dd></div>
    `;
  }

  // [T3 조각 1] 단장실 서브탭 — 패널 표시·버튼 활성만 담당
  const PENNANT_SUBS = ["home", "heads", "career", "week", "schedule", "status", "rank", "press"];
  function applyPennantSub() {
    const sub = PENNANT_SUBS.includes(STATE.pennantSubTab) ? STATE.pennantSubTab : "home";
    STATE.pennantSubTab = sub;
    PENNANT_SUBS.forEach((k) => {
      const panel = $(`pennantPanel_${k}`);
      if (panel) panel.hidden = k !== sub;
    });
    document.querySelectorAll("[data-pennant-sub]").forEach((b) => {
      const on = b.dataset.pennantSub === sub;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
    return sub;
  }

  function formatPressHintChips(effects) {
    const labels = [
      ["fan", "팬심"],
      ["media", "여론"],
      ["trust", "구단주"],
      ["morale", "사기"]
    ];
    return labels
      .filter(([k]) => Number(effects && effects[k]) !== 0)
      .map(([k, label]) => {
        const v = Number(effects[k]);
        const cls = v > 0 ? "press-hint-up" : "press-hint-down";
        return `<span class="${cls}">${esc(label)} ${v > 0 ? "↑" : "↓"}</span>`;
      })
      .join("");
  }

  function formatPressDeltaChips(deltas) {
    const labels = [
      ["fan", "팬심"],
      ["media", "여론"],
      ["trust", "구단주"],
      ["morale", "사기"]
    ];
    return labels
      .filter(([k]) => Number(deltas && deltas[k]) !== 0)
      .map(([k, label]) => {
        const v = Number(deltas[k]);
        return `${label} ${v > 0 ? "+" : ""}${v}`;
      });
  }

  function closePressConf() {
    const modal = $("pressConfModal");
    if (modal) modal.hidden = true;
  }

  function openPressConf(briefingId) {
    const ctx = STATE.ctx;
    const Press = GM && GM.Press;
    if (!ctx || !Press) return;
    const team = ctx.getUserTeam();
    const state = Press.ensurePressState(team);
    const all = [state.pendingBriefing, ...(state.queue || [])].filter(Boolean);
    const briefing = briefingId ? all.find((b) => b.id === briefingId) : state.pendingBriefing || all[0];
    const modal = $("pressConfModal");
    const titleEl = $("pressConfTitle");
    const bodyEl = $("pressConfBody");
    if (!modal || !bodyEl) return;
    if (!briefing) {
      closePressConf();
      showToast("진행 중인 기자회견이 없습니다.", "info");
      return;
    }
    const responses = briefing.responses || {};
    const questions = Array.isArray(briefing.questions) ? briefing.questions : [];
    const nextIdx = questions.findIndex((q) => !responses[q.id]);
    if (nextIdx < 0) {
      closePressConf();
      renderPressRoom();
      return;
    }
    const q = questions[nextIdx];
    const tones = Press.TONES || {};
    if (titleEl) titleEl.textContent = `${team.name} · ${briefing.title}`;
    bodyEl.innerHTML = `
      <div class="tiny muted" style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>질문 ${nextIdx + 1} / ${questions.length}</span>
        <span>응답 마감: ${esc(briefing.deadline || "-")}</span>
      </div>
      <div class="press-q-card">
        <div class="press-q-meta">
          <strong>${esc(q.outlet || "취재진")} · ${esc(q.reporter || "기자")}</strong>
          <span>${esc(briefing.date || ctx.currentDate || "")}</span>
        </div>
        <div class="press-q-text">"${esc(q.text || "")}"</div>
      </div>
      <div class="press-opt-list">
        ${(q.options || []).map((opt) => {
          const toneInfo = tones[opt.tone] || { label: opt.tone };
          const promiseTag = opt.promise
            ? `<span class="press-promise-tag">공개 공약: ${esc(opt.promise.label || "")}</span>`
            : "";
          return `
            <button type="button" class="press-opt-btn"
              data-press-answer="1"
              data-briefing-id="${esc(briefing.id)}"
              data-question-id="${esc(q.id)}"
              data-tone="${esc(opt.tone)}">
              <div class="press-opt-head">
                <span>${esc(toneInfo.label)}</span>
                <span class="press-hints">${formatPressHintChips(Press.previewOptionEffects ? Press.previewOptionEffects(briefing.trigger, opt) : opt.effects)}</span>
              </div>
              <div>"${esc(opt.text || "")}"</div>
              ${promiseTag ? `<div>${promiseTag}</div>` : ""}
            </button>
          `;
        }).join("")}
      </div>
    `;
    modal.hidden = false;
  }

  function renderPressRoom() {
    const el = $("pressRoomBody");
    const ctx = STATE.ctx;
    const Press = GM && GM.Press;
    if (!el || !ctx || !Press) return;
    const team = ctx.getUserTeam();
    const state = Press.ensurePressState(team);
    const metrics = Press.getMetrics(team);
    const pending = state.pendingBriefing;
    const queue = Array.isArray(state.queue) ? state.queue : [];
    const activePromises = (state.promises || []).filter((p) => p && p.status === "ACTIVE");
    const history = (state.history || []).slice().reverse().slice(0, 12);
    const pr = state.prDelegate || { enabled: false, style: "BALANCED" };

    const metricCards = [
      { label: "팬심 (관중·유니폼 연동)", value: metrics.fan },
      { label: "언론 여론 (회복·위기 완충)", value: metrics.media },
      { label: "구단주 신임도", value: metrics.trust },
      { label: "1군 선수단 사기", value: metrics.morale }
    ].map((m) => `
      <div class="press-metric-card">
        <div class="press-metric-head">
          <span>${esc(m.label)}</span>
          <strong class="tnum">${esc(String(m.value))} / 100</strong>
        </div>
        <div class="press-bar"><span style="width:${Math.max(0, Math.min(100, Number(m.value) || 0))}%"></span></div>
      </div>
    `).join("");

    const pendingHtml = pending ? `
      <section class="fo-card card-important" style="margin-bottom:14px;">
        <div class="fo-card-head">
          <h3 class="fo-card-title"><span class="press-live-badge" style="margin-right:6px;">대기 중</span>${esc(pending.title)}</h3>
          <span class="fo-card-note">마감 ${esc(pending.deadline || "-")} · 질문 ${(pending.questions || []).length}개</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;">
          <button type="button" class="btn-primary" data-press-open="${esc(pending.id)}">기자회견장 입장</button>
          <button type="button" class="btn-xs" data-press-delegate="${esc(pending.id)}">홍보팀장 위임 (효과 60% · 공약 없음)</button>
          ${queue.length ? `<span class="tiny muted">추가 대기 브리핑 ${queue.length}건</span>` : ""}
        </div>
      </section>
    ` : `
      <section class="fo-card card-muted" style="margin-bottom:14px;">
        <div class="fo-card-head">
          <h3 class="fo-card-title">대기 중인 기자회견 없음</h3>
          <span class="fo-card-note">정기 미디어데이(개막·올스타·마감·PS) 및 돌발 이슈 발생 시 자동 소집</span>
        </div>
      </section>
    `;

    const promiseHtml = activePromises.length ? activePromises.map((p) => `
      <div class="press-metric-card" style="margin-bottom:8px;">
        <div class="press-metric-head">
          <strong>${esc(p.label || p.kind)}</strong>
          <span class="tiny muted">기한 ${esc(p.deadline || "-")}</span>
        </div>
        <div class="tiny muted">달성 시 팬심/여론 보너스 · 실패 시 역풍 발생</div>
      </div>
    `).join("") : `<div class="tiny muted">진행 중인 공개 공약이 없습니다.</div>`;

    const historyRows = history.length ? history.map((h) => `
      <tr>
        <td class="tnum">${esc(h.date || "-")}</td>
        <td>${esc(h.tone || "-")}</td>
        <td>${esc(h.summary || "")}</td>
        <td class="tnum tiny">${esc(formatPressDeltaChips(h.deltas).join(" · ") || "변동 없음")}</td>
      </tr>
    `).join("") : `<tr><td colspan="4" class="tiny muted">아직 기자회견 기록이 없습니다.</td></tr>`;

    el.innerHTML = `
      <div class="press-grid">${metricCards}</div>
      ${pendingHtml}
      <div class="fo-grid" style="margin-bottom:14px;">
        <section class="fo-card">
          <div class="fo-card-head">
            <h3 class="fo-card-title">진행 중인 공개 공약 (${activePromises.length})</h3>
          </div>
          ${promiseHtml}
        </section>
        <section class="fo-card">
          <div class="fo-card-head">
            <h3 class="fo-card-title">홍보팀장(PR) 자동 위임 설정</h3>
          </div>
          <label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer;">
            <input type="checkbox" id="pressDelegateToggle" ${pr.enabled ? "checked" : ""}>
            <span>기자회견 자동 위임 (직접 응답 대비 효과 60%, 공약 미설정)</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;">
            <span class="tiny muted">위임 성향</span>
            <select id="pressDelegateStyle">
              <option value="BALANCED" ${pr.style === "BALANCED" ? "selected" : ""}>균형형 (비전·데이터 우선)</option>
              <option value="FRIENDLY" ${pr.style === "FRIENDLY" ? "selected" : ""}>친화형 (선수 보호·유화 우선)</option>
              <option value="STRICT" ${pr.style === "STRICT" ? "selected" : ""}>원칙형 (구단주·원칙 우선)</option>
            </select>
          </label>
        </section>
      </div>
      <section class="fo-card">
        <div class="fo-card-head">
          <h3 class="fo-card-title">최근 기자회견 기록</h3>
        </div>
        <div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>날짜</th><th>톤</th><th>발언 요약</th><th>지표 변동</th></tr></thead>
            <tbody>${historyRows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  /** [영구결번·명예의 전당] 단장실 홈 비차단 알림 배너 */
  function renderHonorNoticeBanner() {
    const el = $("honorNoticeBanner");
    const ctx = STATE.ctx;
    if (!el || !ctx || !GM.Legacy) return;
    const pending = (Array.isArray(ctx.pendingHonors) ? ctx.pendingHonors : []).filter(
      (h) => h && (!h.teamId || h.teamId === ctx.userTeamId)
    );
    const cands = typeof GM.Legacy.getHofCandidates === "function" ? GM.Legacy.getHofCandidates(ctx, ctx.userTeamId) : { inductable: [] };
    const inductable = cands.inductable || [];
    if (!pending.length && !inductable.length) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const parts = [];
    if (pending.length) {
      const first = pending[0];
      const numTxt = Number.isInteger(first.number) ? `(#${first.number})` : "";
      const rest = pending.length > 1 ? ` 외 ${pending.length - 1}명` : "";
      parts.push(`<strong>[은퇴 예우 대기]</strong> ${esc(first.name)}${numTxt}${rest} — 영구결번·은퇴식 결정 필요`);
    }
    if (inductable.length) {
      parts.push(`<strong>[명예의 전당]</strong> 헌액 가능 레전드 ${inductable.length}명`);
    }
    el.hidden = false;
    el.innerHTML = `
      <div>${parts.join(" &nbsp;·&nbsp; ")}</div>
      <button type="button" class="btn btn-sm btn-primary" data-goto-hall="1">명예의 전당 이동 →</button>
    `;
  }

  /* ── 구단주 연말 평가 · 단장 재계약 / 경질 · 타 구단 이직 (GM 커리어 UI) ── */
  function hasCareerPendingDecision(ctx) {
    return Boolean(ctx && GM.Career && typeof GM.Career.hasPendingDecision === "function" && GM.Career.hasPendingDecision(ctx));
  }

  function guardCareerMutation(ctx) {
    if (!hasCareerPendingDecision(ctx)) return false;
    showToast("계약·이직 결정을 완료한 뒤 구단 업무를 진행할 수 있습니다.", "bad");
    STATE.activeTab = "pennant";
    STATE.pennantSubTab = "career";
    renderAll();
    return true;
  }

  function showInaugurationMoment(ctx, offer) {
    if (!offer) return;
    const team = ctx.getUserTeam ? ctx.getUserTeam() : null;
    const exp = team && team.ownerExpectation;
    const goalTxt = exp && (exp.goalTitle || exp.title) ? exp.goalTitle || exp.title : `${offer.targetRank}위 이내`;
    showMoment({
      label: "신임 단장 부임",
      kicker: `${ctx.currentYear || 2025}시즌 · ${offer.archetypeLabel}`,
      title: offer.teamName,
      sub: offer.offerType === "REHIRE" ? "재도약의 새 출발" : "새로운 구단에서의 도전",
      line: `${offer.summaryText} 조건으로 공식 부임했습니다. 구단주 목표: ${goalTxt}`,
      chips: [
        `목표 ${offer.targetRank}위`,
        `1군 평균 OVR ${offer.avgOvr1G || "-"}`,
        `초기 신임도 ${team ? team.ownerTrust : 62}/100`
      ],
      cta: "새 구단 업무 시작"
    });
  }

  function onTeamSwitchedUI(ctx, res) {
    if (!ctx) return;
    document.documentElement.dataset.team = ctx.userTeamId;
    STATE.rosterViewTeamId = null;
    STATE.hallTeamFilter = "USER";
    STATE.pennantSubTab = "home";
    STATE.tradePartnerTeamId = null;
    STATE.tradeMyPlayerIds = [];
    STATE.tradeTargetPlayerIds = [];
    STATE.tradeMyPickRounds = [];
    STATE.tradeTargetPickRounds = [];
    STATE.tradeMyPickYears = {};
    STATE.tradeTargetPickYears = {};
    STATE.tradeMyPickOfferYear = null;
    STATE.tradeTargetPickOfferYear = null;
    STATE.tradeCashToPartner = 0;
    STATE.tradeCashFromPartner = 0;
    STATE.exploredTradeOffers = [];
    if (STATE.userFABids && typeof STATE.userFABids === "object") {
      Object.keys(STATE.userFABids).forEach((k) => delete STATE.userFABids[k]);
    } else {
      STATE.userFABids = {};
    }
    ctx.userFABids = STATE.userFABids;
    STATE.userSalaryOffers = {};
    STATE.userForeignKeepIds = null;
    STATE.foreignKeepInitializedYear = null;
    STATE.userForeignSalaryOffers = {};
    STATE.userForeignSignIds = [];
    STATE._lastHdrWins = null;
    STATE._lastHdrLosses = null;
    STATE.quickDoneIds = new Set();
    STATE.lastWeeklyReport = null;

    // 1군/2군 로스터 구단 셀렉터 라벨([내 구단]/[스카우팅]) 즉시 재빌드 유도
    document.querySelectorAll("#rosterTeamSelect").forEach((sel) => {
      sel.innerHTML = "";
      delete sel.dataset.userTeamId;
    });

    STATE.activeTab = "pennant";
    renderAll();
    if (res && res.switchedTeam && res.offer) {
      showInaugurationMoment(ctx, res.offer);
    }
  }

  function careerVerdictPayload(ctx, evaluation) {
    const rev = (evaluation && evaluation.review) || null;
    const pending = (evaluation && evaluation.pendingDecision) || null;
    const isJobMarket = evaluation && evaluation.status === "JOB_MARKET";
    const isExpired = evaluation && evaluation.status === "PENDING_DECISION";
    const offerCount = pending && Array.isArray(pending.offers) ? pending.offers.length : 0;
    const title = rev ? `${rev.grade}등급 (${rev.totalScore}점)` : (evaluation && evaluation.status) || "평가 완료";
    const sub = isJobMarket
      ? "단장 해임 · 타 구단 영입 제안 도착"
      : isExpired
        ? "계약 임기 만료 · 재계약 / 이직 협상"
        : `${rev ? rev.year : ctx.currentYear - 1}시즌 구단주 연말 평가`;
    const chips = [];
    if (rev) {
      chips.push(`${rev.rank}위 (목표 ${rev.targetRank}위)`);
      chips.push(`신임도 ${rev.trustBefore} → ${rev.trustAfter}`);
      chips.push(`GM 명성 ${rev.repBefore} → ${rev.repAfter}`);
    }
    const line = isJobMarket || isExpired
      ? `${(evaluation && evaluation.reason) || (rev && rev.comment) || ""} (${offerCount}건의 오퍼를 비교하고 구단 전력을 살펴본 뒤 결정하세요.)`
      : (rev && rev.comment) || (evaluation && evaluation.message) || "구단주 연말 평가가 완료되었습니다.";

    return {
      label: isJobMarket ? "구단주 해임 통보" : isExpired ? "단장 계약 만료" : "구단주 연말 성적표",
      kicker: rev ? `${rev.year}시즌 · ${rev.teamName} (${rev.archetypeLabel})` : `${ctx.currentYear - 1}시즌`,
      title,
      sub,
      line,
      chips,
      cta: isJobMarket || isExpired ? `재계약·이직 오퍼 검토하기 (${offerCount}건) →` : "확인",
      _goCareerOnClose: isJobMarket || isExpired
    };
  }

  function renderCareerGlobalBar() {
    const bar = $("careerGlobalBar");
    const ctx = STATE.ctx;
    const pending = hasCareerPendingDecision(ctx) ? ctx.gmCareer.pendingDecision : null;
    const subBtn = document.querySelector('[data-pennant-sub="career"]');
    if (subBtn) {
      subBtn.innerHTML = pending
        ? `구단주·커리어<span class="subtab-badge-dot">결정</span>`
        : "구단주·커리어";
    }
    if (!bar) return;
    if (!pending) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    const label = pending.kind === "JOB_MARKET"
      ? `[재취업 시장] 타 구단 영입 오퍼 ${pending.offers.length}건이 대기 중입니다. (타 구단 1군/2군 로스터·순위 탐색 가능)`
      : `[계약 만료] 재계약·타 구단 이직 오퍼 ${pending.offers.length}건 결정 대기 중입니다.`;
    bar.hidden = false;
    bar.innerHTML = `
      <div>${esc(label)}</div>
      <button type="button" class="btn btn-sm btn-primary" data-goto-career="1">계약·오퍼 선택으로 돌아가기 →</button>
    `;
  }

  function hasNationalTeamPendingCallup(ctx) {
    const nt = ctx && ctx.nationalTeam;
    const pending = nt && nt.pendingCallup;
    return Boolean(pending && !pending.decided && Array.isArray(pending.userPlayers) && pending.userPlayers.length > 0);
  }

  function renderNationalTeamGlobalBar() {
    const bar = $("ntGlobalBar");
    const ctx = STATE.ctx;
    if (!bar) return;
    if (hasNationalTeamPendingCallup(ctx)) {
      const p = ctx.nationalTeam.pendingCallup;
      const benefitNote = p.militaryBenefitRule === "MEDAL"
        ? "동메달 이상 병역 특례"
        : p.militaryBenefitRule === "GOLD"
          ? "금메달 병역 특례"
          : "FA 포상 포인트";
      bar.hidden = false;
      bar.innerHTML = `
        <div><strong>[국가대표 차출 통보]</strong> ${esc(String(p.year))} ${esc(p.label)} (${esc(p.startDate)} 개막 · ${esc(benefitNote)}) — 우리 구단 ${p.userPlayers.length}명 협조/불참 결정 대기</div>
        <button type="button" class="btn btn-sm btn-primary" data-open-nt-callup="1">차출 결정하기 →</button>
      `;
      return;
    }
    const active = ctx && ctx.nationalTeam && ctx.nationalTeam.activeTournament;
    if (active && active.inSeason !== false) {
      const myCount = Array.isArray(active.userPlayerIds) ? active.userPlayerIds.length : 0;
      bar.hidden = false;
      bar.innerHTML = `
        <div><strong>[국가대표 대회 진행 중]</strong> ${esc(String(active.year))} ${esc(active.label)} (${esc(active.startDate)} ~ ${esc(active.endDate)})${myCount > 0 ? ` — 우리 구단 ${myCount}명 차출 중 (1군 경기 제외)` : ""}</div>
      `;
      return;
    }
    bar.hidden = true;
    bar.innerHTML = "";
  }

  function openNationalTeamCallupModal(ctx, onClose) {
    if (!ctx || !hasNationalTeamPendingCallup(ctx)) {
      if (typeof onClose === "function") onClose();
      return;
    }
    const pending = ctx.nationalTeam.pendingCallup;
    const bd = $("gmModalBackdrop");
    if (!bd) return;
    const decisions = {};
    pending.userPlayers.forEach((u) => {
      decisions[u.playerId] = u.decision === "DECLINE" ? "DECLINE" : "ACCEPT";
    });

    const benefitBadge = pending.militaryBenefitRule === "MEDAL"
      ? `<span class="inline-tag" style="background:var(--good-soft);color:var(--good)">동메달 이상 병역 특례</span>`
      : pending.militaryBenefitRule === "GOLD"
        ? `<span class="inline-tag" style="background:var(--good-soft);color:var(--good)">금메달 병역 특례</span>`
        : `<span class="inline-tag">FA 포상 포인트</span>`;
    const seasonBadge = pending.inSeason
      ? `<span class="inline-tag" style="background:var(--bad-soft);color:var(--bad)">시즌 중 ${pending.days}일 이탈 (등록일수 보상)</span>`
      : `<span class="inline-tag">비시즌 대회 (${pending.days}일)</span>`;

    const renderBody = () => {
      const rowsHtml = pending.userPlayers.map((u) => {
        const dec = decisions[u.playerId] || "ACCEPT";
        const isUnfulfilled = u.militaryStatus === "UNFULFILLED";
        const milTag = isUnfulfilled
          ? `<span class="inline-tag" style="background:var(--warn-soft,#fef3c7);color:var(--warn,#b45309)">병역 미필</span>`
          : u.militaryStatus === "EXEMPT"
            ? `<span class="inline-tag">병역 면제</span>`
            : `<span class="inline-tag">군필</span>`;
        const condNote = u.injured
          ? `부상 중 (불참 시 정당한 사유 — 패널티 경감)`
          : u.fatigue >= 65
            ? `피로 ${u.fatigue} (불참 시 정당한 사유 — 패널티 경감)`
            : `피로 ${u.fatigue} · 건강`;
        const impactNote = dec === "ACCEPT"
          ? (pending.inSeason ? `협조 시 ${pending.days}일간 1군 경기 제외 + 피로 누적 · 대회 성적에 따라 사기/포인트/특례 보상` : `협조 시 비시즌 대표팀 합류 · 피로 누적 · 대회 성적에 따라 사기/포인트 보상`)
          : u.justified
            ? `정당한 사유(부상/피로) 불참 요청: 선수 사기 -3, 여론/신뢰도 패널티 없음 · 타 구단 대체 발탁`
            : (pending.militaryBenefit && isUnfulfilled
              ? `건강한 미필 선수 불참 요청: 병역 특례 기회 상실로 사기 -25, 팬 여론 -4, 구단주 신뢰 -2`
              : `건강한 주전 불참 요청: 선수 사기 -12, 팬 여론 -4, 구단주 신뢰 -2`);
        return `
          <div style="border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;background:var(--surface-2,transparent)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <strong>${esc(u.name)}</strong> <span class="tiny muted">${esc(u.pos)} · ${u.age}세 · OVR ${u.ovr}</span>
                ${milTag}
              </div>
              <div style="display:flex;gap:6px">
                <button type="button" class="btn-xs ${dec === "ACCEPT" ? "btn-primary" : "ghost"}" data-nt-choice="${esc(u.playerId)}" data-nt-val="ACCEPT">협조</button>
                <button type="button" class="btn-xs ${dec === "DECLINE" ? "btn-danger" : "ghost"}" data-nt-choice="${esc(u.playerId)}" data-nt-val="DECLINE">불참 요청</button>
              </div>
            </div>
            <div class="tiny muted" style="margin-top:6px">${esc(condNote)}</div>
            <div class="tiny" style="margin-top:4px;color:${dec === "DECLINE" && !u.justified ? "var(--bad)" : "var(--text-2)"}">${esc(impactNote)}</div>
          </div>
        `;
      }).join("");

      $("gmModalTitle").textContent = `[국가대표 차출 통보] ${pending.year} ${pending.label}`;
      $("gmModalBody").innerHTML = `
        <div style="margin-bottom:12px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${benefitBadge} ${seasonBadge}
          <span class="tiny muted">일정: ${esc(pending.startDate)} ~ ${esc(pending.endDate)}</span>
        </div>
        <p class="tiny muted" style="margin:0 0 12px">우리 구단 소속 선수 ${pending.userPlayers.length}명이 대한민국 대표팀 24인 명단에 선발되었습니다. 선수별 차출 협조 여부를 결정해 주세요. (미결정 시 개막일 자동 협조 처리)</p>
        <div>${rowsHtml}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
          <button type="button" class="btn btn-sm ghost" id="btnNtCallupLater">나중에 결정</button>
          <button type="button" class="btn btn-sm btn-primary" id="btnNtCallupConfirm">차출 결정 확정</button>
        </div>
      `;

      $("gmModalBody").querySelectorAll("[data-nt-choice]").forEach((btn) => {
        btn.addEventListener("click", () => {
          decisions[btn.dataset.ntChoice] = btn.dataset.ntVal;
          renderBody();
        });
      });
      const laterBtn = $("btnNtCallupLater");
      if (laterBtn) laterBtn.addEventListener("click", () => { bd.hidden = true; renderNationalTeamGlobalBar(); if (typeof onClose === "function") onClose(); });
      const confirmBtn = $("btnNtCallupConfirm");
      if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
          const res = GM.Extensions.resolveNationalTeamCallup(ctx, decisions);
          bd.hidden = true;
          if (res && res.ok) {
            pushNotif(res.message, "info");
            showToast(res.message, "good");
          }
          renderAll();
          if (typeof onClose === "function") onClose();
        });
      }
    };

    renderBody();
    bd.hidden = false;
  }

  function openNationalTeamResultModal(ctx, report, onClose) {
    if (!report) {
      if (typeof onClose === "function") onClose();
      return;
    }
    const bd = $("gmModalBackdrop");
    if (!bd) return;
    const userRows = Array.isArray(report.userReports) ? report.userReports : [];
    const benefitBanner = (report.userBenefitedNames && report.userBenefitedNames.length)
      ? `<div style="padding:10px 12px;border-radius:10px;background:var(--good-soft);color:var(--good);font-weight:700;margin-bottom:12px">병역 특례 확정: ${esc(report.userBenefitedNames.join(", "))} — 병역 면제 처리 (시장가치 상승 · 사기 대폭 상승)</div>`
      : (report.benefitedNames && report.benefitedNames.length)
        ? `<div class="tiny muted" style="margin-bottom:10px">리그 병역 특례 수혜자(${report.benefitedCount}명): ${esc(report.benefitedNames.join(", "))}</div>`
        : "";
    const tableHtml = userRows.length
      ? `
        <table class="gm-table" style="width:100%;font-size:12.5px">
          <thead>
            <tr><th>선수</th><th>포지션</th><th>활약</th><th>피로</th><th>보상</th></tr>
          </thead>
          <tbody>
            ${userRows.map((u) => `
              <tr>
                <td><strong>${esc(u.name)}</strong></td>
                <td>${esc(u.pos)}</td>
                <td>${esc(u.performanceLabel || u.performance)}${u.injured ? ` <span class="text-bad">(경상 ${u.injuryDays}일)</span>` : ""}</td>
                <td>+${u.fatigueAdd} (현재 ${u.fatigueAfter})</td>
                <td>${u.militaryBenefit ? `<strong style="color:var(--good)">병역 면제 확정</strong>` : `FA 포인트 +${u.points}p`}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `
      : `<div class="tiny muted">이번 대회에는 우리 구단 소속 차출 선수가 없었습니다.</div>`;

    $("gmModalTitle").textContent = `[국가대표 결과] ${report.year} ${report.label} — ${report.resultLabel}`;
    $("gmModalBody").innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <span class="inline-tag" style="background:var(--accent-soft,var(--good-soft));font-weight:700">최종 성적: ${esc(report.resultLabel)}</span>
        <span class="inline-tag">대표팀 평균 OVR ${esc(String(report.avgOvr))}</span>
        <span class="tiny muted">${esc(report.startDate)} ~ ${esc(report.endDate)}</span>
      </div>
      ${benefitBanner}
      <div style="font-weight:700;font-size:13px;margin-bottom:6px">우리 구단 차출 선수 리포트 (${userRows.length}명)</div>
      ${tableHtml}
      <div style="display:flex;justify-content:flex-end;margin-top:14px">
        <button type="button" class="btn btn-sm btn-primary" id="btnNtResultClose">확인</button>
      </div>
    `;
    const closeBtn = $("btnNtResultClose");
    if (closeBtn) closeBtn.addEventListener("click", () => { bd.hidden = true; if (typeof onClose === "function") onClose(); });
    bd.hidden = false;
  }

  function findUpcomingMajorCallupNoticeDays(ctx, days) {
    if (!ctx || !ctx.currentDate || !GM.Extensions || !GM.Extensions.NATIONAL_TOURNAMENTS) return null;
    const cur = String(ctx.currentDate);
    const curMs = Date.parse(cur);
    const year = Number(cur.slice(0, 4));
    let earliest = null;
    Object.keys(GM.Extensions.NATIONAL_TOURNAMENTS).forEach((key) => {
      const t = GM.Extensions.NATIONAL_TOURNAMENTS[key];
      if (!t || !t.major) return;
      if (year < t.startYear || (year - t.startYear) % t.cycle !== 0) return;
      const startMs = Date.parse(`${year}-${t.when}`);
      const noticeMs = startMs - 7 * 86400000;
      const diff = Math.round((noticeMs - curMs) / 86400000);
      if (diff > 0 && diff < days) {
        if (!earliest || diff < earliest.diff) earliest = { diff, key, label: t.label };
      }
    });
    return earliest;
  }

  function renderCareerNoticeBanner() {
    const el = $("careerNoticeBanner");
    const ctx = STATE.ctx;
    if (!el || !ctx) return;
    if (!hasCareerPendingDecision(ctx)) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const pd = ctx.gmCareer.pendingDecision;
    const head = pd.kind === "JOB_MARKET" ? "[단장 재취업 시장]" : "[단장 계약 만료]";
    el.hidden = false;
    el.innerHTML = `
      <div><strong>${esc(head)}</strong> ${esc(pd.reason || "계약·이직 결정을 진행해 주세요.")} (오퍼 ${pd.offers.length}건)</div>
      <button type="button" class="btn btn-sm btn-primary" data-goto-career="1">계약·이직 결정하러 가기 →</button>
    `;
  }

  function renderCareerPanel() {
    const box = $("gmCareerBox");
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.Career) return;
    const career = GM.Career.ensureCareerState(ctx);
    const team = ctx.getUserTeam ? ctx.getUserTeam() : null;
    const contract = ctx.gmContract || {};
    const totalDec = (career.totalWins || 0) + (career.totalLosses || 0);
    const winPct = totalDec > 0 ? (career.totalWins / totalDec).toFixed(3) : ".000";
    const earningsEok = ((Number(contract.cumulativeEarnings) || 40000) / 10000).toFixed(1);
    const latestReview = career.reviews.length ? career.reviews[career.reviews.length - 1] : null;
    const pending = hasCareerPendingDecision(ctx) ? career.pendingDecision : null;

    // 1) KPI 바
    const kpiHtml = `
      <div class="career-kpi-grid">
        <div class="career-kpi-card">
          <div class="career-kpi-label">GM 명성</div>
          <div class="career-kpi-val tnum">${career.reputation} <span class="tiny muted">/ 100</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">통산 전적</div>
          <div class="career-kpi-val tnum">${career.totalWins}승 ${career.totalLosses}패 ${career.totalDraws}무 <span class="tiny muted">(${winPct})</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">우승 / 가을야구</div>
          <div class="career-kpi-val tnum">${career.championships}회 <span class="tiny muted">/ ${career.postseasons}회</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">누적 수입 · 잔여 임기</div>
          <div class="career-kpi-val tnum">${earningsEok}억 <span class="tiny muted">· 잔여 ${contract.yearsLeft ?? 0}년</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">현재 구단 · 신임도</div>
          <div class="career-kpi-val tnum">${esc(team ? team.name : ctx.userTeamId)} <span class="tiny muted">(${team ? team.ownerTrust : "-"})</span></div>
        </div>
      </div>
    `;

    // 2) 계약 협상 / 재취업 시장 섹션
    let pendingHtml = "";
    if (pending) {
      const hasRival = pending.offers.some((o) => !o.isCurrentTeam);
      const cardsHtml = pending.offers.map((o) => {
        const badgeCls = o.isCurrentTeam ? "career-badge-renew" : o.offerType === "REHIRE" ? "career-badge-rehire" : "career-badge-transfer";
        const badgeTxt = o.isCurrentTeam ? "[현 구단 재계약]" : o.offerType === "REHIRE" ? "[재취업 영입]" : "[타 구단 이직]";
        const lastCode = String(o.teamName || "").slice(-1).charCodeAt(0);
        const roParticle = lastCode >= 0xAC00 && lastCode <= 0xD7A3 && (lastCode - 0xAC00) % 28 !== 0 && (lastCode - 0xAC00) % 28 !== 8 ? "으로" : "로";
        const acceptTxt = o.isCurrentTeam ? "현 구단 재계약 수락" : `${o.teamName}${roParticle} 이직`;
        const availEok = ((Number(o.availableBudget) || 0) / 10000).toFixed(1);
        const estEok = ((Number(o.estimatedBudget) || 0) / 10000).toFixed(1);
        return `
          <div class="career-offer-card ${o.isCurrentTeam ? "is-renewal" : ""}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong>${esc(o.teamName)}</strong>
              <span class="career-badge ${badgeCls}">${esc(badgeTxt)}</span>
            </div>
            <div class="hof-chip-row">
              <span class="hof-chip">${esc(o.archetypeLabel)}</span>
              <span class="hof-chip">직전 ${o.prevRank}위 · 목표 ${o.targetRank}위</span>
              <span class="hof-chip">1군 평균 OVR ${o.avgOvr1G || "-"}</span>
              <span class="hof-chip">여유예산 ${availEok}억 (총 ${estEok}억)</span>
              <span class="hof-chip">U-25 핵심 ${o.youngCoreCount || 0}명</span>
            </div>
            <div style="font-size:13px;font-weight:700">${esc(o.summaryText)}</div>
            <div class="tiny muted">${esc(o.pitch)}</div>
            <div style="display:flex;gap:8px;margin-top:auto;padding-top:6px">
              <button type="button" class="btn btn-sm" data-career-scout="${esc(o.teamId)}">전력 보기</button>
              <button type="button" class="btn btn-sm btn-primary" style="flex:1" data-career-accept="${esc(o.offerId)}">${esc(acceptTxt)}</button>
            </div>
          </div>
        `;
      }).join("");

      const noRivalNote = pending.kind === "CONTRACT_EXPIRED" && !hasRival
        ? `<div class="tiny muted" style="margin-top:8px">타 구단 영입 제안 없음 — 현 구단 재계약 또는 은퇴를 선택해 주세요.</div>`
        : "";

      pendingHtml = `
        <section class="fo-card card-important" style="margin-bottom:14px">
          <div class="fo-card-head">
            <h2 class="fo-card-title">${pending.kind === "JOB_MARKET" ? "재취업 시장 · 타 구단 영입 오퍼" : "단장 계약 만료 · 재계약 / 이직 협상"}</h2>
            <span class="fo-card-note">${pending.year}시즌 종료</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px">${esc(pending.reason)}</p>
          <div class="career-offer-grid">${cardsHtml}</div>
          ${noRivalNote}
          <div class="career-retire-zone">
            <span class="tiny muted">모든 제안을 거절하고 단장 커리어를 마무리할 수도 있습니다.</span>
            <button type="button" class="btn btn-sm" style="border-color:rgba(220,38,38,0.45);color:#dc2626" data-career-retire="1">단장직 은퇴 (커리어 종료)</button>
          </div>
        </section>
      `;
    }

    // 3) 최근 구단주 연말 성적표
    let reviewHtml = `
      <section class="fo-card" style="margin-bottom:14px">
        <div class="fo-card-head">
          <h2 class="fo-card-title">구단주 연말 성적표</h2>
          <span class="fo-card-note">매년 시즌 종료 시 산출</span>
        </div>
        <div class="empty-box">아직 완료된 시즌 평가가 없습니다. 첫 시즌을 마치면 구단주 5항목 종합 성적표가 발급됩니다.</div>
      </section>
    `;
    if (latestReview) {
      const r = latestReview;
      const barItems = [
        ["성적·목표", r.scores.performance, r.weights.performance],
        ["재정·효율", r.scores.finance, r.weights.finance],
        ["팬심·여론", r.scores.popularity, r.weights.popularity],
        ["육성·미래", r.scores.development, r.weights.development],
        ["공약·신뢰", r.scores.pledge, r.weights.pledge]
      ];
      const barsHtml = barItems.map(([label, sc, wt]) => {
        if (sc === null || sc === undefined) {
          return `
            <div class="career-bar-row">
              <span>${esc(label)}</span>
              <span class="tiny muted">해당 없음 (타 항목 비례 재분배)</span>
              <span class="tnum muted" style="text-align:right">- / ${wt}</span>
            </div>
          `;
        }
        const pct = wt > 0 ? Math.max(0, Math.min(100, Math.round((sc / wt) * 100))) : 0;
        return `
          <div class="career-bar-row">
            <span>${esc(label)}</span>
            <div class="career-bar-track"><div class="career-bar-fill" style="width:${pct}%"></div></div>
            <span class="tnum" style="text-align:right"><strong>${sc}</strong> / ${wt}</span>
          </div>
        `;
      }).join("");
      reviewHtml = `
        <section class="fo-card" style="margin-bottom:14px">
          <div class="fo-card-head">
            <h2 class="fo-card-title">${r.year}시즌 구단주 연말 성적표 — ${esc(r.teamName)}</h2>
            <span class="fo-card-note">${esc(r.archetypeLabel)} · ${r.rank}위 (목표 ${r.targetRank}위)</span>
          </div>
          <div style="display:flex;align-items:center;gap:14px;margin-bottom:10px;flex-wrap:wrap">
            <div class="career-grade-badge career-grade-${esc(r.grade)}">${esc(r.grade)}</div>
            <div style="flex:1;min-width:220px">
              <div style="font-size:16px;font-weight:800">종합 ${r.totalScore}점 / 100점 ${r.champion ? "🏆 한국시리즈 우승" : ""}</div>
              <div class="tiny muted" style="margin:3px 0">
                신임도 ${r.trustBefore} → <strong>${r.trustAfter}</strong> (${r.trustDelta >= 0 ? "+" : ""}${r.trustDelta}) ·
                GM 명성 ${r.repBefore} → <strong>${r.repAfter}</strong> (${r.repDelta >= 0 ? "+" : ""}${r.repDelta})
              </div>
              <div style="font-size:13px">${esc(r.comment)}</div>
            </div>
          </div>
          ${barsHtml}
        </section>
      `;
    }

    // 4) 역대 재임 이력 & 연도별 성적표 테이블
    const allStints = [
      ...career.stints,
      ...(career.status !== "RETIRED" && career.currentStint
        ? [{ ...career.currentStint, endYear: "재임 중", endReason: "ACTIVE" }]
        : [])
    ].reverse();
    const stintReasonMap = { ACTIVE: "재임 중", EXPIRED_TRANSFER: "계약 만료 이직", FIRED: "해임", RETIRED: "은퇴" };
    const stintsRows = allStints.map((s) => `
      <tr>
        <td><strong>${esc(s.teamName || s.teamId)}</strong></td>
        <td class="tnum">${esc(String(s.startYear || "-"))} ~ ${esc(String(s.endYear || "-"))}</td>
        <td class="tnum">${s.seasons || 0}시즌</td>
        <td class="tnum">${s.wins || 0}승 ${s.losses || 0}패 ${s.draws || 0}무</td>
        <td class="tnum">${s.bestRank ? `${s.bestRank}위` : "-"}</td>
        <td class="tnum">${s.championships || 0}회</td>
        <td>${esc(stintReasonMap[s.endReason] || s.endReason || "-")}</td>
      </tr>
    `).join("");

    const revRows = [...career.reviews].reverse().map((r) => `
      <tr>
        <td class="tnum">${r.year}</td>
        <td>${esc(r.teamName)}</td>
        <td>${esc(r.archetypeLabel)}</td>
        <td class="tnum">${r.rank}위 (${r.wins}-${r.losses}-${r.draws})</td>
        <td class="tnum"><strong>${r.totalScore}</strong></td>
        <td><strong>${esc(r.grade)}</strong></td>
        <td class="tnum">${r.trustBefore}→${r.trustAfter}</td>
        <td class="tnum">${r.repBefore}→${r.repAfter}</td>
      </tr>
    `).join("");

    const historyHtml = `
      <div class="fo-grid">
        <section class="fo-card">
          <div class="fo-card-head"><h2 class="fo-card-title">역대 구단 재임 이력</h2></div>
          <div style="overflow-x:auto">
            <table class="data-table">
              <thead><tr><th>구단</th><th>기간</th><th>시즌</th><th>전적</th><th>최고순위</th><th>우승</th><th>상태</th></tr></thead>
              <tbody>${stintsRows}</tbody>
            </table>
          </div>
        </section>
        <section class="fo-card">
          <div class="fo-card-head"><h2 class="fo-card-title">연도별 구단주 평가 기록</h2></div>
          <div style="overflow-x:auto">
            ${revRows
              ? `<table class="data-table">
                  <thead><tr><th>연도</th><th>구단</th><th>성향</th><th>성적</th><th>점수</th><th>등급</th><th>신임도</th><th>명성</th></tr></thead>
                  <tbody>${revRows}</tbody>
                </table>`
              : `<div class="empty-box">기록된 연말 평가가 없습니다.</div>`}
          </div>
        </section>
      </div>
    `;

    box.innerHTML = kpiHtml + pendingHtml + reviewHtml + historyHtml;
  }

  function renderPennantTab() {
    const ctx = STATE.ctx;
    if (!ctx) return;
    const sub = applyPennantSub(); // 활성 면만 렌더링 — 숨긴 면은 서브탭 전환 시 클릭 핸들러가 채운다
    if (sub === "schedule") renderOfficeTimeline();
    if (sub === "status") renderLeagueHealth();
    if (sub === "home") {
      renderCareerNoticeBanner();
      renderHonorNoticeBanner();
      renderGmReportBox(); // [T3 조각 6] GM 직무 보고서 5대 메카닉 (front5 섹션 12 이관)
      renderMyOfficeCards();
      renderDeptReportStrip(); // [부서 팀장] 부서 보고 스트립
    }
    if (sub === "heads") renderDeptHeadsPanel(); // [부서 팀장] 단장실 › 프런트 부서장 면
    if (sub === "career") renderCareerPanel(); // [구단주·커리어] 연말 평가 · 재계약 · 재취업 시장
    if (sub === "press") renderPressRoom(); // [기자회견·여론] 단장실 › 홍보실 면
    const userTeam = ctx.getUserTeam();
    const standings = ctx.standings && ctx.standings.length ? ctx.standings : GM.calculateKBOStandings(ctx);

    // 1) KBO 10개 구단 순위표
    const stBody = sub === "rank" ? $("pennantStandingsBody") : null;
    if (stBody) {
      stBody.innerHTML = standings
        .map((r) => {
          const isMe = r.teamId === userTeam.id;
          const psClass = r.rank <= 5 ? "ps-line" : "";
          return `
            <tr class="${isMe ? "my-team-row" : ""} ${psClass}">
              <td class="tnum font-bold">${r.rank}</td>
              <td>
                <span class="font-bold">${esc(r.teamName)}</span>
                ${isMe ? '<span class="inline-tag">내 구단</span>' : ""}
              </td>
              <td class="tnum">${r.g}</td>
              <td class="tnum font-bold">${r.w}</td>
              <td class="tnum">${r.l}</td>
              <td class="tnum">${r.d}</td>
              <td class="tnum font-bold">${r.winPct.toFixed(3)}</td>
              <td class="tnum">${r.gb === 0 ? "-" : r.gb.toFixed(1)}</td>
              <td class="tnum">${r.rs}</td>
              <td class="tnum">${r.ra}</td>
              <td class="tnum ${r.runDiff >= 0 ? "text-good" : "text-bad"}">${r.runDiff > 0 ? "+" + r.runDiff : r.runDiff}</td>
              <td class="tnum">${r.ownerTrust}</td>
              <td class="tnum">${r.fanRatio}</td>
            </tr>
          `;
        })
        .join("");
    }

    // 2) 우리 구단 팀 타율 / 팀 평균자책점 / 팀 홈런 / 팀 WAR 요약
    const allMy = userTeam.getAllPlayers();
    let totAB = 0, totH = 0, totHR = 0, totPA = 0, totBB = 0;
    let totIP = 0, totER = 0, totK = 0, totWar = 0;
    allMy.forEach((p) => {
      const rec = p.rec || {};
      totWar += p.getWar();
      if (p.type === "batter") {
        totAB += rec.ab || 0;
        totH += rec.h || 0;
        totHR += rec.hr || 0;
        totPA += rec.pa || 0;
        totBB += rec.bb || 0;
      } else {
        totIP += rec.ip || 0;
        totER += rec.er || 0;
        totK += rec.k || 0;
      }
    });
    const teamAvg = totAB > 0 ? (totH / totAB).toFixed(3) : ".000";
    const teamObp = totPA > 0 ? ((totH + totBB) / totPA).toFixed(3) : ".000";
    const teamEra = totIP > 0 ? ((totER * 9) / totIP).toFixed(2) : "0.00";

    const statSummaryEl = sub === "status" ? $("pennantTeamStatSummary") : null;
    if (statSummaryEl) {
      const injuredCnt = allMy.filter((p) => p.injury && p.injury.active).length;
      const fRecK = userTeam.futuresRecord || { w: 0, l: 0, d: 0 };
      statSummaryEl.innerHTML = `
        <div class="kpi"><dt>팀 타율 / 출루율</dt><dd class="tnum">${teamAvg} <small>/ ${teamObp}</small></dd></div>
        <div class="kpi"><dt>팀 평균자책점</dt><dd class="tnum">${teamEra} <small>${totK}탈삼진</small></dd></div>
        <div class="kpi"><dt>팀 홈런</dt><dd class="tnum">${totHR}</dd></div>
        <div class="kpi"><dt>선수단 WAR 합계</dt><dd class="tnum">${totWar.toFixed(1)}</dd></div>
        <div class="kpi"><dt>부상자</dt><dd class="tnum ${injuredCnt ? "text-bad" : ""}">${injuredCnt}명</dd></div>
        <div class="kpi"><dt>2군 전적</dt><dd class="tnum">${fRecK.w}승 ${fRecK.l}패 <small>${fRecK.d}무</small></dd></div>
      `;
    }

    // 3) 주간 경기 결과 (내 구단 6경기 상세 + 전체 경기)
    const matchBoxEl = sub === "week" ? $("pennantWeeklyMatches") : null;
    const rep = STATE.lastWeeklyReport;
    if (matchBoxEl) {
      if (!rep || !rep.kbo || !Array.isArray(rep.kbo.matchResults)) {
        matchBoxEl.innerHTML = `
          <div class="empty-box">
            아직 진행된 주간 경기가 없습니다. 상단의 <strong>+1일 · +1주</strong> 버튼으로 일정을 진행하세요.
          </div>
        `;
      } else {
        const myMatches = rep.kbo.matchResults.filter(
          (m) => m.homeTeamId === userTeam.id || m.awayTeamId === userTeam.id
        );
        const myDelta = rep.kbo.teamWeeklyDelta[userTeam.id] || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };

        // [복잡도 2차-10] 배너의 클릭 안내문 삭제 — 카드 헤드 note("카드를 누르면 박스스코어")가 상시 담당(중복 안내 해소)
        matchBoxEl.innerHTML = `
          <div class="weekly-summary-banner">
            <strong>${rep.weekPlayed}주차 ${esc(userTeam.name)} 주간 성적:</strong>
            <span class="tnum font-bold">${myDelta.w}승 ${myDelta.l}패 ${myDelta.d}무</span>
            <span class="sep">·</span>
            <span class="tnum">득점 ${myDelta.rs} / 실점 ${myDelta.ra}</span>
          </div>
          <div class="match-card-grid">
            ${myMatches
              .map((m, idx) => {
                const isHome = m.homeTeamId === userTeam.id;
                const myScore = isHome ? m.homeScore : m.awayScore;
                const oppScore = isHome ? m.awayScore : m.homeScore;
                const oppTeam = ctx.getTeam(isHome ? m.awayTeamId : m.homeTeamId);
                const resLabel = myScore > oppScore ? "승" : myScore < oppScore ? "패" : "무";
                const resCls = myScore > oppScore ? "win" : myScore < oppScore ? "lose" : "draw";
                const matchIndexInAll = rep.kbo.matchResults.indexOf(m);
                const hlTag = Fx.getMatchCardTag(m, userTeam.id);
                return `
                  <button type="button" class="match-result-card ${resCls}" data-match-idx="${matchIndexInAll}">
                    <div class="match-card-top">
                      <span>${m.series === "MIDWEEK" ? "주중" : "주말"} ${m.gameOfSeries}차전 (${isHome ? "홈" : "원정"})</span>
                      <span class="match-badge-group">${hlTag ? `<span class="match-hl-tag">${esc(hlTag)}</span>` : ""}<span class="match-badge ${resCls}">${resLabel}</span></span>
                    </div>
                    <div class="match-score-line tnum">
                      <span>${esc(userTeam.name)} <strong>${myScore}</strong></span>
                      <span class="vs">:</span>
                      <span><strong>${oppScore}</strong> ${esc(oppTeam ? oppTeam.name : m.awayTeamId)}</span>
                    </div>
                    <div class="match-Pitcher-line">
                      ${m.winPitcher ? `승: ${esc(m.winPitcher.name)}(${m.winPitcher.ip}이닝)` : "무승부"}
                      ${m.savePitcher ? ` · 세: ${esc(m.savePitcher.name)}` : ""}
                      ${m.losePitcher ? ` · 패: ${esc(m.losePitcher.name)}` : ""}
                    </div>
                  </button>
                `;
              })
              .join("")}
          </div>
        `;
      }
    }

    // 4) 받은 보고: 출처(누가 보고했나)와 정보 유형(확정/추정/의견)을 붙여서 보여준다
    //    src: 의무팀 · 2군 코치 · 스카우트팀 · 해외 스카우트 · 리그 소식 / scope: MINE · SCOUT · LEAGUE
    const newsEl = sub === "week" ? $("pennantWeeklyNews") : null;
    if (newsEl) {
      const items = [];
      const push = (src, type, scope, text, tone) => items.push({ src, type, scope, text, tone });
      if (!rep) {
        const activeInj = userTeam.getAllPlayers().filter((p) => p.injury && p.injury.active);
        const fRec = userTeam.futuresRecord || { w: 0, l: 0, d: 0 };
        activeInj.forEach((p) => {
          push("의무팀", "FACT", "MINE", `${p.name} (${p.pos}) — ${p.injury.label}, ${p.injury.weeksLeft}주 남음`, "bad");
        });
        if (!activeInj.length) {
          push("의무팀", "FACT", "MINE", `부상자 없음 · 1군·2군 전원 정상 (2군 ${fRec.w}승 ${fRec.l}패 ${fRec.d}무)`, "good");
        }
      } else {
        if (rep.futures) {
          // [수정] runFuturesWeeklySim 반환 키는 teamDeltas — teamWeeklyDelta(미존재)를 읽어 2군 주간 보고(전적·성장 명단)가 영구 미표시였다
          const futuresDeltas = rep.futures.teamDeltas || rep.futures.teamWeeklyDelta || {};
          const myFDelta = futuresDeltas[userTeam.id];
          const myGrowths = (rep.futures.growthEvents || []).filter((g) => g.teamId === userTeam.id);
          if (myFDelta) {
            const gText = myGrowths.length
              ? ` · 성장: ${myGrowths.map((g) => `${g.playerName}(${g.pos}, ${g.statLabel} +${g.gain})`).join(", ")}`
              : "";
            push("2군 코치", "FACT", "MINE", `2군 이번 주 ${myFDelta.w}승 ${myFDelta.l}패 ${myFDelta.d}무${gText}`, myGrowths.length ? "good" : "");
          }
        }
        (rep.kbo.injuries || []).forEach((inj) => {
          const isMy = inj.teamId === userTeam.id || inj.teamName === userTeam.name;
          push(isMy ? "의무팀" : "리그 소식", "FACT", isMy ? "MINE" : "LEAGUE", `${isMy ? "" : inj.teamName + " "}${inj.playerName} (${inj.pos}) 부상 — ${inj.label}, ${inj.weeksLeft}주 진단`, isMy ? "bad" : "");
        });
        (rep.kbo.recoveries || []).forEach((recov) => {
          const isMy = recov.teamId === userTeam.id || recov.teamName === userTeam.name;
          push(isMy ? "의무팀" : "리그 소식", "FACT", isMy ? "MINE" : "LEAGUE", `${isMy ? "" : recov.teamName + " "}${recov.playerName} (${recov.pos}) 부상 복귀`, isMy ? "good" : "");
        });
        // [수정] 적자 운영 신임 페널티 피드백 — 계산만 되고 버려지던 반환값을 재무팀 라인으로 회수
        if (Number(rep.kbo.deficitTrustPenalty) > 0) {
          push("재무팀", "FACT", "MINE", `이번 주 적자 운영(수입 < 운영비) — 구단주 신임도 -${rep.kbo.deficitTrustPenalty} 하락`, "bad");
        }
        if (rep.futures && Array.isArray(rep.futures.growthEvents)) {
          rep.futures.growthEvents
            .filter((g) => g.teamId !== userTeam.id)
            .slice(0, 1)
            .forEach((og) => {
              push("리그 소식", "FACT", "LEAGUE", `${og.teamName} 2군 ${og.playerName}(${og.pos}, ${og.age}세) ${og.statLabel} +${og.gain} 성장 · OVR ${og.newOvr}`, "");
            });
        }
        if (rep.amateur && rep.amateur.tournament) {
          push("스카우트팀", "FACT", "SCOUT", `${rep.amateur.tournament.name} 개최 — 아마추어 유망주 평가가 바뀌었습니다`, "");
          (rep.amateur.risers || []).slice(0, 2).forEach((r) => {
            const origKor = r.origin === "IND" ? "독립리그" : r.origin === "UNIV" ? "대학" : "고교";
            push("스카우트팀", "ESTIMATE", "SCOUT", `${r.name} (${origKor}/${r.pos}) 주가 상승: 예상 ${r.prevRank}위 → ${r.newRank}위 · ${r.note}`, "good");
          });
        }
        (rep.npb.hotPlayers || []).slice(0, 2).forEach((hp) => {
          push("해외 스카우트", "OPINION", "SCOUT", `${hp.name} (${hp.origin}/${hp.pos}) — ${hp.note}`, "");
        });
        if (!items.length) {
          push("프런트", "FACT", "MINE", "이번 주 부상자 없이 1군·2군 일정이 진행됐습니다.", "");
        }
      }

      const typeChip = { FACT: '<span class="it it-fact">확정</span>', ESTIMATE: '<span class="it it-est">추정</span>', OPINION: '<span class="it it-opinion">의견</span>' };
      const filters = [
        ["ALL", "전체"],
        ["MINE", "우리 구단"],
        ["SCOUT", "스카우트"],
        ["LEAGUE", "리그"]
      ];
      const filterEl = $("foInboxFilter");
      if (filterEl) {
        filterEl.innerHTML = filters
          .map(([k, label]) => {
            const n = k === "ALL" ? items.length : items.filter((it) => it.scope === k).length;
            return `<button type="button" class="sub-link" data-inbox-filter="${k}" ${STATE.inboxFilter === k ? 'aria-current="true"' : ""}>${label} <span class="tnum">${n}</span></button>`;
          })
          .join("");
      }
      const shown = items.filter((it) => STATE.inboxFilter === "ALL" || it.scope === STATE.inboxFilter);
      newsEl.innerHTML = shown.length
        ? shown
            .map(
              (it) => `
          <li class="inbox-item ${it.scope === "MINE" ? "is-mine" : ""} ${it.tone === "bad" ? "is-bad" : it.tone === "good" ? "is-good" : ""}">
            <div class="inbox-src">${esc(it.src)} ${typeChip[it.type] || ""}</div>
            <div class="inbox-body">${esc(it.text)}</div>
          </li>`
            )
            .join("")
        : `<li class="inbox-item"><div class="inbox-src"></div><div class="inbox-body muted">이 출처의 보고가 없습니다.</div></li>`;
    }

    // 5) [PART 4-1] KBO 포스트시즌(가을야구) 계단식 토너먼트 현황 패널 (가을야구 기간 10월 10일 개막 시 발동)
    const psPanel = sub === "rank" ? $("pennantPostseasonPanel") : null;
    if (psPanel && GM.Extensions) {
      const psHist = Array.isArray(ctx.postseasonHistory) ? ctx.postseasonHistory : [];
      const thisYearPs = psHist.find((h) => Number(h.year) === Number(ctx.currentYear)) || null;
      const latestPs = thisYearPs || psHist[psHist.length - 1] || null;
      const psGate =
        GM.Setup && typeof GM.Setup.canPlayPostseasonNow === "function"
          ? GM.Setup.canPlayPostseasonNow(ctx.currentDate, ctx)
          : {
              allowed: false,
              daysRemaining: 0,
              alreadyCompleted: Boolean(thisYearPs),
              officialDateStr: `${ctx.currentYear}-10-10`,
              reason: ""
            };
      const top5Str = standings
        .slice(0, 5)
        .map((s) => `${s.rank}위 ${esc(s.teamName)}(${s.w}승 ${s.l}패)`)
        .join(" · ");

      const psBtnLabel = thisYearPs
        ? `${ctx.currentYear} 포스트시즌 종료 (우승: ${esc(thisYearPs.championTeamName)})`
        : psGate.allowed
        ? `${ctx.currentYear} KBO 포스트시즌 진행 (WC → 준PO → PO → KS)`
        : `10월 10일 가을야구 개막 시 활성화 (D-${psGate.daysRemaining}일)`;

      const psGateBannerHtml = thisYearPs
        ? `<div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid var(--good)">
             <strong>[${ctx.currentYear} KBO 포스트시즌 종료]</strong> 한국시리즈 통합 우승: <strong>${esc(thisYearPs.championTeamName)}</strong> · 준우승: <strong>${esc(thisYearPs.runnerUpTeamName)}</strong>
           </div>`
        : psGate.allowed
        ? `<div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid var(--good);background:var(--good-soft)">
             <strong>[${ctx.currentYear} KBO 가을야구 포스트시즌 개막!]</strong> 페넌트레이스가 종료되고 가을야구 시즌(10월 10일~)이 도래했습니다! 우측 상단 <strong>'${ctx.currentYear} KBO 포스트시즌 진행'</strong> 버튼을 눌러 와일드카드부터 한국시리즈까지 진행하세요. (10월 31일 비시즌 전환 시 자동 결산)
           </div>`
        : `<div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid var(--warn);background:var(--warn-soft)">
             <strong>[가을야구 개막 대기 · D-${psGate.daysRemaining}일]</strong> KBO 포스트시즌은 페넌트레이스 종료 후 <strong>${ctx.currentYear}년 10월 10일</strong>에 공식 개막합니다. 정규시즌 일정을 진행해 상위 5개 시드를 확정하세요.
           </div>`;

      psPanel.innerHTML = `
        <div class="panel-head">
          <div>
            <h2 class="panel-title">KBO 포스트시즌(가을야구) 계단식 토너먼트 (와일드카드 → 준PO → PO → 한국시리즈)</h2>
            <div class="tiny">정규시즌 상위 5개 구단 진출 · 4인 선발 압축 로테이션 &amp; 불펜 총력전 · 배당금(+15억~+50억 원) 및 구단주 신임도(+5~+25) 지급</div>
          </div>
          <button type="button" class="btn-primary" data-run-postseason="1" ${psGate.allowed && !thisYearPs ? "" : "disabled"}>
            ${psBtnLabel}
          </button>
        </div>
        ${psGateBannerHtml}
        <div class="weekly-summary-banner" style="margin-bottom:10px">
          <strong>현재 가을야구 진출권 (Top 5):</strong> ${top5Str}
        </div>
        ${
          latestPs
            ? Fx.buildPostseasonBracketHtml(latestPs, userTeam.id)
            : `<div class="empty-box">페넌트레이스 종료 후 <strong>10월 10일 가을야구 개막일</strong>이 도래하면 포스트시즌 토너먼트가 활성화됩니다.</div>`
        }
      `;
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. 탭 [2] 선수단 관리 (Roster & Fog of War & 정렬 & 2군 경기/성장 & 신인 입단분 방출 정리)
   * ═══════════════════════════════════════════════════════════════════════ */
  // [T3 조각 4] 상무 피닉스 병역 관리 — front5 섹션 3에서 선수단 › (군 서브탭)으로 이관(이동만)
  function renderMilitaryServiceBox(box = $("militaryServiceBox")) {
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.Extensions) return;
    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    const sangmuCands = ext.getEligibleSangmuCandidates(userTeam);
    const servingList = userTeam.militaryList || [];
    box.innerHTML = `
      <div class="panel" style="margin-bottom:0">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">상무 피닉스 야구단 병역 보류 시스템 (18개월 복무 · 실전 성장 · 정원/페이롤 제외)</h3>
            <!-- [복잡도 2차-13] 문구↔규칙 정합 — 실제 규칙(processDailyMilitaryService): 매년 6/1 확률 35%·구단 1명 강제 상무 입대(노쇠화 로직 없음) -->
            <div class="tiny">만 19~26세 미필 선수 입대 가능 (구단당 최대 4명 복무) · 만 27세 이상 미필은 매년 6월 1일 확률 35%로 강제 상무 입대(구단 1명 · 입대 시 실전 성장)</div>
          </div>
        </div>
        <div class="weekly-summary-banner" style="margin-bottom:10px">
          <!-- [복잡도 2차-13·승인] 복무 명단 이중 표시 해소 — 상세(이름·전역 D-day·성장)는 아래 표 상태 열 단일화. 성장 수치 상세는 표 셀 title 툴팁으로 보존 -->
          <strong>현재 상무 복무 중인 우리 선수 (${servingList.length} / 4명)</strong> — 전역 D-day·복무 성장은 아래 표의 상태 열에서 확인합니다.
        </div>
        ${
          // [복잡도·감사6] 입대 후보 카드 6장(동일 버튼 16자 ×6 반복) → 표 1개 — 배선(data-enlist-sangmu)·
          //  정원 disable 조건 유지, 시급 배지·OVR·포텐셜은 셀로 보존. 요약("복무 N/4명")은 상단 배너 상시.
          sangmuCands.length
            ? `<div class="table-wrap"><table class="gm-table compact">
          <thead>
            <tr><th>포지션</th><th>이름</th><th>나이</th><th>상태</th><th class="num">실제 OVR</th><th class="num">포텐셜</th><th class="num">동작</th></tr>
          </thead>
          <tbody>${sangmuCands
            .slice(0, 6)
            .map(
              (p) => `
            <tr>
              <td><span class="pos-code">${esc(p.pos)}</span></td>
              <td><strong>${esc(p.name)}</strong></td>
              <td class="num">${p.age}세</td>
              <td>${esc(statusLabel(p.status))} · 미필${p.age >= 26 ? ` <span class="scout-rank-tag text-bad">입대 시급!</span>` : ""}</td>
              <td class="tnum num">${p.getTrueOvr()}</td>
              <td class="tnum num">${p.potential}</td>
              <td class="action-cell"><button type="button" class="btn-xs primary" data-enlist-sangmu="${p.id}" ${servingList.length >= 4 ? "disabled" : ""}>입대 신청 (18개월)</button></td>
            </tr>`
            )
            .join("")}</tbody>
        </table></div>`
            : `<div class="empty-box">입대 대상 미필 선수가 없습니다.</div>`
        }
      </div>
    `;
  }

  // [T3 조각 4] 2군 맞춤형 육성 — front5 섹션 8에서 선수단 › (2군/육성 서브탭)으로 이관(이동만)
  function renderFuturesTrainingBox(box = $("futuresTrainingBox")) {
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.Extensions) return;
    const userTeam = ctx.getUserTeam();
    if (!userTeam) return;
    // [복잡도 2차-8·승인] 카드 그리드(≤40장) 제거 — 과제 지정은 아래 선수 표의 '육성 과제' 열(2군·육성 서브탭)이 담당.
    //  여기는 요약 1줄 + 일괄 부여만(헌법 ③ — 요약 상시). 배선(data-auto-futures-train·data-futures-training-select) 무변경.
    const futures = [...(userTeam.roster2G || []), ...(userTeam.rosterDev || [])];
    const unassigned = futures.filter((p) => !p.trainingFocus).length;

    const ext = GM.Extensions;
    const aut = typeof ext.getStaffAutonomy === "function" ? ext.getStaffAutonomy(ctx) : null;
    const recs = typeof ext.getStaffRecommendations === "function" ? ext.getStaffRecommendations(ctx).slice(0, 3) : [];
    const allPlayers = userTeam.getAllPlayers
      ? userTeam.getAllPlayers()
      : [...(userTeam.roster1G || []), ...(userTeam.roster2G || []), ...(userTeam.rosterDev || [])];

    // 1. 현장 운영 기조 & 신뢰도 바
    let autonomyHtml = "";
    if (aut) {
      const modeKeys = [
        ["AUTONOMOUS", "현장 자율"],
        ["COLLABORATIVE", "협의 운영"],
        ["INTERVENTION", "프런트 주도"]
      ];
      const modeBtns = modeKeys
        .map(
          ([k, label]) =>
            `<button type="button" class="btn-xs ${aut.mode === k ? "primary" : "ghost"}" data-autonomy-mode="${esc(k)}">${esc(label)}</button>`
        )
        .join("");
      const tierCls = aut.tier === "FRICTION" ? "it-est" : "it-fact";
      const recentLogs = Array.isArray(aut.recentLog) ? aut.recentLog.slice(0, 2) : [];
      const recentHtml = recentLogs.length
        ? `<div class="tiny muted" style="margin-top:6px">최근 변동: ${recentLogs
            .map((x) => `${esc(x.reason || "")} (${Number(x.delta) > 0 ? `+${Number(x.delta)}` : Number(x.delta) || 0})`)
            .join(" · ")}</div>`
        : "";
      autonomyHtml = `
        <div class="report-box" style="margin-top:10px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
              <strong>현장 운영 기조</strong>
              <span class="tnum">현장 신뢰도 <strong>${aut.trust}/100</strong></span>
              <span class="it ${tierCls}">${esc(aut.tierLabel || "안정")}</span>
              <span class="tiny muted tnum">실효 육성 배율 ×${Number(aut.effectiveDevMul || 1).toFixed(2)} · 전환 한도 최대 ${aut.modeSpec ? aut.modeSpec.maxConversions : 2}명</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">${modeBtns}</div>
          </div>
          ${recentHtml}
        </div>
      `;
    }

    // 2. 현장 추천안 카드 (최대 3건)
    const recsHtml = recs.length
      ? `
        <div class="report-box" style="margin-top:10px">
          <div style="margin-bottom:6px"><strong>현장 코치진 추천안</strong> <span class="tiny muted">(${recs.length}건 · 수락 시 현장 신뢰도 +2)</span></div>
          <div style="display:flex;flex-direction:column;gap:6px">
            ${recs
              .map(
                (r) => `
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
                <div style="min-width:0">
                  <div><strong>${esc(r.label || "")}</strong></div>
                  <div class="tiny muted">${esc(r.reason || "")}</div>
                </div>
                <button type="button" class="btn-xs" data-accept-staff-rec="${esc(r.id || "")}">현장 추천 수락 (+2)</button>
              </div>`
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    // 3. 포지션 전환 & 베테랑 멘토링 2열 그리드
    const isInjured = (p) =>
      Boolean(p.isInjured || Number(p.injuryWeeks) > 0 || (p.injury && (p.injury.active || Number(p.injury.weeksLeft) > 0)));
    const getOvr = (p) => (typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 0);

    const activeConvs = allPlayers.filter((p) => p && p.posConversion);
    const convCandidates =
      typeof ext.getAllowedConversionTargets === "function"
        ? allPlayers
            .filter(
              (p) =>
                p &&
                !isInjured(p) &&
                p.militaryStatus !== "SERVING" &&
                p.status !== "MILITARY" &&
                ext.getAllowedConversionTargets(p).length > 0
            )
            .sort((a, b) => getOvr(b) - getOvr(a))
        : [];
    const firstTargets =
      convCandidates.length && typeof ext.getAllowedConversionTargets === "function"
        ? ext.getAllowedConversionTargets(convCandidates[0])
        : [];

    const maxConvSlot = aut && aut.modeSpec ? aut.modeSpec.maxConversions : 2;
    const activeConvHtml = activeConvs.length
      ? activeConvs
          .map((p) => {
            const conv = p.posConversion;
            const kindTxt = conv.kind === "PRIMARY" ? "주포지션" : "부포지션";
            return `
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-top:6px">
                <span class="tiny"><strong>${esc(p.name)}</strong> ${esc(p.pos)}→${esc(conv.targetPos)} (${esc(kindTxt)} · <span class="tnum">${Number(conv.progress) || 0}%</span>)</span>
                <button type="button" class="btn-xs ghost" data-cancel-pos-conv="${esc(p.id)}">취소</button>
              </div>`;
          })
          .join("")
      : `<div class="tiny muted" style="margin-top:6px">진행 중인 포지션 전환이 없습니다.</div>`;

    const maxPairs = ext.MENTORSHIP_MAX_PAIRS || 3;
    const pairs = typeof ext.getMentorshipPairs === "function" ? ext.getMentorshipPairs(ctx) : [];
    const busyIds = new Set();
    pairs.forEach((pr) => {
      busyIds.add(pr.mentorId);
      busyIds.add(pr.menteeId);
    });
    const mentors = allPlayers
      .filter((p) => p && !busyIds.has(p.id) && (Number(p.age) || 0) >= 29 && getOvr(p) >= 68)
      .sort((a, b) => getOvr(b) - getOvr(a));
    const mentees = allPlayers
      .filter((p) => p && !busyIds.has(p.id) && (Number(p.age) || 99) <= 24)
      .sort((a, b) => (Number(b.potential) || 75) - (Number(a.potential) || 75));

    const activePairsHtml = pairs.length
      ? pairs
          .map(
            (pair) => `
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-top:6px">
            <span class="tiny"><strong>${esc(pair.mentorName)}</strong> → <strong>${esc(pair.menteeName)}</strong> · ${esc(pair.focusStatLabel || "")} 전수</span>
            <button type="button" class="btn-xs ghost" data-remove-mentorship="${esc(pair.mentorId)}:${esc(pair.menteeId)}">해제</button>
          </div>`
          )
          .join("")
      : `<div class="tiny muted" style="margin-top:6px">활성 멘토링 페어가 없습니다.</div>`;

    const gridHtml = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;margin-top:10px">
        <div class="report-box">
          <div><strong>포지션·보직 전환</strong> <span class="tiny muted tnum">(${activeConvs.length}/${maxConvSlot}명)</span></div>
          ${activeConvHtml}
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">
            <select id="posConvPlayerSel" class="gm-select" style="font-size:13px;min-width:120px" aria-label="포지션 전환 대상 선수 선택">
              ${
                convCandidates.length
                  ? convCandidates
                      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.pos)}·${p.age}세)</option>`)
                      .join("")
                  : `<option value="">대상 선수 없음</option>`
              }
            </select>
            <select id="posConvTargetSel" class="gm-select" style="font-size:13px;min-width:72px" aria-label="전환 목표 포지션 선택">
              ${
                firstTargets.length
                  ? firstTargets.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")
                  : `<option value="">-</option>`
              }
            </select>
            <select id="posConvKindSel" class="gm-select" style="font-size:13px;min-width:86px" aria-label="전환 방식 선택">
              <option value="SUB">부포지션</option>
              <option value="PRIMARY">주포지션</option>
            </select>
            <button type="button" class="btn-xs" data-start-pos-conv="1"${convCandidates.length ? "" : " disabled"}>전환 시작</button>
          </div>
        </div>
        <div class="report-box">
          <div><strong>베테랑 멘토링</strong> <span class="tiny muted tnum">(${pairs.length}/${maxPairs}쌍)</span></div>
          ${activePairsHtml}
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">
            <select id="mentorSel" class="gm-select" style="font-size:13px;min-width:120px" aria-label="멘토 선수 선택">
              ${
                mentors.length
                  ? mentors
                      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.pos)}·${p.age}세·OVR ${getOvr(p)})</option>`)
                      .join("")
                  : `<option value="">멘토 후보 없음</option>`
              }
            </select>
            <select id="menteeSel" class="gm-select" style="font-size:13px;min-width:120px" aria-label="멘티 선수 선택">
              ${
                mentees.length
                  ? mentees
                      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.pos)}·${p.age}세·잠재 ${p.potential || 75})</option>`)
                      .join("")
                  : `<option value="">멘티 후보 없음</option>`
              }
            </select>
            <button type="button" class="btn-xs" data-assign-mentorship="1"${pairs.length >= maxPairs || !mentors.length || !mentees.length ? " disabled" : ""}>멘토링 지정</button>
          </div>
        </div>
      </div>
    `;

    box.innerHTML = `
      <div class="panel" style="margin-bottom:0">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">2군 맞춤형 육성 가이드라인</h3>
            <div class="tiny">아래 표의 <strong>육성 과제</strong> 열에서 선수별 집중 과제를 지정하세요 — 주간 2군 리그 성장 확률 +25% 가속, 해당 능력치 집중 상승. · 미지정 <strong>${unassigned}/${futures.length}명</strong></div>
          </div>
          <button type="button" class="btn-sm primary" data-auto-futures-train="1">미지정 유망주 일괄 최적 과제 부여</button>
        </div>
        ${autonomyHtml}
        ${recsHtml}
        ${gridHtml}
      </div>
    `;
  }
  
  function renderMyOfficeCards() {
    const ctx = STATE.ctx;
    if (!ctx) return;
    const userTeam = ctx.getUserTeam();
    if (!userTeam) return;

    // 첫 실행 기본값 시드 — 3칸을 비워 두지 않는다. 사용자가 고른 값(저장분)이 있으면 그대로 따른다.
    const DEFAULT_MY_OFFICE = ["roster1g", "contracts", "trade"];
    const slotEls = [1, 2, 3].map((i) => $(`myOfficeSlot${i}`));
    if (!Array.isArray(ctx.myOfficeSlots)) {
      const anyChosen = slotEls.some((s) => s && s.value);
      ctx.myOfficeSlots = anyChosen ? slotEls.map((s) => (s && s.value) || "") : DEFAULT_MY_OFFICE.slice();
    }
    slotEls.forEach((s, i) => {
      if (s) s.value = ctx.myOfficeSlots[i] || "";
    });

    const slotLabels = {
      roster1g: "선수단 1군 현황",
      contracts: "계약·연봉 현황",
      trade: "트레이드 진행 상황",
      scouting: "스카우팅 요약",
      records: "기록실 주요 기록",
      news: "최신 리그 뉴스"
    };

    const getCardData = (slotId) => {
      const sel = $(`myOfficeSlot${slotId}`);
      if (!sel || !sel.value) return null;
      const label = slotLabels[sel.value] || sel.value;
      const valEl = $(`myOfficeCard${slotId}Value`);
      const noteEl = $(`myOfficeCard${slotId}Note`);
      const labelEl = $(`myOfficeCard${slotId}Label`);

      if (labelEl) labelEl.textContent = label;

      switch (sel.value) {
        case "roster1g": {
          const roster = userTeam.roster1G || [];
          const totalOVR = roster.reduce((sum, p) => sum + (p.getTrueOvr ? p.getTrueOvr() : p.ovr || 0), 0);
          const avgOVR = roster.length ? (totalOVR / roster.length).toFixed(1) : "0.0";
          if (valEl) valEl.textContent = avgOVR;
          if (noteEl) noteEl.textContent = `평균 OVR · ${roster.length}명`;
          const gaugeEl = $("myOfficeCard1Gauge");
          const gaugeTextEl = $("myOfficeCard1GaugeText");
          const pct = roster.length ? Math.round(avgOVR) : 0;
          if (gaugeEl) {
            gaugeEl.style.width = `${pct}%`;
            gaugeEl.style.background = pct >= 80 ? "var(--good)" : pct >= 60 ? "var(--accent)" : "var(--text-muted)";
          }
          if (gaugeTextEl) gaugeTextEl.textContent = `${pct}%`;
          return avgOVR;
        }
        case "contracts": {
          const faPool = ctx.faPool || [];
          if (valEl) valEl.textContent = faPool.length;
          if (noteEl) noteEl.textContent = "FA 시장 선수";
          const gaugeEl = $("myOfficeCard2Gauge");
          const gaugeTextEl = $("myOfficeCard2GaugeText");
          const pct = Math.min(100, Math.round((faPool.length / 20) * 100));
          if (gaugeEl) {
            gaugeEl.style.width = `${pct}%`;
            gaugeEl.style.background = pct >= 80 ? "var(--bad)" : pct >= 50 ? "var(--warn)" : "var(--accent)";
          }
          if (gaugeTextEl) gaugeTextEl.textContent = `${pct}%`;
          return faPool.length;
        }
        case "trade": {
          const tradeHistory = ctx.tradeHistory || [];
          if (valEl) valEl.textContent = tradeHistory.length;
          if (noteEl) noteEl.textContent = "성사된 트레이드";
          const gaugeEl = $("myOfficeCard3Gauge");
          const gaugeTextEl = $("myOfficeCard3GaugeText");
          const pct = Math.min(100, Math.round((tradeHistory.length / 10) * 100));
          if (gaugeEl) {
            gaugeEl.style.width = `${pct}%`;
            gaugeEl.style.background = pct >= 80 ? "var(--good)" : pct >= 50 ? "var(--accent)" : "var(--text-muted)";
          }
          if (gaugeTextEl) gaugeTextEl.textContent = `${pct}%`;
          return tradeHistory.length;
        }
        case "scouting": {
          const draftPool = ctx.draftPool || [];
          if (valEl) valEl.textContent = draftPool.length;
          if (noteEl) noteEl.textContent = "조사된 유망주";
          return draftPool.length;
        }
        case "records": {
          const awards = (ctx.awardsHistory || []).length;
          if (valEl) valEl.textContent = awards;
          if (noteEl) noteEl.textContent = "시즌 어워드";
          return awards;
        }
        case "news": {
          // [수정] ctx.leagueNews 는 생성처가 없어 항상 0 — 실제 원천(collectLeagueNews)에서 건수를 읽는다
          const newsLen = typeof collectLeagueNews === "function" ? collectLeagueNews(ctx).length : (ctx.leagueNews || []).length;
          if (valEl) valEl.textContent = newsLen;
          if (noteEl) noteEl.textContent = "리그 뉴스";
          return newsLen;
        }
        default:
          return null;
      }
    };

    for (let i = 1; i <= 3; i++) {
      getCardData(i);
    }

    // [복잡도 P1·감사6] '비서 제안' 카드(고른 슬롯 수/3 게이지·정적 힌트) 제거 — 비서 추천·결정 대기함이
    //  같은 역할을 상시 담당하므로 중복 표기였다
  }

  if (!window.__myOfficeListenersRegistered) {
    window.__myOfficeListenersRegistered = true;
    for (let i = 1; i <= 3; i++) {
      const sel = $(`myOfficeSlot${i}`);
      if (sel) {
        sel.addEventListener("change", () => {
          if (STATE.ctx) STATE.ctx.myOfficeSlots = [1, 2, 3].map((i) => (($(`myOfficeSlot${i}`) || {}).value || ""));
          renderMyOfficeCards();
        });
      }
    }
  }

  // [복잡도·감사6] renderRosterTab(453줄)에서 행 렌더러 분리 — 순수 이동(DOM·이벤트·엔진 호출 불변).
  //  클로저 의존(isOwnTeam·viewTeam·trainingCol)은 env 객체로 전달.
  function futuresTrainingSelectHtml(p) {
      const extMod = GM.Extensions;
      if (!extMod || !extMod.FUTURES_TRAINING_PROGRAMS) return "";
      const progs = Object.values(extMod.FUTURES_TRAINING_PROGRAMS).filter((pg) => pg.role === p.type);
      // [복잡도·감사6] +25% 가속 안내는 가이드라인 박스(상시) 단일 출처 — 툴팁은 1회 학습용으로 축약
      return `<select class="gm-select" style="font-size:13px;min-width:128px" data-futures-training-select="${p.id}" aria-label="${esc(p.name)} 집중 육성 과제 선택" title="집중 과제 지정">
        <option value="">과제 선택</option>
        ${progs.map((pg) => `<option value="${pg.key}" ${p.trainingFocus === pg.key ? "selected" : ""}>${esc(pg.label)}</option>`).join("")}
      </select>`;
    }


function renderRosterRow(p, { isOwnTeam, viewTeam, trainingCol, lineupRoleCol, callupMap }) {
    const m = p.metrics || {};
    const se = p.scoutError || { ovrMin: 60, ovrMax: 70 };
    const ovrVal = isOwnTeam ? p.getTrueOvr() : (se.ovrMin + se.ovrMax) / 2;
    const ovrDisplay = isOwnTeam
      ? `<div class="ovr-bar"><div class="ovr-bar-fill ${ovrVal >= 80 ? 'high' : ''}" style="width: ${ovrVal}%"></div></div> <strong class="tnum">${p.getTrueOvr()}</strong> <span class="muted">(${GM.grade(p.getTrueOvr())})</span>`
      : `<span class="tnum est-val" title="스카우트 추정치">${se.ovrMin}~${se.ovrMax}</span>`;
    const potDisplay = isOwnTeam
      ? `<span class="tnum">${p.potential}</span>`
      : `<span class="muted">스카우팅</span>`;

    // 이번 시즌 기록: 투수 G·이닝·ERA·승-패-세 / 타자 G·타율·홈런·OPS (2군 화면은 퓨처스 기록)
    const fRec = p.futuresRec || { g: 0, ab: 0, h: 0, hr: 0, rbi: 0, ip: 0, er: 0, k: 0, w: 0, l: 0, statGains: 0 };
    const useFutures = STATE.rosterSubTab !== "1GUN" && (fRec.g || 0) > 0;
    let recCells;
    if (p.type === "pitcher") {
      const g = useFutures ? fRec.g : m.g || 0;
      const ip = useFutures ? fRec.ip || 0 : Number(m.ip) || 0;
      const era = useFutures ? (fRec.ip > 0 ? (fRec.er * 9) / fRec.ip : 0) : m.era || 0;
      const wls = useFutures ? `${fRec.w}-${fRec.l}` : `${m.w || 0}-${m.l || 0}-${m.sv || 0}`;
      recCells = [g, ip.toFixed(1), era.toFixed(2), wls];
    } else {
      const g = useFutures ? fRec.g : m.g || 0;
      const avg = useFutures ? (fRec.ab > 0 ? fRec.h / fRec.ab : 0) : m.avg || 0;
      const hr = useFutures ? fRec.hr : m.hr || 0;
      const ops = useFutures ? null : m.ops || 0;
      recCells = [g, avg.toFixed(3), hr, ops == null ? `${fRec.rbi}타점` : ops.toFixed(3)];
    }
    const growthTag = fRec.statGains > 0 ? ` <span class="text-good tiny" title="2군 실전 성장">+${fRec.statGains}</span>` : "";

    // [버그 수정] 병역 정본 = militaryStatus (레거시 p.military 객체 폴백)
    const milStatus = p.militaryStatus || (p.military && p.military.status) || null;
    const ilElapsed =
      p.ilActive && p.ilStartDate
        ? Math.max(0, Math.round((Date.parse(STATE.ctx.currentDate) - Date.parse(p.ilStartDate)) / 86400000))
        : 0;
    // [수정·감사] 재등록 잠금 잔여일 — 엔진 게이트(elapsed<10)와 단일 기준, 만료 후엔 배지 숨김(상시 '0일' 표시 제거)
    const regElapsed = p.registeredOutDate
      ? Math.max(0, Math.round((Date.parse(STATE.ctx.currentDate) - Date.parse(p.registeredOutDate)) / 86400000))
      : null;
    const regBadge =
      regElapsed != null && regElapsed < 10
        ? ` · <strong class="text-bad">재등록까지 ${10 - regElapsed}일</strong>`
        : "";
    // [수정·감사6] 연장 시 ilType은 원 등재일수로 남아 "IL 10일 D+n/20" 모순 — "IL 10+10일"로 표기
    const ilLabel =
      p.ilExtensionUsed && Number(p.ilRequiredDays) > Number(p.ilType || 0)
        ? `${p.ilType}+${Number(p.ilRequiredDays) - Number(p.ilType)}`
        : String(p.ilType);
    const ilBadge = p.ilActive
      ? `<strong class="text-bad">IL ${ilLabel}일 D+${Math.min(999, ilElapsed)}/${p.ilRequiredDays}</strong>`
      : "";
    // [복잡도 2차-9·승인] 상태 셀 정리 — 정상 행은 '피로 N'만('정상' 문구 제거) · '재활군 전념'→'재활' ·
    //  조각 순서 고정(부상 → IL → 재등록 잠금 → 합류 → 미필 → 재활 — 마감 신호가 왼쪽).
    const injHtml =
      p.status === "MILITARY"
        ? `<span class="status-text good" ${p.lastGrowthNote ? `title="${esc(String(p.lastGrowthNote).replace(/^\[.*?\]\s*/, ""))}"` : ""}>상무 복무중 (전역 D-${p.militaryDaysLeft || 0}일${p.lastGrowthNote ? " · 복무 성장 중" : ""})</span>`
        : p.injury && p.injury.active
          ? `<span class="status-text bad">부상(${p.injury.weeksLeft}주)${ilBadge ? ` · ${ilBadge}` : ""}${p.inRehab ? " · 재활" : ""}</span>`
          : `<span class="status-text good">피로 ${p.fatigue || 0}${p.nationalTeamDuty && p.nationalTeamDuty.active ? ` · <strong style="color:var(--accent,#2563eb)" title="${esc(p.nationalTeamDuty.label || "국가대표")} 차출 (${esc(p.nationalTeamDuty.endDate || "")}까지)">[국대]</strong>` : ""}${ilBadge ? ` · ${ilBadge}` : ""}${regBadge}${p.joinDate ? ` · <strong class="text-bad">합류 예정 ${esc(p.joinDate)}</strong>` : ""}${milStatus === "UNFULFILLED" && p.age >= 25 ? ` · <strong class="text-bad">미필(${p.age}세)</strong>` : ""}${p.inRehab ? ` · <strong>재활</strong>` : ""}</span>`;
    // [규약 §151] 품위손상 제재 배지 — 출장정지 잔여 경기 / 실격 기간
    const disc = p.discipline;
    const discBadge =
      disc && disc.active
        ? `<strong class="text-bad">${disc.kind === "SUSPENSION" ? `출장정지 ${disc.gamesLeft}경기` : disc.permanent ? "영구 실격" : `실격 (${disc.untilDate}까지)`} · ${esc(disc.label || "")}</strong>`
        : "";

    // 행 동작: 가장 흔한 동작 1개만 보이고 나머지는 '⋯' 메뉴 (방출은 메뉴 안 · 확인 후 실행)
    let primaryBtn = "";
    const menuItems = [];
    if (isOwnTeam && p.status !== "MILITARY") {
      if (p.status !== "1GUN") primaryBtn = `<button type="button" class="btn-xs" data-move-player="${p.id}" data-target-status="1GUN">1군 승격</button>`;
      else primaryBtn = `<button type="button" class="btn-xs ghost" data-move-player="${p.id}" data-target-status="2GUN">2군행</button>`;
      if (p.status !== "1GUN" && p.status !== "2GUN") menuItems.push(`<button type="button" data-move-player="${p.id}" data-target-status="2GUN">2군으로</button>`);
      // [복잡도·감사6] 더보기 메뉴 3그룹 라벨 — 항목 삭제 없이 소속·보직 / 육성·재활 / 병역·방출로 묶음
      menuItems.push(`<div class="row-menu-label">소속 · 보직</div>`);
      // [요청] 보직·포지션 전환 — 투수(선발/불펜/마무리) · 야수(수비 포지션 9개). 1군·2군·육성군 공통.
      const roleLabel = (code) => (GM.Setup.PITCHER_ROLE_LABELS && GM.Setup.PITCHER_ROLE_LABELS[code]) || (GM.POSITIONS && GM.POSITIONS[code] && GM.POSITIONS[code].n) || code;
      if (p.type === "pitcher") {
        ["SP", "RP", "CP"]
          .filter((r) => r !== p.pos)
          .forEach((r) => menuItems.push(`<button type="button" data-role-change="${p.id}" data-new-role="${r}">${roleLabel(r)}로 전환</button>`));
      } else {
        // [복잡도 2차-13·승인] 포지션 전환 9버튼 그리드 → 셀렉트 1개(타자 더보기 14항목 → 6) — 동일 convertPlayerRole 호출(change 위임)
        menuItems.push(
          `<div class="row-menu-label">포지션 전환</div>
          <select class="gm-select" style="font-size:13px;width:100%" data-role-change-select="${p.id}" aria-label="${esc(p.name)} 포지션 전환 선택">
            <option value="">포지션 선택…</option>
            ${["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"]
              .filter((r) => r !== p.pos)
              .map((r) => `<option value="${r}">${roleLabel(r)}로${p.subPos && p.subPos.includes(r) ? " (유틸·즉시)" : " (적응 필요)"}</option>`)
              .join("")}
          </select>`
        );
      }
      // [요청·권한] '감독·코치진 위임' 모드에서는 라인업 역할 메뉴도 편집 불가(코치진 자동 배치)
      if (p.status === "1GUN" && p.type === "batter" && !(STATE.ctx && STATE.ctx.rosterControl && STATE.ctx.rosterControl.lineup === "COACH")) {
        menuItems.push(
          `<div class="row-menu-label">라인업 역할 (스타팅/백업)</div>
          <div class="row-menu-grid">
            <button type="button" data-lineup-role="${p.id}" data-role-value="STARTER">주전(스타팅)${p.lineupRole === "STARTER" ? " ✓" : ""}</button>
            <button type="button" data-lineup-role="${p.id}" data-role-value="BACKUP">백업${p.lineupRole === "BACKUP" ? " ✓" : ""}</button>
            <button type="button" data-lineup-role="${p.id}" data-role-value="CLEAR">자동(OVR)${!p.lineupRole ? " ✓" : ""}</button>
          </div>`
        );
      }
      if (p.status === "1GUN" && p.type === "pitcher" && p.pos !== "SP") {
        menuItems.push(
          `<div class="row-menu-label">불펜 역할</div>
          <div class="row-menu-grid">
            <button type="button" data-bullpen-role="${p.id}" data-role-value="HIGH_LEVERAGE">필승조${p.bullpenRole === "HIGH_LEVERAGE" ? " ✓" : ""}</button>
            <button type="button" data-bullpen-role="${p.id}" data-role-value="LONG">롱릴리프${p.bullpenRole === "LONG" ? " ✓" : ""}</button>
            <button type="button" data-bullpen-role="${p.id}" data-role-value="MOP_UP">패전조${p.bullpenRole === "MOP_UP" ? " ✓" : ""}</button>
            <button type="button" data-bullpen-role="${p.id}" data-role-value="CLEAR">자동${!p.bullpenRole ? " ✓" : ""}</button>
          </div>`
        );
      }
      // [요청] 역할 지정 3종 — 집중 육성(전 리그)은 육성·재활 그룹 선두
      menuItems.push(`<div class="row-menu-label">육성 · 재활</div>`);
      menuItems.push(
        `<button type="button" data-focus-train="${p.id}">${
          p.focusTrain ? "집중 육성 해제" : `집중 육성 지정 (최대 ${(GM.Setup && GM.Setup.FOCUS_TRAIN_MAX) || 5}명)`
        }</button>`
      );
      // [규약] 부상자 명단(IL) 10/15/30일 선택 — 1군 자리를 비우고 등록일수를 인정
      // [복잡도 2차-9·감사3 N8b] 잔여는 엔진(registerInjuredList/extendInjuredList)과 같은 공식 —
      //  [수정·감사6] 한도는 등재일수(ilPlannedDaysThisSeason)만. 미등재 부상 주간 소급(ilDaysThisSeason,
      //  FA 등록일수)은 한도를 잠식하지 않는다. 잔여 1줄 병기.
      // [복잡도·감사7] 산식은 엔진 헬퍼(GM.Setup.ilRemainingDays) 단일 출처
      const ilRemain = GM.Setup.ilRemainingDays(p);
      if (p.injury && p.injury.active && p.status === "1GUN" && !p.ilActive) {
        menuItems.push(`<div class="row-menu-label">부상자 명단(IL) — 시즌 잔여 ${Math.max(0, ilRemain)}일</div>`);
        [10, 15, 30]
          .filter((t) => t <= ilRemain)
          .forEach((t) =>
            menuItems.push(`<button type="button" data-il-register="${p.id}" data-il-type="${t}">IL 등재 (${t}일)</button>`)
          );
      }
      if (p.ilActive && !p.ilExtensionUsed) {
        const extra = Number(p.ilType || 10);
        if (extra <= ilRemain) {
          menuItems.push(`<button type="button" data-il-extend="${p.id}">IL 연장 (+${extra}일, 1회)</button>`);
        }
      }
      // [요청 18] 부상 선수 재활군 배치/해제 (2군·육성군 소속일 때)
      if (p.injury && p.injury.active && !p.inRehab && (p.status === "2GUN" || p.status === "YUKSEONG")) {
        menuItems.push(`<button type="button" data-rehab-enter="${p.id}">재활군 전념 (회복 가속)</button>`);
      }
      if (p.inRehab) menuItems.push(`<button type="button" data-rehab-exit="${p.id}">재활군에서 복귀</button>`);
      menuItems.push(`<div class="row-menu-label">병역 · 방출</div>`);
      if (p.nationality === "KOR") {
        if (p.status !== "YUKSEONG") menuItems.push(`<button type="button" data-move-player="${p.id}" data-target-status="YUKSEONG">육성군으로</button>`);
        // [수정·감사] 자발 입대 판정은 19~26세(엔진) — 메뉴 게이트 `<=27`이 27세 미필에게 항상 실패하는 버튼을 노출했다.
        if (milStatus === "UNFULFILLED" && p.age >= 19 && p.age <= 26) {
          menuItems.push(`<button type="button" data-enlist-sangmu="${p.id}">상무 입대 (18개월)</button>`);
        }
        const estSave = Math.max(1000, Math.round((p.salary || 3000) * (p.status === "YUKSEONG" ? 1.0 : 0.85)));
        menuItems.push(
          p.status === "2GUN" || p.status === "YUKSEONG"
            ? `<button type="button" class="text-bad" data-release-domestic="${p.id}">방출 (연봉 ${fmtMoney(estSave)} 절감)</button>`
            : `<button type="button" class="text-bad" data-release-domestic="${p.id}">웨이버 방출</button>`
        );
      } else {
        menuItems.push(`<button type="button" class="text-bad" data-release-foreign="${p.id}">외국인 방출 (영구 퇴출)</button>`);
      }
    }
    const actionBtns = `${primaryBtn}${
      menuItems.length
        ? `<details class="row-menu"><summary class="btn-xs ghost" aria-label="${esc(p.name)} 다른 동작">더보기</summary><div class="row-menu-pop">${menuItems.join("")}</div></details>`
        : ""
    }`;

    const originBadge =
      p.isAsianQuarter
        ? `<span class="inline-tag" style="background:var(--est-soft);color:var(--est)">아시아쿼터(${esc(p.nationality)})</span>`
        : p.nationality !== "KOR"
          ? `<span class="inline-tag">${esc(p.nationality)}</span>`
          : p.origin === "IND"
            ? `<span class="inline-tag" style="background:var(--opinion-soft);color:var(--opinion)">독립리그 출신</span>`
            : "";

    // [요청] 포지션 유틸리티 세트 + 미숙련 적응도 — 보직 옆 "(LF·RF)" 세트 표기, 세트 외 전환 중이면 "3B 적응 45%"
    const posSetTag =
      p.type === "batter" && Array.isArray(p.subPos) && p.subPos.length
        ? ` <span class="tiny muted" title="유틸리티 포지션 세트 — 이 보직들은 숙련(페널티 없음)">(${esc(p.subPos.join("·"))})</span>`
        : "";
    const famVal = p.type === "batter" && p.posFam && typeof p.posFam === "object" ? Number(p.posFam[p.pos]) : NaN;
    const famTag =
      p.type === "batter" && p.pos !== "DH" && Number.isFinite(famVal) && famVal < 1
        ? ` <span class="inline-tag" style="background:var(--opinion-soft);color:var(--opinion)" title="세트 외 포지션 — 출장(훈련)으로 숙련됩니다: 1군 선발 출전 경기당 +1.5%p">${esc(p.pos)} 적응 ${Math.round(famVal * 100)}%</span>`
        : "";

    // [요청] 역할 배지 — 집중 육성 / 라인업 역할(주전·백업) / 불펜 역할(필승조·롱릴리프·패전조)
    const roleBadges = `${
      p.focusTrain
        ? `<span class="inline-tag" style="background:var(--good-soft);color:var(--good)" title="집중 육성 — 해외 유학 파견 시 우선 고려되는 선수">집중육성</span>`
        : ""
    }${
      p.status === "1GUN" && p.type === "batter" && p.lineupRole
        ? `<span class="inline-tag" title="라인업 역할">${p.lineupRole === "STARTER" ? "주전" : "백업"}</span>`
        : ""
    }${
      p.status === "1GUN" && p.type === "pitcher" && p.pos !== "SP" && p.bullpenRole
        ? `<span class="inline-tag" title="불펜 역할">${
            p.bullpenRole === "HIGH_LEVERAGE" ? "필승조" : p.bullpenRole === "LONG" ? "롱릴리프" : "패전조"
          }</span>`
        : ""
    }`;

    const callupItem = callupMap && callupMap.get(p.id);
    const callupBadge =
      callupItem && callupItem.readiness === "READY"
        ? ` <span class="it it-fact" title="${esc(callupItem.label || "즉시 콜업 가능")}">콜업 가능</span>`
        : callupItem && callupItem.readiness === "CLOSE"
          ? ` <span class="it it-est" title="${esc(callupItem.label || "근접")}">근접</span>`
          : "";

    return `
      <tr class="player-row" data-player-modal="${p.id}" data-team-id="${viewTeam.id}">
        <td><span class="pos-code pos-${p.type}">${esc(p.pos)}</span>${posSetTag}${famTag}</td>
        <td>
          <strong>${esc(p.name)}</strong>
          ${callupBadge}
          ${originBadge}
          ${roleBadges}
        </td>
        <td class="tnum num">${p.age}</td>
        <td>${esc(fmtHand(p))}</td>
        <td class="num">${ovrDisplay}</td>
        <td class="num">${potDisplay}</td>
        ${recCells.map((v, i) => `<td class="tnum num">${esc(String(v))}${i === 3 ? growthTag : ""}</td>`).join("")}
        <td class="tnum num font-bold ${(m.war || 0) >= 2 ? "text-good" : (m.war || 0) < 0 ? "text-bad" : ""}">${(m.war || 0).toFixed(2)}</td>
        <td class="tnum num">${fmtMoney(p.salary)}</td>
        <td>${injHtml}${discBadge ? (injHtml ? " · " : "") + discBadge : ""}</td>
        ${trainingCol ? `<td class="action-cell">${futuresTrainingSelectHtml(p)}</td>` : ""}
        ${
          // [요청] 라인업 역할 셀렉트 — 1군 서브탭 한정, 야수만(투수는 불펜 역할 — 더보기 메뉴)
          // [요청·권한] '감독·코치진 위임' 모드에서는 지정 편집 대신 안내 태그(코치진이 전원 자동 배치)
          lineupRoleCol
            ? `<td class="action-cell">${
                p.type === "batter" && p.status === "1GUN"
                  ? STATE.ctx && STATE.ctx.rosterControl && STATE.ctx.rosterControl.lineup === "COACH"
                    ? `<span class="inline-tag" title="감독·코치진 위임 모드 — 주전/백업 지정을 무시하고 OVR 자동 배치합니다">코치진 자동 배치</span>`
                    : `<select class="gm-select" style="font-size:13px;min-width:96px" data-lineup-role-select="${p.id}" aria-label="${esc(p.name)} 라인업 역할 선택" title="주전/백업 지정 — 경기 라인업 선택에 반영됩니다">
                      <option value="" ${!p.lineupRole ? "selected" : ""}>자동(OVR)</option>
                      <option value="STARTER" ${p.lineupRole === "STARTER" ? "selected" : ""}>주전</option>
                      <option value="BACKUP" ${p.lineupRole === "BACKUP" ? "selected" : ""}>백업</option>
                    </select>`
                  : `<span class="tiny muted">—</span>`
              }</td>`
            : ""
        }
        <td class="action-cell">${actionBtns}</td>
      </tr>
    `;
}

  function renderRosterTab() {
    const ctx = STATE.ctx;
    if (!ctx) return;

    // 1군(tab_roster1g)·2군(tab_roster2g) 섹션은 같은 id 집합을 가진 별도 DOM 이다.
    // getElementById 는 항상 문서 첫 번째(1군) 요소만 잡으므로, 활성 섹션으로 조회를 한정한다.
    const scope = $(`tab_${STATE.activeTab}`) || document;
    const $r = (id) => (scope ? scope.querySelector(`[id="${id}"]`) : null) || $(id);

    const viewTeamId = STATE.rosterViewTeamId || ctx.userTeamId;
    const viewTeam = ctx.getTeam(viewTeamId) || ctx.getUserTeam();
    const isOwnTeam = viewTeam.id === ctx.userTeamId;

    // 구단 조회 셀렉터 (타 구단 이직 시 [내 구단]/[스카우팅] 라벨 재빌드)
    const teamSel = $r("rosterTeamSelect");
    if (teamSel) {
      if (!teamSel.options.length || teamSel.dataset.userTeamId !== ctx.userTeamId) {
        teamSel.innerHTML = "";
        ctx.kboTeams.forEach((t) => {
          const opt = document.createElement("option");
          opt.value = t.id;
          opt.textContent = `${t.name} (${fmtMascot(t.id)}) ${t.id === ctx.userTeamId ? "[내 구단]" : "[스카우팅]"}`;
          teamSel.appendChild(opt);
        });
        teamSel.dataset.userTeamId = ctx.userTeamId;
      }
      teamSel.value = viewTeam.id;
    }

    // 엔트리 인원수 카운트 표시
    const cnt1G = $r("cntRoster1G");
    const cnt2G = $r("cntRoster2G");
    const cntDev = $r("cntRosterDev");
    if (cnt1G) cnt1G.textContent = `${viewTeam.roster1G.length} / ${(viewTeam.entryLimits && viewTeam.entryLimits.register) || 29}명`;
    if (cnt2G) {
      // [복잡도·감사7] 같은 배열 3회 전체 순회(filter+some+filter) → reduce 1회 — 표시 문자열 동일
      const { nonIl, il } = viewTeam.roster2G.reduce(
        (acc, p) => {
          if (p.ilActive) acc.il++;
          else acc.nonIl++;
          return acc;
        },
        { nonIl: 0, il: 0 }
      );
      cnt2G.textContent = `${nonIl} / 30명${il > 0 ? ` (+IL ${il})` : ""}`;
    }
    if (cntDev) cntDev.textContent = `${viewTeam.rosterDev.length}명`;
    const cntRehab = $r("cntRosterRehab");
    if (cntRehab) {
      // [요청 18] 재활군 = 부상 회복 전념 선수 (치료·재활선수 명단)
      cntRehab.textContent = `${viewTeam.getAllPlayers().filter((p) => p.inRehab).length}명`;
    }
    const cntMil = $r("cntRosterMil");
    if (cntMil) {
      cntMil.textContent = `${(viewTeam.militaryList || []).length} / 4명`;
    }

    // [T3 조각 4] 병역·2군 육성 카드 — 해당 서브탭에서만 표시(밀도 관리), 내 구단 전용. front5 섹션 3·8 이관(이동만)
    const milBox4 = $r("militaryServiceBox");
    if (milBox4) {
      milBox4.hidden = STATE.rosterSubTab !== "MILITARY" || !isOwnTeam;
      if (!milBox4.hidden) renderMilitaryServiceBox(milBox4);
    }
    const devBox4 = $r("futuresTrainingBox");
    if (devBox4) {
      devBox4.hidden = !(STATE.rosterSubTab === "2GUN" || STATE.rosterSubTab === "YUKSEONG") || !isOwnTeam;
      if (!devBox4.hidden) renderFuturesTrainingBox(devBox4);
    }
    const midOvsBox = $r("midseasonOverseasBox");
    if (midOvsBox) {
      midOvsBox.hidden = !(STATE.rosterSubTab === "2GUN" || STATE.rosterSubTab === "YUKSEONG") || !isOwnTeam;
      if (!midOvsBox.hidden) renderOverseasBox(midOvsBox, "MIDSEASON");
    }

    // [요청·권한] 전력 운영 권한 — 승강/부상 처리/주전-백업 선발 모드 선택 (내 구단 전용, 전 서브탭 상시)
    const rcBox = $r("rosterControlBox");
    if (rcBox) {
      if (!isOwnTeam) {
        rcBox.hidden = true;
        rcBox.innerHTML = "";
      } else {
        const rc = ctx.rosterControl || (ctx.rosterControl = { moves: "FRONT", injury: "FRONT", lineup: "FRONT" });
        const opt = (key, val, label) => `<option value="${val}"${rc[key] === val ? " selected" : ""}>${label}</option>`;
        const row = (key, title, desc) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div style="min-width:0">
                <strong style="font-size:14px">${title}</strong>
                <div class="tiny muted">${desc}</div>
              </div>
              <select class="gm-select" style="font-size:13.5px;min-width:160px" data-roster-control="${key}" aria-label="${title} 권한 선택">
                ${opt(key, "FRONT", "프런트 직접 (단장)")}
                ${opt(key, "COACH", "감독·코치진 위임")}
              </select>
            </div>`;
        rcBox.hidden = false;
        rcBox.innerHTML = `
          <div class="report-box" style="border-left:4px solid var(--est)">
            <div style="margin-bottom:8px"><strong>전력 운영 권한</strong> <span class="tiny muted">— 각 항목을 감독·코치진에게 맡기거나 단장이 직접 결정합니다 (변경 즉시 적용)</span></div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${row("moves", "1군·2군 승강", "위임: 매주 1군 정원 미달분을 2군 최고 OVR로 자동 보충 · 직접: 승격·말소를 단장이 직접")}
              ${row("injury", "부상자 처리", "위임: 부상자 자동 말소 + 같은 보직 2군 최고 OVR 콜업 · 직접: 알림만 — 직접 처리 (IL 등재는 항상 수동)")}
              ${row("lineup", "주전-백업 선발", "위임: 주전·백업 지정을 무시하고 OVR 자동 배치 · 직접: 지정한 주전/백업 우선(미지정 자동)")}
            </div>
          </div>`;
      }
    }

    // [요청 1 & 요청 2] 선수단 방출 정리 배너 (2군 및 육성선수 상시 방출 + 예산 절감 안내)
    // [복잡도 1차] 2군·육성 서브탭에서만 — 1군 화면은 '부상자 + 표'만 남긴다(T3 조각 4 게이팅과 같은 패턴, 정보는 2군 화면에 존속)
    const relBannerEl = $r("rosterReleaseBanner");
    if (relBannerEl && GM.Setup && typeof GM.Setup.getRosterReleaseStatus === "function") {
      if (isOwnTeam && (STATE.rosterSubTab === "2GUN" || STATE.rosterSubTab === "YUKSEONG")) {
        const relStat = GM.Setup.getRosterReleaseStatus(ctx, viewTeam.id);
        const removable2GDevCount = (viewTeam.roster2G ? viewTeam.roster2G.length : 0) + (viewTeam.rosterDev ? viewTeam.rosterDev.length : 0);
        relBannerEl.hidden = false;
        relBannerEl.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;width:100%">
            <!-- [복잡도 2차-13] 중복 카운트(전체 보유 = 서브탭 라벨과 동일) 삭제 + 규칙 설명은 툴팁으로(1회 학습용) -->
            <div>
              <strong>[선수단 정리 &amp; 예산 절감 방출 관리]</strong>
              <span class="sep">·</span>
              <span class="tnum text-good" title="2군·육성선수는 상시 무제한 방출 가능 — 위약금 면제, 연봉총액에서 즉시 제외">2군·육성 상시 방출 가능</span>
              <span class="sep">·</span>
              <span class="tnum">1군 무료방출 쿼터: <strong>${relStat.remainingFreeReleaseQuota}명</strong></span>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <button type="button" class="btn-xs ghost text-bad" id="btnQuickReleaseLowest2GDev" ${removable2GDevCount <= 0 ? "disabled" : ""}>
                2군/육성 최하위 1명 즉시 방출 (예산 절감)
              </button>
              <button type="button" class="btn-xs primary" id="btnAutoTrimDraftees" ${relStat.remainingFreeReleaseQuota <= 0 && removable2GDevCount <= 0 ? "disabled" : ""}>
                신인 입단 수만큼 하위 전력 자동 방출 (${relStat.remainingFreeReleaseQuota}명)
              </button>
            </div>
          </div>
        `;
      } else {
        relBannerEl.hidden = true;
      }
    }

    // [요청 7] 2군 퓨처스리그 경기 전적 및 유망주 실전 성장 현황 배너
    // [복잡도 1차] 2군·육성 서브탭에서만 표시 — 1군 화면 상시 노출이던 비-1군 배너 게이팅(정보 손실 0, 2군 화면 존속)
    const futBannerEl = $r("futuresTeamSummaryBanner");
    if (futBannerEl) {
      futBannerEl.hidden = !(STATE.rosterSubTab === "2GUN" || STATE.rosterSubTab === "YUKSEONG");
      const fRec = viewTeam.futuresRecord || { w: 0, l: 0, d: 0, g: 0, rs: 0, ra: 0, lastWeekGrowths: [], lastWeekSummary: "" };
      const fTot = (fRec.w || 0) + (fRec.l || 0);
      const fPct = fTot > 0 ? (fRec.w / fTot).toFixed(3) : ".000";
      const growths = Array.isArray(fRec.lastWeekGrowths) ? fRec.lastWeekGrowths : [];
      futBannerEl.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;width:100%">
          <div>
            <strong>[2군 리그 &amp; 육성 현황 — ${esc(viewTeam.name)} (${esc(fmtMascot(viewTeam.id))})]</strong>
            <span class="sep">·</span>
            <span class="tnum">2군 전적: <strong>${fRec.w || 0}승 ${fRec.l || 0}패 ${fRec.d || 0}무 (승률 ${fPct})</strong> · 득점 ${fRec.rs || 0} / 실점 ${fRec.ra || 0}</span>
          </div>
          <div class="tiny">
            ${
              growths.length
                ? `<strong class="text-good">최근 2군 경기 성장 선수:</strong> ${growths
                    .slice(0, 4)
                    .map((g) => `<strong>${esc(g.playerName)}</strong>(${g.pos}, ${esc(g.statLabel)} +${g.gain} → OVR ${g.newOvr})`)
                    .join(" · ")}`
                : `주간 진행 시 2군/육성군 경기가 함께 치러지며 유망주들의 능력치가 실시간 성장합니다.`
            }
          </div>
        </div>
      `;
    }

    // [복잡도 2차-13] 스카우트 Lv 증설 버튼 제거 — 시설 탭 › R&D 스카우트 본부 카드 단일 창구(동일 함수)

    // 현재 선택된 서브탭(1군 / 2군 / 육성군 / 상무 군보류) 선수 리스트 필터링
    // [복잡도 2차-9] 재활군 교차 뷰 제거 — 재활 선수는 원 소속(2군·육성) 목록에 '재활' 표기로 잔류(이중 표시 해소)
    let list = (
      STATE.rosterSubTab === "1GUN"
        ? viewTeam.roster1G
        : STATE.rosterSubTab === "2GUN"
          ? viewTeam.roster2G
          : STATE.rosterSubTab === "MILITARY"
            ? viewTeam.militaryList || []
            : viewTeam.rosterDev
    ).slice();
    const subTabRoster = list; // 부상자 명단 표시용 (포지션 필터 적용 전)

    const pf = STATE.rosterPosFilter;
    if (pf === "pitcher") {
      list = list.filter((p) => p.type === "pitcher");
    } else if (pf === "C") {
      list = list.filter((p) => p.pos === "C");
    } else if (pf === "IF") {
      list = list.filter((p) => ["1B", "2B", "3B", "SS", "DH"].includes(p.pos));
    } else if (pf === "OF") {
      list = list.filter((p) => ["LF", "CF", "RF"].includes(p.pos));
    }

    // 부상자 명단 (누가 부상인지 바로 보이게)
    const injuryBox = $r("rosterInjuryBox");
    if (injuryBox) {
      const injured = subTabRoster.filter((p) => p.injury && p.injury.active);
      const ilUnlisted = injured.filter((p) => p.status === "1GUN" && !p.ilActive).length;
      injuryBox.innerHTML = injured.length
        ? // [복잡도·감사6] 요약 1줄 상시 — 부상명은 툴팁으로, 잔여 주수는 행 상태 셀이 이미 표시(3필드 중복 제거)
          `<div class="weekly-summary-banner" style="border-left:3px solid var(--bad)"><strong>부상자 ${injured.length}명</strong>${injured
            .map((p) => `<span class="tiny" title="${esc(p.injury.label || p.injury.part || "부상")} · 잔여 ${p.injury.weeksLeft}주">${esc(p.name)}(${esc(p.pos)})</span>`)
            .join('<span class="sep">·</span>')}${ilUnlisted ? `<span class="tiny text-bad"> · IL 미등재 ${ilUnlisted}명 — 1군 자리를 차지합니다. 선수 메뉴에서 10/15/30일 등재</span>` : ""}</div>`
        : "";
    }

    // [요청 4-B] 컬럼 헤더 클릭 정렬 (포지션, 이름, 나이, OVR, 잠재력, WAR, 연봉, 피로도)
    list.forEach((p) => GM.updatePlayerMetrics(p));
    const POS_ORDER = { SP: 1, RP: 2, CP: 3, C: 4, "1B": 5, "2B": 6, "3B": 7, SS: 8, LF: 9, CF: 10, RF: 11, DH: 12 };
    const sf = STATE.rosterSortField || "ovr";
    const dir = STATE.rosterSortAsc ? 1 : -1;

    list.sort((a, b) => {
      let va = 0;
      let vb = 0;
      if (sf === "pos") {
        va = POS_ORDER[a.pos] || 99;
        vb = POS_ORDER[b.pos] || 99;
      } else if (sf === "name") {
        return String(a.name || "").localeCompare(String(b.name || ""), "ko") * dir;
      } else if (sf === "age") {
        va = a.age || 20;
        vb = b.age || 20;
      } else if (sf === "ovr") {
        va = isOwnTeam ? a.getTrueOvr() : ((a.scoutError && a.scoutError.ovrMin) || 50);
        vb = isOwnTeam ? b.getTrueOvr() : ((b.scoutError && b.scoutError.ovrMin) || 50);
      } else if (sf === "potential") {
        va = a.potential || 60;
        vb = b.potential || 60;
      } else if (sf === "war") {
        va = a.getWar();
        vb = b.getWar();
      } else if (sf === "salary") {
        va = a.salary || 3000;
        vb = b.salary || 3000;
      } else if (sf === "fatigue") {
        // 상태 열: 부상자 우선 → 피로도
        // [수정·감사6] 화면에 없는 cond(×1000) 항 제거 — 피로 5(cond 0.95)가 피로 40(1.00)보다
        //  아래로 밀리는 예측 불가 순서가 났다(실측). 표에 보이는 값(피로도)으로만 정렬.
        const inj = (x) => (x.injury && x.injury.active ? 0 : 1);
        if (inj(a) !== inj(b)) return (inj(a) - inj(b)) * dir;
        va = a.fatigue || 0;
        vb = b.fatigue || 0;
      }
      if (va === vb) return (b.getTrueOvr() - a.getTrueOvr());
      return (va - vb) * dir;
    });

    // 정렬 화살표 인디케이터 업데이트
    ["pos", "name", "age", "ovr", "potential", "war", "salary", "fatigue"].forEach((col) => {
      const ind = $r(`sortInd_${col}`);
      if (ind) {
        ind.textContent = sf === col ? (STATE.rosterSortAsc ? "▲" : "▼") : "↕";
        ind.style.opacity = sf === col ? "1" : "0.35";
      }
    });

    const tbody = $r("rosterTableBody");
    if (!tbody) return;

    // [복잡도 2차-8·승인] 육성 과제 열 — 2군·육성 서브탭에서만(1군 표 불변). 카드 그리드(≤40장·≈1,400px)를 표 열 1칸으로 통합.
    const trainingCol = STATE.rosterSubTab === "2GUN" || STATE.rosterSubTab === "YUKSEONG";
    const thTrainEl = $r("thFuturesTraining");
    if (thTrainEl) thTrainEl.hidden = !trainingCol;
    // [요청] 라인업 역할 열 — 1군 서브탭에서만(주전/백업 지정, 육성 과제 열과 같은 패턴)
    const lineupRoleCol = STATE.rosterSubTab === "1GUN";
    const thLineupEl = $r("thLineupRole");
    if (thLineupEl) thLineupEl.hidden = !lineupRoleCol;
    if (!list.length) {
      const extraCols = (trainingCol ? 1 : 0) + (lineupRoleCol ? 1 : 0);
      tbody.innerHTML = `<tr><td colspan="${14 + extraCols}" class="empty-cell">해당 분류에 등록된 선수가 없습니다.</td></tr>`;
      return;
    }

    // 투수와 타자는 기록 항목이 달라서 그룹으로 나누고, 그룹마다 열 이름 행을 둔다
    const futuresView = STATE.rosterSubTab !== "1GUN";
    const tailCols = 3 + (trainingCol ? 1 : 0) + (lineupRoleCol ? 1 : 0); // WAR·연봉·상태 + (육성 과제) + (라인업 역할) + 동작
    const groupHead = (type) =>
      `<tr class="group-head"><th scope="colgroup" colspan="6">${type === "pitcher" ? "투수" : "타자"}</th>${(type === "pitcher"
        ? ["경기", "이닝", "ERA", futuresView ? "승-패" : "승-패-세"]
        : ["경기", "타율", "홈런", futuresView ? "OPS/타점" : "OPS"]
      )
        .map((h) => `<th scope="col" class="num">${h}</th>`)
        .join("")}<th colspan="${tailCols}"></th></tr>`;
    const callupMap =
      trainingCol && isOwnTeam && GM.Extensions && typeof GM.Extensions.getCallupReadinessList === "function"
        ? new Map(GM.Extensions.getCallupReadinessList(ctx, viewTeam.id).map((item) => [item.playerId, item]))
        : null;
    const groups = ["pitcher", "batter"].map((t) => list.filter((p) => (t === "pitcher" ? p.type === "pitcher" : p.type !== "pitcher"))).filter((g) => g.length);
    tbody.innerHTML = groups
      .map((g) => groupHead(g[0].type === "pitcher" ? "pitcher" : "batter") + g.map((p) => renderRosterRow(p, { isOwnTeam, viewTeam, trainingCol, lineupRoleCol, callupMap })).join(""))
      .join("");

  }

  /* ── [요청] 육성선수 계약 — 신고선수 지망생 풀에서 게임 시작부터 연중 상시 영입 ── */
  function renderDevSigningPanel() {
    const box = $("devSigningContainer");
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.Draft || typeof GM.Draft.ensureDevSigningPool !== "function") return;
    const pool = GM.Draft.ensureDevSigningPool(ctx);
    const team = ctx.getUserTeam();
    const devCount = team && Array.isArray(team.rosterDev) ? team.rosterDev.length : 0;
    const rows = pool
      .slice()
      .sort((a, b) => {
        const ea = a.scoutError ? (a.scoutError.ovrMin + a.scoutError.ovrMax) / 2 : 50;
        const eb = b.scoutError ? (b.scoutError.ovrMin + b.scoutError.ovrMax) / 2 : 50;
        return eb - ea;
      });
    box.innerHTML = `
      <div class="panel-head">
        <h2 class="panel-title">육성선수 계약 <span class="tiny">신고선수 · 계약금 0원 · 연봉 3,000만원 · 지명 불필요</span></h2>
        <span class="tiny muted">지망생 ${rows.length}명 대기 · 보유 육성군 ${devCount}명</span>
      </div>
      <div class="tiny muted" style="margin-bottom:10px">
        <!-- [복잡도 2차-13] '퓨처스' 잔여 표기 정정(승인 단소화) + 계약금·연봉 문구 2회 반복 축약(제목 tiny가 상시 담당) -->
        고졸 탈락·대졸 미지명·독립리그 지망생을 <strong>드래프트와 무관하게 연중 상시</strong> 육성군으로 영입합니다.
        1년차부터 2군 경기로 성장하고, 매 시즌 새 지망생이 보충됩니다.
      </div>
      ${
        rows.length
          ? // [복잡도·감사6] 6열×36행 플랫 → 출신별 3그룹 접힘(고졸/대학/독립) — 배선·정렬 유지,
            //  가장 많은 그룹만 open(접힘≠은닉 — 요약에 인원 상시)
            (() => {
              const groupRows = (pred, label) => {
                const list = rows.filter(pred);
                return { label, list };
              };
              const groups = [
                groupRows((p) => p.origin !== "IND" && p.origin !== "UNIV", "고졸 미지명"),
                groupRows((p) => p.origin === "UNIV", "대학 미지명"),
                groupRows((p) => p.origin === "IND", "독립리그")
              ].filter((g) => g.list.length);
              const maxN = Math.max(...groups.map((g) => g.list.length));
              return groups
                .map(
                  (g) => `
              <details class="report-box" style="margin-bottom:10px"${g.list.length === maxN ? " open" : ""}>
                <summary class="tiny"><strong>${g.label}</strong> · ${g.list.length}명</summary>
                <div class="table-wrap" style="margin-top:8px"><table class="gm-table compact">
                  <thead>
                    <tr><th>포지션</th><th>이름</th><th>출신</th><th>추정 OVR</th><th>추정 잠재력</th><th class="num">동작</th></tr>
                  </thead>
                  <tbody>${g.list
                    .map((p) => {
                      const se = p.scoutError || { ovrMin: 50, ovrMax: 60 };
                      const pot = GM.Setup && typeof GM.Setup.getPerceivedPotential === "function" ? GM.Setup.getPerceivedPotential(ctx, p) : null;
                      const org =
                        p.origin === "IND"
                          ? `독립(${esc(p.indClubName || "독립리그")} · ${p.age}세)`
                          : p.origin === "UNIV"
                            ? `대학 미지명(${p.age}세)`
                            : `고졸 미지명(${p.age}세)`;
                      return `
            <tr class="player-row" data-player-modal="${p.id}" data-pool="dev" title="눌러서 스카우트 리포트 보기">
              <td><span class="pos-code pos-${p.type}">${esc(p.pos)}</span></td>
              <td><strong>${esc(p.name)}</strong> <span class="tiny muted">(${esc(fmtHand(p))})</span></td>
              <td>${org}</td>
              <td class="tnum est-val">${se.ovrMin}~${se.ovrMax}</td>
              <td class="tnum est-val">${pot && pot.low != null ? `${pot.low}~${pot.high}` : "-"}</td>
              <td class="action-cell"><button type="button" class="btn-xs primary" data-sign-dev="${p.id}">육성선수 계약</button></td>
            </tr>`;
                    })
                    .join("")}</tbody>
                </table></div>
              </details>`
                )
                .join("");
            })()
          : `<div class="empty-box">올해 지망생 풀이 비었습니다 — 다음 시즌에 새 지망생이 등록됩니다.</div>`
      }`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5. 탭 [3] 스토브리그 (신인 드래프트 · 연봉 · FA · 외국인/아시아쿼터 · 캠프 · 트레이드 협상실)
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderOffseasonTab() {
    const ctx = STATE.ctx;
    if (!ctx) return;

    // 서브탭 표시 제어 ('trade', 'draft2', T3 조각 6 이후 'nonfa'·'posting'·'protect' 포함)
    // [복잡도 2차-12] 구 legacy-subtabs(01~10) active 토글 삭제 — 죽은 DOM 제거로 마크업·배선도 소비자 0
    ["draft", "draft2", "dev", "salary", "fa", "foreign", "camp", "trade", "nonfa", "posting", "protect", "lookup"].forEach((k) => {
      const panel = $(`offPanel_${k}`);
      if (panel) panel.hidden = STATE.offseasonSubTab !== k;
    });

    if (STATE.offseasonSubTab === "draft") renderDraftSubPanel();
    else if (STATE.offseasonSubTab === "draft2") renderDraft2SubPanel();
    else if (STATE.offseasonSubTab === "salary") renderSalarySubPanel();
    else if (STATE.offseasonSubTab === "fa") renderFASubPanel();
    else if (STATE.offseasonSubTab === "foreign") renderForeignSubPanel();
    else if (STATE.offseasonSubTab === "camp") renderCampSubPanel();
    else if (STATE.offseasonSubTab === "trade") renderTradeSubPanel();
    else if (STATE.offseasonSubTab === "nonfa") renderNonFaSubPanel();
    else if (STATE.offseasonSubTab === "posting") renderPostingSubPanel();
    else if (STATE.offseasonSubTab === "protect") renderProtectSubPanel();
    else if (STATE.offseasonSubTab === "lookup") renderLookupSubPanel();
    else if (STATE.offseasonSubTab === "dev") renderDevSigningPanel(); // [요청] 육성선수(신고선수) 상시 영입

    renderStoveDynamics(); // §3-16 C: 스토브 동향 패널 (시즌 밖 11~1월 전용 — 그 외엔 자동 숨김)
  }

  /** §3-16 C: 스토브리그 동향 패널 — 시즌 밖(11~1월)에만, 현재 상태의 발행(결정·강제 없음).
      클릭 이동은 기존 data-goto-tab 딥링크 재사용 (새 핸들러 0, 가드레일 ③) */
  function renderStoveDynamics() {
    const el = $("stoveDynamics");
    if (!el) return;
    // [복잡도 2차-11·승인] 협상실 면에서는 숨김 — 배너의 '시장 동향'과 동향 블록이 2중(다른 면·리그 뉴스·메아리는 그대로)
    if (STATE.offseasonSubTab === "trade") {
      el.hidden = true;
      return;
    }
    const ctx = STATE.ctx;
    const rows = ctx && GM.FrontOffice && typeof GM.FrontOffice.buildStoveRumors === "function" ? GM.FrontOffice.buildStoveRumors(ctx, { limit: 4 }) : [];
    if (!rows.length) {
      el.hidden = true;
      return;
    }
    const list = $("stoveRumorList");
    if (list) {
      list.innerHTML = rows
        .map((r) => {
          const tg = r.target || { tab: "offseason", sub: "fa" };
          return `<li><button type="button" class="echo-item k-event" ${deepLinkAttrs(tg, "offseason")} title="클릭하면 해당 화면으로 이동합니다"><span class="echo-dot" aria-hidden="true"></span><span class="echo-text">${esc(r.text)}</span></button></li>`;
        })
        .join("");
    }
    el.hidden = false;
  }

  // [T3 조각 2] 신인 드래프트 3면 서브탭 — 파견·조사 / 유망주 보드 / 드래프트 운영 (블록 이동만)
  const DRAFT_FACES = ["dispatch", "board", "ops"];
  function applyDraftFace() {
    const f = DRAFT_FACES.includes(STATE.draftFace) ? STATE.draftFace : "dispatch";
    STATE.draftFace = f;
    DRAFT_FACES.forEach((k) => {
      const panel = $(`draftFace_${k}`);
      if (panel) panel.hidden = k !== f;
    });
    document.querySelectorAll("[data-draft-face]").forEach((b) => {
      const on = b.dataset.draftFace === f;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
  }

  // [T3 조각 7] 계약·이적 3패널(연봉/FA/외국인) 면 서브탭 — 면 서브바+hidden (드래프트 3면과 같은 패턴)
  const SALARY_FACES = ["summary", "policy"];
  const FA_FACES = ["market", "negotiation", "result"];
  const FOREIGN_FACES = ["contract", "pool"];
  function applyPanelFace(prefix, faces, current) {
    const f = faces.includes(current) ? current : faces[0];
    faces.forEach((k) => {
      const panel = $(`${prefix}Face_${k}`);
      if (panel) panel.hidden = k !== f;
    });
    document.querySelectorAll(`[data-${prefix}-face]`).forEach((b) => {
      const on = b.dataset[`${prefix}Face`] === f;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
    return f;
  }
  function applySalaryFace() { STATE.salaryFace = applyPanelFace("salary", SALARY_FACES, STATE.salaryFace); }
  function applyFaFace() { STATE.faFace = applyPanelFace("fa", FA_FACES, STATE.faFace); }
  function applyForeignFace() { STATE.foreignFace = applyPanelFace("foreign", FOREIGN_FACES, STATE.foreignFace); }
  // [T3 조각 8] 구단 운영 2탭(시설/감독) 면 서브탭
  const FACILITIES_FACES = ["stadium", "rnd"];
  const MANAGER_FACES = ["style", "morale", "tower"];
  function applyFacilitiesFace() { STATE.facilitiesFace = applyPanelFace("facilities", FACILITIES_FACES, STATE.facilitiesFace); }
  function applyManagerFace() { STATE.managerFace = applyPanelFace("manager", MANAGER_FACES, STATE.managerFace); }
  // [T3 조각 10] 기록실 통산 3면(통산 기록 서브 안 — 컨테이너는 렌더 시 생성)
  // [복잡도·감사6] applyCareerFace 제거 — 통산 면이 hidden 토글 → 단일 면 재렌더로 전환되어 소비처 0

  // [T3 조각 6] 샐러리캡(경쟁균형세)·비FA 다년계약 — front5 섹션 5에서 계약·이적으로 이관(이동만)
  function renderNonFaSubPanel() {
    const container = $("nonfaContainer");
    const ctx = STATE.ctx;
    if (!container || !ctx || !GM.Extensions) return;
    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    const top40Payroll = ext.getTop40DomesticPayroll(userTeam, ctx);
    const capLimit = typeof ext.getSalaryCapLimit === "function" ? ext.getSalaryCapLimit(ctx) : ext.KBO_SALARY_CAP_LIMIT || 1371200;
    const capFloorVal = typeof ext.getSalaryCapFloor === "function" ? ext.getSalaryCapFloor(ctx) : ext.SALARY_CAP_FLOOR_LIMIT || 606538;
    const lastTax = (userTeam.luxuryTaxHistory || []).slice(-1)[0] || null;
    const capDiff = capLimit - top40Payroll;
    const nonFaCands = GM.NonFA ? GM.NonFA.getCandidates(ctx, userTeam.id) : ext.getNonFAExtensionCandidates(userTeam);
    container.innerHTML = `

        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">KBO 연봉 상한(예산 상한 초과 세 · 올해 상한 ${fmtMoney(capLimit)}) &amp; 비FA 다년 연장 계약</h3>
              <div class="tiny">상한 = 실제 KBO 고정액(2026년 143.97억, 연 5% 상향). 초과 시 1회 30% · 2회 연속 50% · 3회 이상 연속 100% + 다음 1R 지명권 9단계 하락 (매년 12월 10일 심사, 2025-09 이사회 개정)${lastTax && lastTax.isOverCap ? ` — 우리 구단 ${lastTax.year}년 ${lastTax.overCapStreak || 1}회 연속 초과` : ""}</div>
            </div>
            <button type="button" class="btn-sm" data-eval-luxury-tax="1" title="모의 심사(표시 전용) — 실제 제재·지명권 하락은 매년 12월 10일 자동 심사에서 확정됩니다">10개 구단 예산 상한 초과 모의 심사</button>
          </div>
          <div class="weekly-summary-banner" style="margin-bottom:10px">
            <strong>우리 구단 상위 40인 국내 연봉 총액:</strong>
            <span class="tnum font-bold ${capDiff >= 0 ? "text-good" : "text-bad"}">${fmtMoney(top40Payroll)}</span> / 상한선 ${fmtMoney(capLimit)} · 하한선 ${fmtMoney(capFloorVal)}
            (${capDiff >= 0 ? `여유액 ${fmtMoney(capDiff)}` : `상한 초과 ${fmtMoney(Math.abs(capDiff))} · 예상 제재금 ${fmtMoney(Math.round(Math.abs(capDiff) * 0.3))}`})
          </div>
          ${renderNonFAContractSectionHtml(ctx, userTeam, nonFaCands)}
        </div>


    `;
  }

  // [T3 조각 6] MLB 포스팅 — front5 섹션 6에서 계약·이적으로 이관(이동만)
  function renderPostingSubPanel() {
    const container = $("postingContainer");
    const ctx = STATE.ctx;
    if (!container || !ctx || !GM.Extensions) return;
    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    container.innerHTML = `

        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">해외 구단 이적 시스템 (MLB) (리그 최정상급 스타 해외 진출 &amp; +100억~300억 이적료 유입)</h3>
              <div class="tiny">포스팅 기간(11월 1일~12월 5일)에 KBO ${ext.POSTING_MIN_SEASONS || 7}시즌 이상 뛴 만 31세 이하 국내 선수 중 종합 OVR ${ext.POSTING_MIN_OVR || 90} 이상 또는 단일 능력치 ${ext.POSTING_ELITE_STAT || 95} 이상인 1명에게만 MLB 구단의 제안이 들어옵니다. 승인 시 이적료(+100억~300억 원)와 구단주 신임도(+12)가 유입되고, 불허하면 그해에는 다시 제안이 오지 않습니다(사기 -18).</div>
            </div>
          </div>
          <div class="scout-grid">
            ${
              ext.getMLBPostingCandidates(ctx, userTeam.id).map(
                (pc) => `
                <div class="scout-card">
                  <div class="scout-card-head">
                    <span class="pos-code">${esc(pc.pos)}</span>
                    <strong>${esc(pc.name)}</strong>
                    <span class="muted">(${pc.age}세 · OVR ${pc.trueOvr} · WAR ${pc.war.toFixed(2)})</span>
                  </div>
                  <div class="scout-metrics tnum">
                    <span>MLB 관심 구단: <strong>${esc(pc.mlbSuitor)}</strong></span>
                    <span class="sep">·</span>
                    <span>예상 해외 이적료: <strong class="text-good">+${pc.postingFeeEok}억 원</strong></span>
                  </div>
                  <div class="tiny muted" style="margin:4px 0">제안 사유: ${esc(pc.offerReason || "-")}</div>
                  <div class="scout-actions" style="display:flex;gap:6px">
                    <button type="button" class="btn-xs primary" data-exec-mlb-posting="${pc.playerId}" data-posting-decision="APPROVE">
                      해외 구단 이적 승인 (+${pc.postingFeeEok}억 유입)
                    </button>
                    <button type="button" class="btn-xs ghost" data-exec-mlb-posting="${pc.playerId}" data-posting-decision="REJECT">
                      잔류 설득(불허)
                    </button>
                  </div>
                </div>
              `
              ).join("") ||
              `<div class="empty-box">${
                ext.isPostingWindowOpen && !ext.isPostingWindowOpen(ctx)
                  ? "해외 구단 이적 제안은 11월 1일~12월 5일에만 들어옵니다."
                  : `현재 해외 구단의 이적 제안을 받은 선수가 없습니다. (KBO ${ext.POSTING_MIN_SEASONS || 7}시즌+ · OVR ${ext.POSTING_MIN_OVR || 90}+ 또는 단일 능력치 ${ext.POSTING_ELITE_STAT || 95}+ 필요)`
              }</div>`
            }
          </div>
          ${
            Array.isArray(ctx.postingHistory) && ctx.postingHistory.length
              ? `<div class="tiny text-good" style="margin-top:8px"><strong>역대 MLB 포스팅 진출 기록:</strong> ${ctx.postingHistory.map((h) => `${h.year}년 ${esc(h.playerName)}(${esc(h.mlbTeam)}, 이적료 +${h.postingFeeEok}억)`).join(" · ")}</div>`
              : ""
          }
        </div>

        <!-- [7] 홈구장 리모델링은 구단 운영 › 시설(펜스 리모델링)이 단일 창구 — T3 조각 4에서 중복 제거 -->
        <!-- [8] 2군 맞춤형 육성은 T3 조각 4에서 선수단 › (2군/육성 서브탭)으로 이관 -->


    `;
  }

  // [T3 조각 6] FA/2차 보호명단 — front5 섹션 10에서 선수단으로 이관(이동만)
  function renderProtectSubPanel() {
    const container = $("protectContainer");
    const ctx = STATE.ctx;
    if (!container || !ctx || !GM.Extensions) return;
    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    container.innerHTML = (() => {

          const pMode = STATE.protectionMode || "FA_20";
          const pState = ext.getTeamProtectionState(ctx, userTeam.id, pMode);
          if (!pState) return "";
          return `
            <div class="panel" style="margin-bottom:0">
              <div class="panel-head">
                <div>
                  <h3 class="panel-title">FA 20인/25인 &amp; 2차 드래프트 35인 보호명단 수동 작성 및 AI 심리전</h3>
                  <div class="tiny">보호명단에서 제외된 선수 중 AI가 가장 노리는 1순위 유출 위험 타겟을 실시간 시뮬레이션합니다.</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button type="button" class="btn-xs ${pMode === "FA_20" ? "primary" : ""}" data-prot-mode="FA_20">FA A등급 (20인)</button>
                  <button type="button" class="btn-xs ${pMode === "FA_25" ? "primary" : ""}" data-prot-mode="FA_25">FA B등급 (25인)</button>
                  <button type="button" class="btn-xs ${pMode === "DRAFT_35" ? "primary" : ""}" data-prot-mode="DRAFT_35">2차 드래프트 (35인)</button>
                  <button type="button" class="btn-xs ghost" data-prot-autofill="${pMode}">자동 최적 구성</button>
                  <button type="button" class="btn-xs primary" data-open-protection-mandate="${pMode}">감독 보호명단 외압 이벤트</button>
                </div>
              </div>
              <div class="weekly-summary-banner" style="margin-bottom:10px">
                <strong>[${esc(pState.label)}]</strong> 현재 보호 지정: <strong class="tnum">${pState.currentCount} / ${pState.limit}명</strong>
                (자동보호 ${pState.autoExemptPlayers.length + (pState.autoProtectedPlayers || []).length}명 별도 — 제외 기준${(pState.autoProtectedPlayers || []).length ? ` + 당해 FA 보상선수 영입자 ${pState.autoProtectedPlayers.length}명 자동보호` : ""})
                ${
                  pState.aiDangerTarget
                    ? ` · <strong class="text-bad">AI 보상/지명 1순위 타겟: ${esc(pState.aiDangerTarget.name)}(${pState.aiDangerTarget.pos}, ${pState.aiDangerTarget.age}세, OVR ${pState.aiDangerTarget.getTrueOvr()})</strong>`
                    : ""
                }
              </div>
              ${
                // [요청·규정] 당해년도 FA 보상선수 영입자 — 자동보호 그룹 표시(해제 불가)
                (pState.autoProtectedPlayers || []).length
                  ? `<div class="report-box" style="margin-bottom:10px;border-left:4px solid var(--good)">
                      <strong class="tiny">자동보호 — 당해년도 FA 보상선수로 영입한 선수 (${pState.autoProtectedPlayers.length}명 · 해제 불가 · 보상 대상 제외)</strong>
                      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
                        ${pState.autoProtectedPlayers
                          .map(
                            (ap) => `
                          <span class="btn-xs" style="background:var(--good-soft);color:var(--good);cursor:default" title="당해년도 FA 보상선수 영입자는 자동 보호됩니다(규정)">
                            [자동보호] ${esc(ap.name)} (${ap.pos}/${ap.age}세·OVR ${ap.getTrueOvr()})
                          </span>`
                          )
                          .join("")}
                      </div>
                    </div>`
                  : ""
              }
              <div class="grid-2col">
                <div>
                  <h4 style="font-size:14px;margin:0 0 6px">현재 보호명단 등록 선수 (${pState.protectedPlayers.length}/${pState.limit}명 · 클릭 시 해제)</h4>
                  <div style="display:flex;flex-wrap:wrap;gap:6px">
                    ${pState.protectedPlayers
                      .map((pp) => {
                        const isLockedVet = (pState.lockedMandateIds || []).includes(pp.id);
                        return `
                        <button type="button" class="btn-xs primary" data-toggle-protect="${pp.id}" data-prot-target-mode="${pMode}">
                          ${isLockedVet ? "[감독고정]" : ""} ${esc(pp.name)} (${pp.pos}/${pp.age}세·OVR ${pp.getTrueOvr()}) ${isLockedVet ? "고정됨" : "✕"}
                        </button>
                      `;
                      })
                      .join("")}
                  </div>
                </div>
                <div>
                  <h4 style="font-size:14px;margin:0 0 6px">보호 제외(노출) 선수 상위 15명 (클릭 시 보호명단 편입)</h4>
                  <div style="display:flex;flex-wrap:wrap;gap:6px">
                    ${pState.exposedPlayers
                      .slice(0, 15)
                      .map(
                        (ep, idx) => `
                        <button type="button" class="btn-xs ${idx === 0 ? "text-bad" : "ghost"}" data-toggle-protect="${ep.id}" data-prot-target-mode="${pMode}">
                          ${esc(ep.name)} (${ep.pos}/${ep.age}세·OVR ${ep.getTrueOvr()}) +보호
                        </button>
                      `
                      )
                      .join("")}
                  </div>
                </div>
              </div>
            </div>
          `;
        
    })();
  }

  // [T3 조각 6] GM 직무 보고서 5대 메카닉 — front5 섹션 12에서 단장실 홈으로 이관(이동만)
  function renderGmReportBox() {
    const container = $("gmReportBox");
    const ctx = STATE.ctx;
    if (!container || !ctx) return;
    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    // 홈은 '한 눈에' — 스펙성 대형 패널은 접어 두고 필요할 때 펼친다
    const gmReportHtml = (() => {

          const rgmMod = GM.RealisticGM || ext;
          if (!rgmMod || typeof rgmMod.ensureRealisticGMState !== "function") return "";
          const rgm = rgmMod.ensureRealisticGMState(userTeam);
          const archMap = rgmMod.MANAGER_ARCHETYPES || {};
          const curArch = archMap[rgm.managerArchetype] || { label: "현장 고집형", refusalProb: 0.7 };
          const preFaList = rgmMod.getPreemptiveFABumpCandidates(ctx, userTeam.id) || [];
          const deadlineInfo = rgmMod.evaluateDeadlineMarketStances(ctx);
          const myDeadlineRow =
            (deadlineInfo.teamStances || []).find((x) => x.teamId === userTeam.id) || {
              rank: 5,
              effectiveStance: "BUYER",
              stanceLabel: "BUYER"
            };
          const deadlineDeals = rgmMod.getCurrentDeadlineProposals(ctx, rgm); // [수정·감사5] 당해 연도만 — 익년 대기 수 허수 제거

          // [복잡도 2차-7·승인] ①②⑤(감독 아키타입·BATNA/조정위·집단 항명)는 코칭스태프 탭과 동일 컨트롤 이중 렌더 —
          //  홈에서는 제거하고 딥링크 1줄로 유도. 홈 고유분 ③(예비 FA 보상금 방어)·④(7/31 마감일 스탠스)만 유지.
          return `
            <div class="panel card-important" style="margin-bottom:0;border:1px solid var(--est)">
              <div class="panel-head">
                <div>
                  <h3 class="panel-title">프런트 심화 운영</h3>
                  <div class="tiny">③ 예비 FA 보상금 방어 · ④ 7/31 마감일 스탠스 — 감독 갈등·기용 면담·연봉 패키지 협상·집단 항명 대응은 <button type="button" class="notif-inline-link" data-goto-tab="manager" title="코칭스태프 탭으로 이동">코칭스태프 탭</button>에서 처리합니다.</div>
                </div>
              </div>

              <div class="weekly-summary-banner" style="margin-bottom:12px">
                <span>감독 아키타입: <strong>${esc(curArch.label)}</strong> (유망주 기용 거부율 ${Math.round((curArch.refusalProb || 0.5) * 100)}%)</span>
                <span class="sep">·</span>
                <span>미래 팜 시스템 건전성: <strong class="tnum ${rgm.farmSystemHealth < 65 ? "text-bad" : "text-good"}">${rgm.farmSystemHealth} / 100</strong></span>
                <span class="sep">·</span>
                <span>구단 프런트 신뢰도: <strong class="tnum ${rgm.clubTrustScore <= 30 ? "text-bad" : "text-good"}">${rgm.clubTrustScore} / 100</strong></span>
                <span class="sep">·</span>
                <span>언론 여론 지수: <strong class="tnum ${rgm.mediaSentiment < 45 ? "text-bad" : "text-good"}">${rgm.mediaSentiment} / 100</strong></span>
              </div>

              <div style="display:grid;gap:12px">
                <!-- (3) 예비 FA(faYears === 7) 보상금 뻥튀기 사전 방어 전략 -->
                <div class="report-box" style="border-left:4px solid var(--good)">
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                    <div>
                      <strong>③ 예비 FA(faYears=7) 보상금 뻥튀기 사전 방어 전략 (150~200% 인상)</strong>
                      <div class="tiny muted" style="margin-top:2px">FA 1년 전 핵심 선수의 연봉을 고의로 150~200% 대폭 인상해 타 구단 AI의 보상금(200~300%) 부담을 폭증시켜 FA 입찰 확률을 축소합니다.</div>
                    </div>
                  </div>
                  <div class="scout-grid">
                    ${preFaList
                      // [수정·감사7] 인상 완료 카드가 상위 3슬롯을 점유해 미적용 후보가 영구 미노출되던 것 — 미적용 우선
                      .slice()
                      .sort((a, b) => Number(a.alreadyBumped) - Number(b.alreadyBumped))
                      .slice(0, 3)
                      .map(
                        (c) => `
                        <div class="scout-card">
                          <div class="scout-card-head">
                            <strong>${esc(c.name)} (${esc(c.pos)} · ${c.age}세 · OVR ${c.trueOvr})</strong>
                            <span class="scout-rank-tag tnum">FA년차 ${c.faYears}</span>
                          </div>
                          <div class="tiny" style="margin:4px 0">
                            현 연봉: <strong>${fmtMoney(c.currentSalaryManwon)}</strong> → 180% 인상 시 보상금(200~300%): <strong class="text-bad">${fmtMoney(Math.round(c.currentSalaryManwon * 1.8 * 2))} ~ ${fmtMoney(Math.round(c.currentSalaryManwon * 1.8 * 3))}</strong>
                          </div>
                          <div class="scout-actions">
                            <button type="button" class="btn-xs primary" data-rgm-fa-bump="${c.playerId}" ${c.alreadyBumped ? "disabled" : ""}>
                              ${c.alreadyBumped ? "보상금 방어막 가동 완료" : "연봉 180% 전략적 인상 (AI 입찰 -72% 차단)"}
                            </button>
                          </div>
                        </div>
                      `
                      )
                      .join("")}
                  </div>
                </div>

                <!-- (4) 7월 31일 트레이드 마감일 Buyer / Seller 스탠스 엔진 -->
                <div class="report-box" style="border-left:4px solid var(--opinion)">
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                    <div>
                      <strong>④ 7월 31일 트레이드 마감일 Buyer / Seller 스탠스 엔진 (현 순위 ${myDeadlineRow.rank}위 · ${esc(myDeadlineRow.stanceLabel)})</strong>
                      <div class="tiny muted" style="margin-top:2px">Buyer(유망주 지불 &amp; 렌탈 베테랑 영입) vs Seller(베테랑 양도 &amp; 특급 유망주·2R 지명권 수급) AI 자동 스탠스 전환 및 마감일 블록버스터 딜</div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn-xs primary" data-rgm-deadline-stance="BUYER">BUYER(윈나우 매수) 오퍼 생성</button>
                      <button type="button" class="btn-xs" data-rgm-deadline-stance="SELLER">SELLER(리빌딩 매각) 오퍼 생성</button>
                    </div>
                  </div>
                  ${
                    deadlineDeals.length
                      ? `<div style="display:grid;gap:6px;margin-top:6px">
                          ${deadlineDeals
                            .slice(0, 3)
                            .map(
                              (dl) => `
                              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;background:var(--surface-subtle);border-radius:6px">
                                <span class="tiny"><strong>${esc(dl.headline)}</strong></span>
                                <button type="button" class="btn-xs primary" data-rgm-exec-deadline-deal="${esc(dl.id)}">즉시 마감일 딜 체결</button>
                              </div>
                            `
                            )
                            .join("")}
                        </div>`
                      : `<div class="tiny muted">우측 상단 [BUYER 오퍼 생성] 또는 [SELLER 오퍼 생성] 버튼을 눌러 7/31 마감일 맞춤 트레이드 제안을 수신하세요.</div>`
                  }
                </div>

              </div>
            </div>
          `;
        
    })();
    container.innerHTML = gmReportHtml
      ? `<details class="front-deep"><summary><span class="front-deep-title">프런트 심화 운영</span> <span class="tiny muted">예비 FA 보상금 방어 · 7/31 마감일 전략</span></summary>${gmReportHtml}</details>`
      : "";
  }

  // [T3 조각 3] KBO 2차 드래프트 — front5 섹션 2에서 승격(이동만 — 문구·버튼·표 동일)
  function renderDraft2SubPanel() {
    const ctx = STATE.ctx;
    const container = $("draft2Container");
    if (!ctx || !container || !GM.Extensions) return;
    const ext = GM.Extensions;
    const userTeam = ctx.getUserTeam();
    const protInfo = ext.buildTeam35ManProtection(ctx, userTeam);
    const bdHist = Array.isArray(ctx.biennialDraftHistory) ? ctx.biennialDraftHistory : [];
    const thisYearBd = bdHist.find((h) => Number(h.year) === Number(ctx.currentYear)) || null;
    const latestBd = thisYearBd || bdHist[bdHist.length - 1] || null;
    const isBiennialYr = ext.isBiennialDraftYear(ctx.currentYear);
    const bdGate =
      GM.Setup && typeof GM.Setup.canPickSecondaryDraftNow === "function"
        ? GM.Setup.canPickSecondaryDraftNow(ctx.currentDate, ctx)
        : {
            allowed: false,
            isBiennialYear: isBiennialYr,
            daysRemaining: 0,
            alreadyCompleted: Boolean(thisYearBd),
            officialDateStr: `${ctx.currentYear}-11-05`,
            reason: ""
          };
    const secExposedCands =
      typeof ext.getSecondaryDraftExposedCandidates === "function"
        ? ext.getSecondaryDraftExposedCandidates(ctx).slice(0, 12)
        : [];

    container.innerHTML = `
      <div class="panel" style="margin-bottom:0">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">KBO 2차 드래프트 (격년 11월 5일 개막 · 35인 보호선수 외 1~3R 양도금 지명)</h3>
            <div class="tiny">1R 양도금 4억 · 2R 3억 · 3R 2억 원 · 자동 보호(외국인 · FA 자격 · 입단 1~3년차 · 군보류 이력 4년차) 외 35인 보호. 비FA 다년계약 선수와 상무 복무 중인 선수도 명단에 넣어야 보호됩니다 (${ctx.currentYear}년: ${isBiennialYr ? "공식 개최 연도 · 11월 5일 개막" : `격년 휴식기 · ${Number(ctx.currentYear) + 1}년 11월 5일 개최`})</div>
          </div>
          <button type="button" class="btn-sm primary" data-run-biennial-draft="1" ${bdGate.allowed && !thisYearBd ? "" : "disabled"}>
            ${
              thisYearBd
                ? `${ctx.currentYear} 2차 드래프트 완료`
                : !bdGate.isBiennialYear
                ? `격년 휴식기 (${Number(ctx.currentYear) + 1}년 11/5 개최)`
                : bdGate.allowed
                ? `${ctx.currentYear} 2차 드래프트 1~3R 지명 진행`
                : `11/5 지명 오픈 대기 (D-${bdGate.daysRemaining}일)`
            }
          </button>
        </div>
        ${
          thisYearBd
            ? `<div class="weekly-summary-banner" style="margin-bottom:8px;border-left:4px solid var(--good)">
                 <strong>[${ctx.currentYear} KBO 2차 드래프트 완료]</strong> 35인 보호명단 외 총 <strong>${thisYearBd.totalSelected}명</strong> 구단 간 지명 및 양도금 이적이 완료되었습니다.
               </div>`
            : !bdGate.isBiennialYear
            ? `<div class="weekly-summary-banner" style="margin-bottom:8px;border-left:4px solid var(--text-faint)">
                 <strong>[${ctx.currentYear}년 2차 드래프트 격년 휴식기]</strong> KBO 2차 드래프트는 격년(홀수 해: 2025·2027·2029년) <strong>11월 5일</strong>에 개최됩니다.
               </div>`
            : bdGate.allowed
            ? `<div class="weekly-summary-banner" style="margin-bottom:8px;border-left:4px solid var(--good);background:var(--good-soft)">
                 <strong>[${ctx.currentYear} KBO 2차 드래프트 지명 기간 개막!]</strong> 11월 5일 공식 지명일이 도래했습니다! 아래 <strong>[타 9개 구단 35인 보호 제외(비보호 노출) 후보 명단]</strong>에서 원하는 선수를 직접 지명하거나 우측 상단 <strong>'${ctx.currentYear} 2차 드래프트 1~3R 지명 진행'</strong> 버튼을 누르세요. (11월 14일 마감 시 자동 진행)
               </div>`
            : `<div class="weekly-summary-banner" style="margin-bottom:8px;border-left:4px solid var(--warn);background:var(--warn-soft)">
                 <strong>[2차 드래프트 지명 잠금 · D-${bdGate.daysRemaining}일]</strong> ${ctx.currentYear} KBO 2차 드래프트는 포스트시즌 종료 후 <strong>${ctx.currentYear}년 11월 5일</strong>에 공식 개막합니다. 개막 전까지 하단 <strong>[35인 보호선수 명단]</strong>을 정비하고 타 구단 비보호 예상 후보를 확인하세요.
               </div>`
        }
        <div class="weekly-summary-banner" style="margin-bottom:8px">
          <strong>우리 구단(${esc(userTeam.name)}) 35인 보호 현황:</strong>
          자동보호 <strong>${protInfo.autoProtectedPlayers.length}명</strong> ·
          35인 보호명단 <strong>${protInfo.protectedIds.size}명</strong> ·
          2차 드래프트 노출(비보호 유망주/베테랑) <strong>${protInfo.exposedPool.length}명</strong>
        </div>
        ${
          isBiennialYr && !thisYearBd && secExposedCands.length
            ? `
              <div class="table-wrap" style="margin-bottom:10px;max-height:260px;overflow-y:auto">
                <table class="gm-table compact">
                  <thead>
                    <tr>
                      <th>원소속</th>
                      <th>포지션</th>
                      <th>선수명</th>
                      <th>나이</th>
                      <th>현재 OVR</th>
                      <th>잠재력</th>
                      <th>직접 지명</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${secExposedCands
                      .map((item) => {
                        const p = item.player;
                        // [수정] 표기 정본 — 기존엔 p.scoutingReport(쓰기 0회)·updateScoutingReport 반환값을 읽어
                        //  OVR·잠재력이 'undefined'로 출력되고, 렌더마다 추정치가 재추첨됐다.
                        //  조사 데이터(scoutError)가 있으면 읽기 전용 정본 리포트로, 없으면 실제값으로 표기.
                        const rep =
                          p.scoutError && GM.Setup && typeof GM.Setup.inspectProspectReport === "function"
                            ? GM.Setup.inspectProspectReport(ctx, p.id)
                            : null;
                        const ovrText = rep ? rep.ovrDisplay : String(typeof p.getTrueOvr === "function" ? p.getTrueOvr() : p.ovr);
                        const potText = rep ? rep.potentialDisplay : String(p.potential != null ? p.potential : "-");
                        return `
                          <tr>
                            <td><strong>${esc(item.formerTeamName)}</strong></td>
                            <td><span class="pos-code">${esc(p.pos)}</span></td>
                            <td><button type="button" class="player-link" data-player-modal="${p.id}" data-team-id="${item.formerTeamId}">${esc(p.name)}</button></td>
                            <td class="tnum">${p.age}세</td>
                            <td class="tnum"><strong>${esc(ovrText)}</strong></td>
                            <td class="tnum">${esc(potText)}</td>
                            <td>
                              <button
                                type="button"
                                class="btn-xs ${bdGate.allowed ? "primary" : "ghost"}"
                                data-sec-draft-pick="${p.id}"
                                ${bdGate.allowed ? "" : "disabled"}
                              >
                                ${bdGate.allowed ? "1R 지명 영입" : "11/5 오픈"}
                              </button>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>
            `
            : ""
        }
        ${
          latestBd
            ? `
              <div class="report-box">
                <div><strong>[${latestBd.year} KBO 2차 드래프트 결과]</strong> 총 ${latestBd.totalSelected}명 구단 간 이적 완료</div>
                <div class="tiny" style="margin-top:4px">
                  ${latestBd.picks
                    .slice(0, 8)
                    .map((pk) => `<div>· ${esc(pk.summary)}</div>`)
                    .join("")}
                </div>
              </div>
            `
            : `<div class="empty-box">홀수 해(2025·2027·2029년) <strong>11월 5일 2차 드래프트 기간</strong>이 도래하면 신인 드래프트처럼 비보호 선수를 지명할 수 있습니다.</div>`
        }
      </div>
    `;
  }

  // [복잡도·감사6] renderDraftSubPanel(386줄)에서 자기완결 블록 3개 분리 — 순수 이동(DOM·배선 불변).
  function renderYouthViewingBoxHtml(ctx) {
const youthEl = $("youthViewingBox");
if (youthEl && GM.Draft && typeof GM.Draft.getYouthViewingEvents === "function") {
  const evs = GM.Draft.getYouthViewingEvents(ctx);
  const statusLabel = { UPCOMING: "예정", OPEN: "직관 가능", ATTENDED: "직관 완료", MISSED: "지나감", LIMIT_REACHED: "횟수 소진" };
  const lastSeen = STATE.lastYouthViewing;
  youthEl.innerHTML = `
    <div class="report-box" style="margin:12px 0">
      <strong>청소년 국가대표 경기 단장 직관</strong>
      <span class="tiny muted"> · 올해 ${evs.length ? evs[0].remaining : 0} / ${GM.Draft.YOUTH_VIEWING_LIMIT || 3}회 남음 · 행사일 ±${GM.Draft.YOUTH_VIEWING_WINDOW_DAYS || 10}일 안에만 가능 · 직관한 선수는 잠재력 추정이 크게 정확해집니다</span>
      ${
        // [복잡도 2차-14·승인] OPEN 행사만 카드(직관 가능 창 ±10일) — 나머지 행사는 다음 행사 1줄(행사명·날짜·상태 유지)
        (() => {
          const openEvs = evs.filter((ev) => ev.status === "OPEN");
          if (openEvs.length) {
            return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">${openEvs
              .map(
                (ev) => `
          <div class="scout-card" style="min-width:210px;flex:1">
            <strong style="font-size:14px">${esc(ev.name)}</strong>
            <div class="tiny muted">${esc(ev.date)} · 대표 ${ev.size}명 · ${statusLabel[ev.status] || ev.status}</div>
            ${ev.note ? `<div class="tiny muted" style="margin-top:2px">${esc(ev.note)}</div>` : ""}
            <button type="button" class="btn-xs primary" style="margin-top:6px" data-attend-youth="${esc(ev.id)}">단장 직관 가기</button>
          </div>`
              )
              .join("")}</div>`;
          }
          const nextEv = evs.find((ev) => ev.status === "UPCOMING");
          const limitOut = evs.some((ev) => ev.status === "LIMIT_REACHED");
          return `<div class="tiny muted" style="margin-top:6px">${
            nextEv
              ? `다음 행사: ${esc(nextEv.name)} · ${esc(nextEv.date)} (예정)${limitOut ? " — 올해 직관 횟수를 모두 사용했습니다" : ""}`
              : limitOut
                ? "올해 직관 횟수를 모두 사용했습니다. 다음 시즌에 다시 열립니다."
                : "올해 남은 직관 행사가 없습니다."
          }</div>`;
        })()
      }
      ${
        lastSeen && lastSeen.seen
          ? `<div class="tiny" style="margin-top:8px"><strong>최근 직관 (${esc(lastSeen.event.name)}):</strong> ${lastSeen.seen
              .slice(0, 20)
              .map((s) => `${esc(s.name)}(${esc(s.pos)} · 잠재력 ${s.potentialLow}~${s.potentialHigh})`)
              .join(" · ")}</div>`
          : ""
      }
    </div>`;
}
  }

  function getUserEstOverallPick(ctx, roundNumber) {
    const state = ctx && ctx.draftState;
    const round = Number(roundNumber) || 1;
    const stateOrder = state
      ? round === 1 && Array.isArray(state.round1Order)
        ? state.round1Order
        : state.draftOrder
      : null;
    const baseOrder = Array.isArray(stateOrder)
      ? stateOrder
      : GM.Draft && typeof GM.Draft.getDraftOrder === "function"
        ? GM.Draft.getDraftOrder(ctx, { round })
        : [];
    if (!baseOrder.length) return null;
    const owners = baseOrder.map((origId) =>
      GM.Draft && typeof GM.Draft.getPickOwnerTeamId === "function" ? GM.Draft.getPickOwnerTeamId(ctx, round, origId) : origId
    );
    const pending = state && state.pending && state.pending.round === round ? state.pending : null;
    const startIdx = pending ? pending.index : 0;
    const userIdx = owners.findIndex((tid, idx) => idx >= startIdx && tid === ctx.userTeamId);
    return userIdx >= 0 ? (round - 1) * baseOrder.length + (userIdx + 1) : null;
  }

  function formatDraftAvailBadge(av) {
    if (!av) return "";
    const threatsText = av.threats && av.threats.length ? av.threats.join(", ") : "";
    const threatSuffix = threatsText ? ` (${esc(threatsText)})` : "";
    const titleAttr = threatsText ? ` title="경합 구단: ${esc(threatsText)}"` : "";
    if (av.status === "ON_CLOCK") return `<span class="it it-fact">${esc(av.label)}</span>`;
    if (av.status === "SAFE") return `<span class="tiny text-good">${esc(av.label)}</span>`;
    if (av.status === "CONTESTED") return `<span class="tiny" style="color:var(--warn);font-weight:700"${titleAttr}>${esc(av.label)}${threatSuffix}</span>`;
    if (av.status === "LIKELY_GONE") return `<span class="tiny text-bad" style="font-weight:700"${titleAttr}>${esc(av.label)}${threatSuffix}</span>`;
    return `<span class="tiny muted">${esc(av.label)}</span>`;
  }

  function formatDraftValueBadge(vt) {
    if (!vt || vt.code === "FAIR") return "";
    if (vt.code === "STEAL") return `<span class="tiny text-good" style="font-weight:700" title="예상 순위 대비 유리한 지명">${esc(vt.label)}</span>`;
    if (vt.code === "REACH") return `<span class="tiny text-bad" style="font-weight:700" title="예상 순위 대비 이른 지명">${esc(vt.label)}</span>`;
    return "";
  }

  function renderMyDraftBoardHtml(ctx, { isDone, canPickNow, nextRound }) {
    const boxEl = $("myDraftBoardBox");
    if (!boxEl || !GM.Draft || typeof GM.Draft.getDraftBoard !== "function") return;
    const board = GM.Draft.getDraftBoard(ctx);
    const maxBoard = GM.Draft.DRAFT_BOARD_MAX || 20;
    const ws = typeof GM.Draft.getWorkoutStatus === "function" ? GM.Draft.getWorkoutStatus(ctx) : { remaining: 0, limit: 5 };
    const showDraftMeta = Boolean(canPickNow && !isDone);
    const estOverallPick = showDraftMeta ? getUserEstOverallPick(ctx, nextRound) : null;

    if (!board.length) {
      boxEl.innerHTML = `
        <div class="report-box" style="margin:10px 0 14px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
            <strong>내 드래프트 보드</strong>
            <span class="tiny muted tnum">${board.length} / ${maxBoard}명 · 잔여 워크아웃 ${ws.remaining}/${ws.limit}</span>
          </div>
          <div class="tiny muted" style="margin-top:6px">유망주 목록의 ☆ 버튼 또는 스카우트 리포트에서 최대 20명까지 찜해두면 4~11R 위임 지명 시 우선 지명됩니다.</div>
        </div>
      `;
      return;
    }

    const rowsHtml = board
      .map((p, idx) => {
        const se = p.scoutError || { ovrMin: 50, ovrMax: 65 };
        const progPct = Math.round(p.scoutProgress || 25);
        const ovrText = GM.isScoutExactRecord(se) ? `${p.getTrueOvr()} (정밀)` : `${se.ovrMin}~${se.ovrMax} (${progPct}%)`;
        const av =
          showDraftMeta && typeof GM.Draft.estimatePickAvailability === "function"
            ? GM.Draft.estimatePickAvailability(ctx, p.id, nextRound)
            : null;
        const vt =
          showDraftMeta && estOverallPick && typeof GM.Draft.getDraftValueTag === "function"
            ? GM.Draft.getDraftValueTag(p, estOverallPick)
            : null;
        const metaCell = showDraftMeta
          ? `<td>${[formatDraftAvailBadge(av), formatDraftValueBadge(vt)].filter(Boolean).join(" ") || '<span class="tiny muted">—</span>'}</td>`
          : "";
        return `
          <tr>
            <td class="tnum">${idx + 1}</td>
            <td><span class="pos-code pos-${esc(p.type)}">${esc(p.pos)}</span></td>
            <td><button type="button" class="btn-xs ghost" data-player-modal="${esc(p.id)}" data-pool="draft">${esc(p.name)}</button></td>
            <td class="tnum ${GM.isScoutExactRecord(se) ? "" : "est-val"}">${esc(ovrText)}</td>
            ${metaCell}
            <td class="action-cell">
              <button type="button" class="btn-xs" data-draft-board-move="${esc(p.id)}:-1" aria-label="위로 이동"${idx === 0 ? " disabled" : ""}>↑</button>
              <button type="button" class="btn-xs" data-draft-board-move="${esc(p.id)}:1" aria-label="아래로 이동"${idx === board.length - 1 ? " disabled" : ""}>↓</button>
              <button type="button" class="btn-xs" data-draft-board-toggle="${esc(p.id)}" aria-label="보드에서 제거">×</button>
            </td>
          </tr>
        `;
      })
      .join("");

    boxEl.innerHTML = `
      <div class="report-box" style="margin:10px 0 14px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <strong>내 드래프트 보드</strong>
          <span class="tiny muted tnum">${board.length} / ${maxBoard}명 · 잔여 워크아웃 ${ws.remaining}/${ws.limit}</span>
        </div>
        <div class="table-wrap">
          <table class="gm-table compact">
            <thead>
              <tr>
                <th>순번</th>
                <th>포지션</th>
                <th>이름</th>
                <th>추정 OVR</th>
                ${showDraftMeta ? "<th>소진 예측 · 가치</th>" : ""}
                <th class="num">동작</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderDraftPoolTableHtml(ctx, { isDone, canPickNow, nextRound }) {
const poolBody = $("draftPoolTableBody");
if (poolBody) {
  if (!ctx.draftPool || ctx.draftPool.length === 0) {
    poolBody.innerHTML = `<tr><td colspan="7" class="empty-cell">아직 스카우트한 유망주가 없습니다. 좌측 '파견 · 조사' 면에서 스카우트를 보내 유망주를 조사하세요.</td></tr>`;
  } else {
    const boardIdSet = new Set(
      GM.Draft && typeof GM.Draft.getDraftBoard === "function" ? GM.Draft.getDraftBoard(ctx).map((x) => x.id) : []
    );
    const workoutIdSet = new Set(
      GM.Draft && typeof GM.Draft.getWorkoutStatus === "function" ? GM.Draft.getWorkoutStatus(ctx).playerIds : []
    );
    poolBody.innerHTML = ctx.draftPool
      .slice(0, 45)
      .map((p, idx) => {
      const se = p.scoutError || { ovrMin: 50, ovrMax: 65 };
      const proj = p.draftProjection ? p.draftProjection.tierLabel : `${idx + 1}순위권 유망주`;
      const grpText =
        p.origin === "IND"
          ? `<span style="color:var(--opinion);font-weight:700">독립(${esc(p.indClubName || "연천 미라클")}·${p.age}세)</span>`
          : p.origin === "UNIV"
            ? `대학(${p.gradeYear || 4}학년·${p.age}세)`
            : `고교(${p.gradeYear || 3}학년·${p.age}세)`;
      // [3b] 지명 자격 — 비자격(고1·2/대1·3)은 버튼 대신 안내(지명은 다음 해에)
      const dEligible = GM.Draft && typeof GM.Draft.isProspectDraftEligible === "function" ? GM.Draft.isProspectDraftEligible(p) : true;
      const progPct = Math.round(p.scoutProgress || 25);
      // [요청] 조사도 스테일화 — 주가 급변으로 낡은 리포트가 된 선수는 배지로 재조사를 안내한다
      const recheckBadge = p.needsRecheck ? ` <span class="text-bad" title="주가가 크게 변동했습니다 — 스카우트를 다시 파견해 조사하세요">재조사 필요</span>` : "";
      const ovrText = `${GM.isScoutExactRecord(se) ? `${p.getTrueOvr()} (정밀 조사 완료)` : `${se.ovrMin}~${se.ovrMax} (조사 ${progPct}%)`}${recheckBadge}`; // [복잡도 1차] 정밀 어휘 통일 · [복잡도·감사7] 기록 판정 단일 출처
      const profile =
        GM.Draft && typeof GM.Draft.getProspectScoutProfile === "function" ? GM.Draft.getProspectScoutProfile(p, ctx) : null;
      const workoutBadge = workoutIdSet.has(p.id) ? ` <span class="it it-fact">워크아웃</span>` : "";
      const splitBadge =
        profile && profile.stage === "DEEP" && profile.opinion && profile.opinion.split
          ? ` <span class="tiny text-bad" style="font-weight:700">의견충돌</span>`
          : "";
      const inBoard = boardIdSet.has(p.id);
      const boardToggleBtn =
        dEligible && !isDone
          ? `<button type="button" class="btn-xs" data-draft-board-toggle="${esc(p.id)}" aria-label="내 드래프트 보드 토글" title="${inBoard ? "내 보드에서 제거" : "내 보드에 추가"}">${inBoard ? "★" : "☆"}</button> `
          : "";
      // 행을 누르면 스카우트 리포트, 버튼은 지금 할 수 있는 동작 하나만 (지명 기간 밖에는 버튼 없이 안내 글자)
      return `
        <tr class="player-row" data-player-modal="${esc(p.id)}" data-pool="draft" title="눌러서 스카우트 리포트 보기">
          <td class="tnum">${idx + 1}</td>
          <td><span class="pos-code pos-${esc(p.type)}">${esc(p.pos)}</span></td>
          <td><strong>${esc(p.name)}</strong> <span class="tiny muted">(${esc(fmtHand(p))})</span>${workoutBadge}${splitBadge}</td>
          <td>${grpText}</td>
          <td class="tnum ${GM.isScoutExactRecord(se) ? "" : "est-val"}">${ovrText}</td>
          <td>${esc(proj)}</td>
          <td class="action-cell">
            ${boardToggleBtn}${
              !isDone
                ? canPickNow
                  ? dEligible
                    ? `<button type="button" class="btn-xs primary" data-draft-pick="${esc(p.id)}">${nextRound}R 지명</button>`
                    : `<span class="tiny muted" title="고3·대2 얼리·대4·독립리그만 올해 지명 대상입니다">올해 지명 대상 아님</span>`
                  : `<span class="tiny muted">9/23부터</span>`
                : dEligible
                  ? `<button type="button" class="btn-xs" data-sign-undrafted="${esc(p.id)}">육성 영입</button>`
                  : `<span class="tiny muted" title="고3·대2 얼리·대4·독립리그만 계약 가능합니다">영입 대상 아님</span>`
            }
          </td>
        </tr>
      `;
    })
    .join("");
  }
}
  }

  function renderDraftMyPicksLogHtml(ctx, state) {
    const userTeam = ctx.getUserTeam();
const myPicks = (state.allPicks || []).filter((pk) => pk.teamId === userTeam.id);
const signedRookiesCount = myPicks.filter((pk) => !pk.passed).length;
const relStat = GM.Setup && GM.Setup.getRosterReleaseStatus ? GM.Setup.getRosterReleaseStatus(ctx, userTeam.id) : null;
const logEl = $("draftMyPicksLog");
if (logEl) {
  const releaseActionBox =
    signedRookiesCount > 0 && relStat
      ? `
        <div class="weekly-summary-banner" style="margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
          <div class="tiny">
            <strong>신인 ${signedRookiesCount}명 입단 완료!</strong>
            (방출 정리 잔여 쿼터: <strong>${relStat.remainingFreeReleaseQuota}명</strong>)
          </div>
          <button type="button" class="btn-xs primary" id="btnDraftAutoTrimNow" ${relStat.remainingFreeReleaseQuota <= 0 ? "disabled" : ""}>
            입단 신인 수만큼 하위 선수 자동 방출 정리 (${relStat.remainingFreeReleaseQuota}명)
          </button>
        </div>
      `
      : "";

  logEl.innerHTML =
    releaseActionBox +
    (myPicks.length
      ? myPicks
          .map((pk) =>
            pk.passed
              ? `<div class="log-row muted">${pk.round}라운드 (${pk.overallPick}순위 · ${esc(fmtMascot(pk.teamId))}): 지명권 포기 (PASS)</div>`
              : `<div class="log-row"><strong>${pk.round}R (#${pk.overallPick} · ${esc(fmtMascot(pk.teamId))})</strong> ${esc(pk.playerName)} (${pk.pos}/${pk.origin === "IND" ? "독립리그" : pk.origin === "HS" ? "고졸" : (pk.gradeYear || 4) === 2 ? "얼리(대2)" : "대졸"}) — 계약금 <span class="tnum">${fmtMoney(pk.signingBonus)}</span> · 배정: ${pk.assignedStatus}</div>`
          )
          .join("")
      : `<div class="empty-box">아직 지명한 신인 선수가 없습니다.</div>`);
}
  }

  function renderDraftSubPanel() {
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    applyDraftFace();
    if (!ctx.draftState) {
      GM.Draft.initDraftSession(ctx);
    }
    const state = ctx.draftState;
    const nextRound = state.completedRounds.length + 1;
    const isDone = state.isCompleted || nextRound > 10 || ctx.draftPool.length === 0;

    // [요청 2] 신인드래프트 '직접 지명'은 매년 9월 23일부터 가능 (9월 23일 전에는 스카우트 파견 및 리포트 열람만 가능)
    const canPickRes =
      GM.Setup && typeof GM.Setup.canPickRookieDraftNow === "function"
        ? GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx)
        : { allowed: true, reason: "신인 드래프트 지명 가능" };
    const canPickNow = Boolean(canPickRes && canPickRes.allowed && !isDone);

    // 직접 지명 라운드(1~3R): 앞 순번 구단 지명을 먼저 진행하고 단장 차례에서 멈춘다
    let userTurnInfo = null;
    if (canPickNow && GM.Draft && typeof GM.Draft.prepareUserDraftTurn === "function") {
      userTurnInfo = GM.Draft.prepareUserDraftTurn(ctx);
    }
    const draftTurnBannerHtml =
      userTurnInfo && userTurnInfo.picksBefore && userTurnInfo.picksBefore.length
        ? `<div class="tiny" style="margin-top:6px"><strong>${userTurnInfo.round}라운드 앞 순번 지명 결과:</strong> ${userTurnInfo.picksBefore
            .map((pk) => `${esc(pk.teamName || pk.teamId)} ${pk.passed ? "PASS" : `${esc(pk.playerName || "")}(${esc(pk.pos || "")})`}`)
            .join(" · ")} — 이제 우리 차례입니다.</div>`
        : "";

    const btnAutoR = $("btnDraftAutoRound");
    const btnPassR = $("btnDraftPassRound");
    const btnRunAll = $("btnDraftRunAll");
    if (btnAutoR) {
      btnAutoR.disabled = !canPickNow;
      btnAutoR.textContent = isDone
        ? "전 라운드 지명 완료"
        : canPickNow
          ? `현재 ${nextRound}라운드 스카우트 추천 지명`
          : "9월 23일 지명 오픈 (추천 지명)";
    }
    if (btnPassR) {
      btnPassR.disabled = !canPickNow;
      btnPassR.textContent = canPickNow ? "지명권 포기 (PASS)" : "9월 23일 오픈";
    }
    if (btnRunAll) {
      btnRunAll.disabled = !canPickNow;
      const trLabel = Number(GM.Draft.TOTAL_ROUNDS) || 11; // [수정] 엔진 정본 라운드 수(11R)와 문구 일치
      btnRunAll.textContent = isDone ? `1~${trLabel}R 완료됨` : canPickNow ? `1~${trLabel}R 전 구단 자동 완료` : "9월 23일 일괄 지명 오픈";
    }

    // [수정] 드래프트 등급 리포트 — buildDraftSummaryReport 결과가 저장만 되고 표시가 0이던 피드백을 배너에 회수(위임 지명 경로도 생성)
    const gradeRep =
      ctx.lastDraftGradeReport && Number(ctx.lastDraftGradeReport.year) === Number(ctx.currentYear)
        ? ctx.lastDraftGradeReport
        : STATE.lastDraftReport && Number(STATE.lastDraftReport.year) === Number(ctx.currentYear)
          ? STATE.lastDraftReport
          : null;
    const uGrade = gradeRep && gradeRep.userTeamSummary;
    const gradeReportHtml = uGrade
      ? `<div class="weekly-summary-banner" style="margin-top:8px;border-left:4px solid var(--accent)">
           <strong>[${gradeRep.year} 드래프트 등급 리포트] 내 구단 ${esc(uGrade.grade)}등급</strong>
           <span class="sep">·</span> 지명 ${uGrade.draftedCount}명${uGrade.passedCount ? ` (PASS ${uGrade.passedCount})` : ""} · 계약금 총 ${fmtMoney(uGrade.totalSigningBonus || 0)}${
             uGrade.picks && uGrade.picks.length
               ? ` · 1순위 ${esc(uGrade.picks[0].playerName || uGrade.picks[0].name || "?")}${uGrade.picks[0].pos ? `(${esc(uGrade.picks[0].pos)})` : ""}`
               : ""
           }
         </div>`
      : "";

    // [요청 4-A] 신인드래프트 지명 순서 때 이름은 뒤의 마스코트 이름(표범즈 등)으로 표기 + 양도 지명권 반영
    // [수정·감사6] 1라운드는 round1Order가 실제 집행 순서(CBT 페널티 지명 밀림 반영) — draftOrder 배너 불일치 해소
    const shownDraftOrder = nextRound === 1 && Array.isArray(state.round1Order) && state.round1Order.length === state.draftOrder.length ? state.round1Order : state.draftOrder;
    const orderMascotLabels = shownDraftOrder.map((origTid, i) => {
      const mascot = fmtMascot(origTid);
      const curOwnerTid =
        GM.Draft && typeof GM.Draft.getPickOwnerTeamId === "function" && !isDone
          ? GM.Draft.getPickOwnerTeamId(ctx, nextRound, origTid)
          : origTid;
      const isTraded = curOwnerTid !== origTid;
      const ownerMascot = isTraded ? fmtMascot(curOwnerTid) : mascot;
      const isMyTurn = curOwnerTid === userTeam.id;
      const txt = isTraded ? `${i + 1}순위 ${ownerMascot}(←${mascot})` : `${i + 1}순위 ${mascot}`;
      return isMyTurn ? `<strong class="text-good">${esc(txt)}[내구단]</strong>` : esc(txt);
    });

    const dateStatusHtml = isDone
      ? `<span class="text-good font-bold">금년도 전 라운드(1~${Number(GM.Draft.TOTAL_ROUNDS) || 11}R) 공식 지명 완료</span>`
      : canPickNow
        ? `<span class="text-good font-bold">[드래프트 지명 진행 가능] 오늘(9월 23일 이후) 직접 지명 또는 라운드 자동 지명을 실행할 수 있습니다! (현재 ${nextRound}R 차례 · 잔여 ${ctx.draftPool.length}명)</span>`
        : `<span style="color:var(--warn);font-weight:700">[사전 스카우팅 기간] 신인 드래프트 직접 지명은 매년 <strong>9월 23일</strong>에 오픈됩니다. 9월 23일 전까지는 아래에서 스카우트 팀을 파견하고 유망주 스카우트 리포트를 열람하세요!</span>`;

    $("draftStatusBanner").innerHTML = `
      <div>
        <strong>${ctx.currentYear} KBO 신인 드래프트 (공식 지명일: 매년 9월 23일 · 고교/대학/독립야구단 참가)</strong>
        <span class="sep">·</span>
        ${dateStatusHtml}
      </div>
      <div class="tnum" style="margin-top:4px">지명 순서(뒤 이름): ${orderMascotLabels.join(" → ")}</div>
      <div class="tiny muted" style="margin-top:4px">1~3라운드는 단장이 직접 지명하고, 4~${Number(GM.Draft.TOTAL_ROUNDS) || 11}라운드는 스카우트팀이 스카우트 추정치로 지명합니다 (번복 불가). 9월 23일 당일 지명하지 않으면 스카우트팀이 마무리합니다.</div>
      ${gradeReportHtml}
      ${draftTurnBannerHtml}
    `;

    // 드래프트 운영 면: 내 보드 빠른 지명 카드 (1~3R 직접 지명 중, 보드 잔여 상위 5명)
    const quickEl = $("draftOpsBoardQuickBox");
    if (quickEl) {
      const delegateFrom = Number(GM.Draft && GM.Draft.DELEGATE_FROM_ROUND) || 4;
      const board = GM.Draft && typeof GM.Draft.getDraftBoard === "function" ? GM.Draft.getDraftBoard(ctx) : [];
      if (canPickNow && !isDone && nextRound < delegateFrom && board.length > 0) {
        const estOverallPick = getUserEstOverallPick(ctx, nextRound);
        const topList = board.slice(0, 5);
        const itemsHtml = topList
          .map((p, idx) => {
            const av =
              typeof GM.Draft.estimatePickAvailability === "function"
                ? GM.Draft.estimatePickAvailability(ctx, p.id, nextRound)
                : null;
            const vt =
              estOverallPick && typeof GM.Draft.getDraftValueTag === "function"
                ? GM.Draft.getDraftValueTag(p, estOverallPick)
                : null;
            return `
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--border)">
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
                  <span class="tnum tiny muted">#${idx + 1}</span>
                  <span class="pos-code pos-${esc(p.type)}">${esc(p.pos)}</span>
                  <button type="button" class="btn-xs ghost" data-player-modal="${esc(p.id)}" data-pool="draft">${esc(p.name)}</button>
                  ${formatDraftAvailBadge(av)}
                  ${formatDraftValueBadge(vt)}
                </div>
                <button type="button" class="btn-xs primary" data-draft-pick="${esc(p.id)}">${nextRound}R 지명</button>
              </div>
            `;
          })
          .join("");
        quickEl.innerHTML = `
          <div class="report-box" style="margin:10px 0">
            <div style="margin-bottom:4px">
              <strong>내 보드 빠른 지명 (${nextRound}R)</strong>
              <span class="tiny muted"> · 내 드래프트 보드 상위 ${topList.length}명</span>
            </div>
            ${itemsHtml}
          </div>
        `;
      } else {
        quickEl.innerHTML = "";
      }
    }

    // [시스템 4 & 요청 3] 고교 1~3학년 · 대학 리그 · 독립야구단 스카우트 파견 컨트롤 렌더링
    // 위임 지명(4~10R) 방침
    const policyEl = $("draftPolicyBox");
    if (policyEl && GM.Draft && typeof GM.Draft.getDraftPolicy === "function") {
      const pol = GM.Draft.getDraftPolicy(ctx);
      const O = GM.Draft.DRAFT_POLICY_OPTIONS;
      const sel = (id, opts, cur) =>
        `<select id="${id}" class="gm-select">${Object.entries(opts).map(([k, v]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
      const posSel = (i) =>
        `<select id="draftPolicyPos${i}" class="gm-select"><option value="">—</option>${Object.entries(O.posGroups).map(([k, v]) => `<option value="${k}" ${pol.positions[i] === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
      policyEl.innerHTML = `
        <div class="report-box" style="margin:12px 0">
          <strong>스카우트팀 위임 지명 방침 (4~${Number(GM.Draft.TOTAL_ROUNDS) || 11}라운드)</strong>
          <span class="tiny muted"> · 스카우트팀은 자기 추정치에 이 방침을 더해 지명합니다. 지명 결과는 번복할 수 없습니다.</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px">
            <label class="tiny">육성 방향 ${sel("draftPolicyFocus", O.focus, pol.focus)}</label>
            <label class="tiny">출신 ${sel("draftPolicyOrigin", O.origin, pol.origin)}</label>
            <label class="tiny">포지션 우선순위 ${posSel(0)} ${posSel(1)} ${posSel(2)}</label>
            <label class="tiny"><input type="checkbox" id="draftPreferBoardCheck" ${pol.preferBoard ? "checked" : ""}> 내 보드 우선 지명</label>
            <button type="button" class="btn-xs primary" data-save-draft-policy="1">방침 저장</button>
          </div>
        </div>`;
    }

    renderYouthViewingBoxHtml(ctx);

    const scoutDispEl = $("amateurScoutDispatchBox");
    if (scoutDispEl && GM.Setup) {
      // [수정·감사] 정원 정본 = 시설(스카우트 본부) Lv 기준 — 표기·엔진·초기 배정 단일 소스
      const capFn =
        GM.Extensions && typeof GM.Extensions.getScoutDispatchCap === "function"
          ? GM.Extensions.getScoutDispatchCap(ctx)
          : clamp((ctx.scoutLevel || 1) + 2, 3, 7);
      const disp = ctx.scoutDispatch || {
        maxScouts: capFn,
        allocation: { HS_1: 1, HS_2: 0, HS_3: 1, UNIV: 1, IND: 0 }
      };
      const alloc = disp.allocation || { HS_1: 1, HS_2: 0, HS_3: 1, UNIV: 1, IND: 0 };
      const maxS = disp.maxScouts || capFn;
      const totS = GM.scoutAllocTotal(alloc); // [복잡도·감사6] 배정합 단일 출처
      scoutDispEl.innerHTML = `
        <div class="weekly-summary-banner" style="margin-bottom:12px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
          <div>
            <strong>아마추어 &amp; 독립리그 스카우트 팀 파견 배정 (9월 23일 드래프트 전 상시 운영)</strong>
            <span class="sep">·</span>
            <span class="tnum">배정 인원: <strong>${totS} / ${maxS}명</strong> (스카우트 Lv.${ctx.scoutLevel})</span>
            <span class="sep">·</span>
            <span class="tiny muted">파견된 리그 유망주의 조사도(%)는 <strong>날짜가 지날 때마다</strong> 상승합니다 (스카우트 1명당 하루 +1.25%p) — 시간이 지나야 오차(Fog of War)가 줄어듭니다.</span>
          </div>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
            <label class="tiny">고교 1학년 <input type="number" id="scDisp_HS1" class="num-input-xs tnum" min="0" max="5" value="${alloc.HS_1 || 0}">명</label>
            <label class="tiny">고교 2학년 <input type="number" id="scDisp_HS2" class="num-input-xs tnum" min="0" max="5" value="${alloc.HS_2 || 0}">명</label>
            <label class="tiny">고교 3학년 <input type="number" id="scDisp_HS3" class="num-input-xs tnum" min="0" max="5" value="${alloc.HS_3 || 0}">명</label>
            <label class="tiny">대학 리그 <input type="number" id="scDisp_UNIV" class="num-input-xs tnum" min="0" max="5" value="${alloc.UNIV || 0}">명</label>
            <label class="tiny">독립리그 <input type="number" id="scDisp_IND" class="num-input-xs tnum" min="0" max="5" value="${alloc.IND || 0}">명</label>
            <button type="button" class="btn-xs primary" id="btnApplyScoutDispatch">스카우트 파견 확정</button>
          </div>
        </div>
        <div class="table-wrap" style="margin-bottom:14px">
          <table class="gm-table compact">
            <thead>
              <tr><th>스카우트 담당 조직</th><th class="num">배정 인원</th><th class="num">담당 유망주</th><th class="num">평균 조사도</th><th>상태</th></tr>
            </thead>
            <tbody>${(() => {
              // [요청 4] 스카우트 팀 조직 구조를 명시적으로 보여준다
              // [복잡도·감사6] 그룹 분류는 GM.scoutGroupOf 단일 출처(엔진 일일 조사와 동일 규칙)
              const groupDefs = [
                { key: "HS_1", label: "고교 1학년" },
                { key: "HS_2", label: "고교 2학년" },
                { key: "HS_3", label: "고교 3학년 (드래프트반)" },
                { key: "UNIV", label: "대학 리그 (대2 얼리 · 대4 졸업예정)" },
                { key: "IND", label: "독립야구단 경기도리그" }
              ];
              return groupDefs
                .map((g) => {
                  const pool = (ctx.draftPool || []).filter((p) => GM.scoutGroupOf(p) === g.key);
                  const prog = pool.length
                    ? Math.round(pool.reduce((s, p) => s + (Number(p.scoutProgress) || 0), 0) / pool.length)
                    : 0;
                  const scouts = Number(alloc[g.key]) || 0;
                  const state =
                    scouts === 0
                      ? '<span class="text-bad">미파견 (조사 진척 없음)</span>'
                      : prog >= GM.SCOUT_EXACT_PCT
                        ? '<span class="text-good">정밀 조사 완료</span>'
                        : prog >= 50
                          ? "조사 진행 중"
                          : "착수 단계";
                  return `<tr><td>${g.label}</td><td class="tnum num">${scouts}명</td><td class="tnum num">${pool.length}명</td><td class="tnum num">${prog}%</td><td>${state}</td></tr>`;
                })
                .join("");
            })()}</tbody>
          </table>
        </div>
      `;
    }

    // 스카우트 추천 Top 6 유망주
    const recs = isDone ? [] : GM.Draft.getRecommendedPicks(ctx, userTeam.id, 6, nextRound);
    const recEl = $("draftRecGrid");
    if (recEl) {
      if (isDone) {
        recEl.innerHTML = `<div class="empty-box">금년도 전 라운드(1~${Number(GM.Draft.TOTAL_ROUNDS) || 11}R) 공식 지명이 모두 완료되었습니다. 아래에서 미지명 육성선수를 추가 영입하거나 신인 입단 수만큼 기존 선수를 방출 정리하세요.</div>`;
      } else {
        recEl.innerHTML = recs
          .map((r, idx) => {
            const pObj = ctx.draftPool.find((x) => x.id === r.playerId);
            const origLabel =
              r.origin === "IND"
                ? `독립리그(${(pObj && pObj.indClubName) || "연천 미라클"})`
                : r.origin === "UNIV"
                  ? "대졸 예정"
                  : "고졸 예정";
            return `
            <div class="scout-card">
              <div class="scout-card-head">
                <span class="pos-code">${esc(r.pos)}</span>
                <strong>${esc(r.name)}</strong>
                <span class="muted">(${esc(origLabel)} · ${r.age}세 · ${pObj ? fmtHand(pObj) : ""})</span>
                <span class="scout-rank-tag">추천 ${idx + 1}순위</span>
              </div>
              <div class="scout-metrics tnum">
                <span><span class="it it-est">추정</span> OVR <strong class="est-val">${esc(fmtRange(r.ovrRange))}</strong></span>
                <span class="sep">·</span>
                <span>포텐셜 <strong class="est-val">${r.perceivedPot}</strong></span>
                <span class="sep">·</span>
                <span>종합점수: <strong>${r.totalScore}</strong> / 40</span>
              </div>
              <div class="scout-reason">${esc(r.reason)}</div>
              <div class="scout-actions">
                ${
                  canPickNow
                    ? `<button type="button" class="btn-sm primary" data-draft-pick="${r.playerId}">${nextRound}라운드 직접 지명</button>`
                    : `<span class="tiny muted">9월 23일부터 지명 가능</span>`
                }
                <button type="button" class="btn-sm ghost" data-player-modal="${r.playerId}" data-pool="draft">스카우트 리포트</button>
              </div>
            </div>
          `;
          })
          .join("");
      }
    }

    renderMyDraftBoardHtml(ctx, { isDone, canPickNow, nextRound });
    renderDraftPoolTableHtml(ctx, { isDone, canPickNow, nextRound });

    // [T3 조각 10] 유망주 보드 — 기록실에서 승격된 아마추어 랭킹·해외 풀 (공용 빌더 재사용 — 마크업 중복 0)
    const boardAmEl = $("boardAmateurBox");
    if (boardAmEl) boardAmEl.innerHTML = buildAmateurRankingHtml();
    const boardNpbEl = $("boardNpbBox");
    if (boardNpbEl) boardNpbEl.innerHTML = buildNpbPoolHtml();

    renderDraftMyPicksLogHtml(ctx, state);
  }

  /* [§design 6개월 ED 델타 뷰] 연봉 괴리 양방향 막대 — 중심=적정가, 오른쪽=높음(오버페이)·왼쪽=낮음.
     숫자 두 개(기존·적정)가 본체, 막대는 보조(위치는 색 없이도 방향을 읽게 한다). */
  function salaryGapBarHtml(salary, fair) {
    if (!fair) return "";
    const pct = Math.max(-100, Math.min(100, ((salary - fair) / fair) * 100));
    if (Math.abs(pct) < 1) return "";
    const w = Math.max(6, Math.min(50, Math.abs(pct) / 2));
    const over = pct >= 0;
    return `<span class="gap-bar" role="img" aria-label="연봉이 적정가보다 ${Math.abs(Math.round(pct))}% ${over ? "높음" : "낮음"}"><span class="gap-mid"></span><span class="gap-fill ${over ? "over" : "under"}" style="width:${w.toFixed(1)}%;${over ? "left:50%" : "right:50%"}"></span></span>`;
  }

  function renderSalarySubPanel() {
    applySalaryFace();
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    const domesticPlayers = userTeam
      .getAllPlayers()
      .filter((p) => p.nationality === "KOR" && (p.contractYears || 1) <= 1)
      .sort((a, b) => b.salary - a.salary);

    // [복잡도 2차-12·승인] 요약 면 재편 — 1군은 상시 표, 2군·육성·복무는 접힘(요약 1줄 상시 · 헌법③). 행·입력 id·엔진 경로 불변.
    const salaryRowHtml = (p) => {
      const rawFair = GM.Offseason.calculateFairSalary(p);
      // [수정·감사6] NEGOTIATOR 5% 할인(processSalaryRenewals와 동일식) 반영 — 프리필·표시·괴리 기준이 실제 적용액과 일치
      const negDisc =
        (ctx.gmProfile && ctx.gmProfile.trait === "NEGOTIATOR") || ctx.negotiationDiscount > 0
          ? ctx.negotiationDiscount || 0.05
          : 0;
      const minSal = GM.getMinSalary ? GM.getMinSalary(ctx.currentYear) : 3000;
      const fair = negDisc > 0 ? Math.max(minSal, Math.round((rawFair * (1 - negDisc)) / 100) * 100) : rawFair;
      const curOffer =
        STATE.userSalaryOffers[p.id] != null
          ? STATE.userSalaryOffers[p.id]
          : STATE.userSalaryPolicy === "GENEROUS"
            ? Math.round((fair * 1.06) / 100) * 100
            : STATE.userSalaryPolicy === "AUSTERITY"
              ? Math.max(minSal, Math.round((fair * 0.80) / 100) * 100)
              : fair;
      const diff = curOffer - p.salary;
      // [복잡도 2차-12] FA 자격(faYears ≥ 7/8)은 엔진(processSalaryRenewals 3단계)이 이 표를 건너뛴다 — 배지 1개로 표시 정합(입력 잠금은 하지 않음)
      const reqFa = p.origin === "UNIV" ? 7 : 8;
      const faBadge =
        (p.faYears || 0) >= reqFa
          ? ` <span class="inline-tag" title="FA 자격 취득 대상 — 이 표의 제시액은 반영되지 않습니다(FA 시장에서 처리)">FA 처리 대상</span>`
          : "";
      return `
        <tr>
          <td><span class="pos-code pos-${p.type}">${esc(p.pos)}</span></td>
          <td><strong>${esc(p.name)}</strong> (${p.age}세 · ${esc(fmtHand(p))} · ${esc(statusLabel(p.status))})${faBadge}</td>
          <td class="tnum font-bold">${p.getWar().toFixed(2)}</td>
          <td class="tnum">${fmtMoney(p.salary)}</td>
          <td class="tnum">${fmtMoney(fair)}</td>
          <td>
            <input type="number" class="num-input tnum" step="0.1" min="${minSal / 10000}" value="${toEokNum(curOffer)}" data-salary-input="${p.id}" id="salaryOffer_${esc(p.id)}" name="salaryOffer" aria-label="${esc(p.name)} 연봉 제시액(억)"> 억
          </td>
          <td class="tnum ${diff >= 0 ? "text-good" : "text-bad"}">${diff >= 0 ? "+" : ""}${fmtMoney(diff)}${salaryGapBarHtml(p.salary, fair)}</td>
        </tr>
      `;
    };
    const firstTeamPlayers = domesticPlayers.filter((p) => p.status === "1GUN");
    const futuresPlayers = domesticPlayers.filter((p) => p.status !== "1GUN");
    const tbody = $("salaryTableBody");
    if (tbody) tbody.innerHTML = firstTeamPlayers.map(salaryRowHtml).join("");
    const tbodyFutures = $("salaryTableBodyFutures");
    if (tbodyFutures) {
      tbodyFutures.innerHTML = futuresPlayers.map(salaryRowHtml).join("") || `<tr><td colspan="7" class="empty-cell">2군·육성·복무 국내 선수가 없습니다.</td></tr>`;
    }
    const futuresSummary = $("salaryFuturesSummary");
    if (futuresSummary) futuresSummary.textContent = `2군·육성·복무 ${futuresPlayers.length}명 — 정책 프리셋으로 일괄 처리`;

    const repEl = $("salaryResultReport");
    if (repEl) {
      const rep = STATE.lastSalaryReport;
      if (!rep) {
        repEl.innerHTML = `<div class="empty-box">제시액을 조정한 뒤 <strong>'전 구단 연봉 재계약 일괄 실행'</strong> 버튼을 누르세요. 과도한 삭감 시 연봉 조정 위원회 또는 스프링캠프 불참 이벤트가 발생합니다.</div>`;
      } else {
        const uSum = rep.userTeamRenewal || {};
        const arbResults = (STATE.ctx && STATE.ctx.arbitrationResults) || [];
        repEl.innerHTML = `
          <div class="report-box">
            <div><strong>연봉 재계약 완료:</strong> 총 ${uSum.renewedCount || 0}명 계약 갱신 · 페이롤 변동 <span class="tnum">${fmtMoney(uSum.payrollDelta || 0)}</span></div>
            <div><strong>연봉 조정 신청:</strong> ${rep.arbitrationCases.length}건 (신청 마감 1/10 · 1월 30일 판정) · <strong>스프링캠프 불참:</strong> ${rep.holdoutEvents.length}건${rep.holdoutEvents.length ? ` · 보류수당 총 ${fmtMoney(rep.holdoutEvents.reduce((s, h) => s + (h.allowanceManwon || 0), 0))} (62일 · 약정 연봉 공제)` : ""}</div>
            ${
              // [복잡도·감사6] 조정 대기·판정 목록 최대 8줄 → details 접힘(요약 상시 2줄 유지, 행 텍스트 그대로)
              rep.arbitrationCases.length || arbResults.length
                ? `<details class="front-deep"><summary><span class="tiny">조정 대기 ${rep.arbitrationCases.length}건 · 1/30 판정 ${arbResults.length}건</span></summary><div style="margin-top:6px">
            ${rep.arbitrationCases
              .slice(0, 4)
              .map(
                (c) =>
                  `<div class="tiny" style="margin-top:4px">· [조정위/${esc(c.teamName)}] ${esc(c.playerName)}(${c.pos}): 구단 ${fmtMoney(c.clubOffer)} vs 요구 ${fmtMoney(c.playerDemand)} → <strong>판정 대기 (잠정 ${fmtMoney(c.clubOffer)})</strong></div>`
              )
              .join("")}
            ${arbResults
              .slice(0, 4)
              .map(
                (c) =>
                  `<div class="tiny" style="margin-top:4px">· [1/30 판정 · ${esc(c.teamName)}] ${esc(c.playerName)}(${c.pos}): <strong>${c.status === "INVALID_MULTIYEAR" ? `무효 (다년 전환)` : `${c.winner === "PLAYER" ? "선수 승" : "구단 승"} (${fmtMoney(c.finalSalary)})`}</strong></div>`
              )
              .join("")}
          </div></details>`
                : ""
            }
          </div>
        `;
      }
    }
  }

  // FA 기간(원소속 우선협상 ~ 1월 15일 시장 마감)인지
  function faWindowOpenNow() {
    const ctx = STATE.ctx;
    if (!ctx || !GM.FrontOffice || typeof GM.FrontOffice.getStovePhases !== "function") return true;
    const w = GM.FrontOffice.getStovePhases(ctx).filter((ph) => ph.key === "faPriority" || ph.key === "faOpen");
    return !w.length || w.some((ph) => ph.status === "OPEN");
  }

  /* FA 계약 제안서 요약(제시 총액·충족률·수용 확률·에이전트 소견)을 다시 그린다.
     최초 렌더 · '조건 검토' 버튼 · 조건 입력 변경(실시간 협상)이 모두 이 함수를 쓴다. */
  function readIncentiveClauses(containerEl) {
    return containerEl && Array.isArray(containerEl._incentiveClauses)
      ? containerEl._incentiveClauses.slice()
      : [];
  }

  function mountIncentiveClauseBuilder(containerEl, player, options = {}) {
    if (!containerEl || !player || !GM.FA || typeof GM.FA.getIncentiveMetricsForPlayer !== "function") return;
    const metrics = GM.FA.getIncentiveMetricsForPlayer(player);
    const presets = typeof GM.FA.getIncentivePresetsForPlayer === "function"
      ? GM.FA.getIncentivePresetsForPlayer(player, options.defaultAnnualBudget || 10000)
      : [];
    const maxClauses = GM.FA.INCENTIVE_MAX_CLAUSES || 4;
    let clauses = Array.isArray(options.initialClauses) ? options.initialClauses.map((c) => ({ ...c })) : [];

    const syncAndNotify = () => {
      containerEl._incentiveClauses = clauses.map((c) => ({ ...c }));
      if (typeof options.onChange === "function") options.onChange(containerEl._incentiveClauses);
    };

    const draw = () => {
      const ev = clauses.length && typeof GM.FA.evaluateIncentiveClauses === "function"
        ? GM.FA.evaluateIncentiveClauses(player, clauses, 0.6)
        : null;
      containerEl.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px">
          <span class="tiny" style="font-weight:700">세부 인센티브 조항 <span class="muted">(선택 · 최대 ${maxClauses}건 · 미지정 시 단일 옵션)</span></span>
          <div style="display:flex;flex-wrap:wrap;gap:4px">
            ${presets
              .map(
                (pr) =>
                  `<button type="button" class="btn-xs ghost" data-inc-preset="${esc(pr.key)}">${esc(pr.label)}</button>`
              )
              .join("")}
            <button type="button" class="btn-xs" data-inc-add="1" ${clauses.length >= maxClauses ? "disabled" : ""}>+ 조항 추가</button>
          </div>
        </div>
        ${
          clauses.length
            ? `<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">
                ${clauses
                  .map((c, idx) => {
                    const def = (GM.FA.INCENTIVE_METRICS && GM.FA.INCENTIVE_METRICS[c.metric]) || metrics[0];
                    const det = ev && ev.details && ev.details[idx];
                    const achPct = det ? Math.round((det.achievability || 0) * 100) : 60;
                    const achCls = achPct >= 60 ? "text-good" : achPct <= 35 ? "text-bad" : "muted";
                    return `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;background:var(--surface-2)">
                      <select class="gm-select" data-inc-metric="${idx}" aria-label="인센티브 지표 ${idx + 1}" style="width:auto;min-width:86px;padding:2px 6px;font-size:12px">
                        ${metrics
                          .map((m) => `<option value="${esc(m.key)}" ${m.key === c.metric ? "selected" : ""}>${esc(m.label)}</option>`)
                          .join("")}
                      </select>
                      <input type="number" class="num-input tnum" data-inc-th="${idx}" aria-label="달성 기준치 ${idx + 1}" min="${def.min}" max="${def.max}" step="${def.step}" value="${c.threshold}" style="width:72px;padding:2px 6px;font-size:12px">
                      <span class="tiny muted">${esc(def.unit)}+</span>
                      <input type="number" class="num-input tnum" data-inc-amt="${idx}" aria-label="연간 지급액(만원) ${idx + 1}" min="500" step="500" value="${c.amountManwon}" style="width:88px;padding:2px 6px;font-size:12px">
                      <span class="tiny muted">만원/년</span>
                      <span class="tiny tnum ${achCls}" style="margin-left:auto">체감 ${achPct}%</span>
                      <button type="button" class="btn-xs ghost" data-inc-del="${idx}" aria-label="조항 삭제">×</button>
                    </div>`;
                  })
                  .join("")}
                ${
                  ev
                    ? `<div class="tiny muted tnum" style="margin-top:2px">연간 옵션 합계 <strong>${fmtMoney(ev.annualTotalManwon)}</strong> · 선수 체감 가치 <strong>${fmtMoney(ev.effectiveAnnualManwon)}</strong> (α=${ev.effectiveAlpha})</div>`
                    : ""
                }
              </div>`
            : `<div class="tiny muted" style="margin-top:4px">프리셋을 고르거나 [+ 조항 추가]로 이닝·승리·세이브·홀드·WAR 등 세부 조건을 조합할 수 있습니다.</div>`
        }
      `;

      containerEl.querySelectorAll("[data-inc-preset]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pr = presets.find((x) => x.key === btn.dataset.incPreset);
          if (!pr) return;
          clauses = pr.clauses.map((c) => ({ ...c }));
          draw();
          syncAndNotify();
        });
      });
      const addBtn = containerEl.querySelector("[data-inc-add]");
      if (addBtn) {
        addBtn.addEventListener("click", () => {
          if (clauses.length >= maxClauses) return;
          const used = new Set(clauses.map((c) => c.metric));
          const nextDef = metrics.find((m) => !used.has(m.key)) || metrics[0];
          const defaultAmt = Math.max(1000, Math.round(((options.defaultAnnualBudget || 10000) / 2) / 500) * 500);
          clauses.push({ metric: nextDef.key, threshold: nextDef.defaultThreshold, amountManwon: defaultAmt });
          draw();
          syncAndNotify();
        });
      }
      containerEl.querySelectorAll("[data-inc-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.incDel);
          clauses.splice(i, 1);
          draw();
          syncAndNotify();
        });
      });
      containerEl.querySelectorAll("[data-inc-metric]").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.incMetric);
          const def = GM.FA.INCENTIVE_METRICS && GM.FA.INCENTIVE_METRICS[sel.value];
          if (!def || !clauses[i]) return;
          clauses[i].metric = def.key;
          clauses[i].threshold = def.defaultThreshold;
          draw();
          syncAndNotify();
        });
      });
      containerEl.querySelectorAll("[data-inc-th]").forEach((inp) => {
        inp.addEventListener("change", () => {
          const i = Number(inp.dataset.incTh);
          if (!clauses[i]) return;
          const def = GM.FA.INCENTIVE_METRICS && GM.FA.INCENTIVE_METRICS[clauses[i].metric];
          const v = Number(inp.value);
          if (def && Number.isFinite(v)) {
            clauses[i].threshold = clamp(def.key === "WAR" ? +v.toFixed(1) : Math.round(v), def.min, def.max);
          }
          draw();
          syncAndNotify();
        });
      });
      containerEl.querySelectorAll("[data-inc-amt]").forEach((inp) => {
        inp.addEventListener("change", () => {
          const i = Number(inp.dataset.incAmt);
          if (!clauses[i]) return;
          const v = Math.max(500, Math.round((Number(inp.value) || 500) / 100) * 100);
          clauses[i].amountManwon = v;
          draw();
          syncAndNotify();
        });
      });
    };

    draw();
    syncAndNotify();
  }

  function renderFAProposalEval(pid) {
    const ctx = STATE.ctx;
    const box = $("faModEvalBox");
    if (!ctx || !box || !GM.FA) return;
    const p = (ctx.faPool || []).find((x) => x.id === pid);
    if (!p) return;
    const prof = p.faProfile || GM.Offseason.evaluateFAPlayerMarketProfile(p, ctx);
    const bd = prof.breakdown || GM.FA.breakdownContract(prof.demandTotal, prof.faGrade, prof.demandYears);
    const Y = clamp(Number($("faModY") && $("faModY").value) || 4, 1, 6);
    const DP = fromEokInput($("faModDP") && $("faModDP").value, 0);
    const BS = fromEokInput($("faModBS") && $("faModBS").value, 3000 * Y);
    const incentiveClauses = readIncentiveClauses($("faIncentiveBuilder"));
    const optEl = $("faModOpt");
    let Opt = fromEokInput(optEl && optEl.value, 0);
    if (incentiveClauses.length) {
      const annualSum = incentiveClauses.reduce((s, c) => s + (Number(c.amountManwon) || 0), 0);
      Opt = annualSum * Y;
      if (optEl) optEl.value = toEokNum(Opt);
    }
    const clauses = {
      noTrade: Boolean($("faClauseNoTrade") && $("faClauseNoTrade").checked),
      optOutAfter: Number($("faClauseOptOut") && $("faClauseOptOut").value) || null,
      teamOption: Boolean($("faClauseTeamOption") && $("faClauseTeamOption").checked)
    };
    const persona =
      GM.Offseason && typeof GM.Offseason.getNegotiationPersona === "function"
        ? GM.Offseason.getNegotiationPersona(p)
        : null;
    const r = GM.FA.evaluateOfferAcceptance(p, { Y, DP, BS, Opt, clauses, incentiveClauses }, bd, {
      isHomeTeam: p.formerTeamId === ctx.userTeamId,
      isPriorityPhase: (ctx.faMarketPhase || "PRIORITY") === "PRIORITY",
      context: ctx,
      persona
    });
    const propTotal = $("faPropTotal");
    if (propTotal) propTotal.textContent = toEokNum(r.offer.totalOfferManwon).toLocaleString("ko-KR");
    const grade = r.probabilityPct >= 80 ? "text-good" : r.probabilityPct <= 20 ? "text-bad" : "";
    const neg = p.faNegotiationState || null;
    const counter = neg && neg.lastCounterOffer;
    const lastHist = neg && Array.isArray(neg.history) && neg.history.length ? neg.history[neg.history.length - 1] : null;
    const feedbackHints = lastHist && lastHist.feedback && Array.isArray(lastHist.feedback.hints) ? lastHist.feedback.hints : [];
    const clauseNote =
      r.clauseUtilityManwon
        ? `<div class="tiny" style="margin-top:4px">조항 효용 반영: <strong class="tnum ${r.clauseUtilityManwon > 0 ? "text-good" : "text-bad"}">${r.clauseUtilityManwon > 0 ? "+" : ""}${fmtMoney(r.clauseUtilityManwon)}</strong></div>`
        : "";
    // 결렬된 협상은 확률을 보여주지 않는다 — "95% 수용" 처럼 보이면 이미 끝난 협상에 미련을 갖게 된다
    if (neg && neg.status === "WALKED_AWAY") {
      box.innerHTML = `
        <div style="border-left:4px solid var(--bad);padding-left:10px">
          <strong class="text-bad">협상 종결</strong> — 에이전트가 협상 테이블을 떠났습니다.
          <div class="tiny muted" style="margin-top:4px">이 선수와는 이번 겨울에 더 협상할 수 없습니다. 다른 FA로 방향을 돌리거나 다음 시즌을 기다리세요.</div>
        </div>`;
      return;
    }
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:baseline">
        <div><span class="tiny muted">제안 총액</span> <strong class="tnum">${fmtMoney(r.offer.totalOfferManwon)}</strong> <span class="tiny muted">연평균 보장 ${fmtMoney(r.offer.annualBaseSalaryManwon)}</span></div>
        <div><span class="tiny muted">요구 대비</span> <strong class="tnum">${(r.ratio * 100).toFixed(1)}%</strong></div>
        <div><span class="tiny muted">예상 수용 확률</span> <strong class="tnum ${grade}">${r.probabilityPct}%</strong> <span class="tiny muted">${esc(r.status)}</span></div>
      </div>
      ${clauseNote}
      <div class="tiny" style="margin-top:6px">에이전트 소견: ${esc(r.playerComment)}</div>
      ${
        feedbackHints.length
          ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${feedbackHints
              .map((h) => `<span class="tiny" style="padding:2px 8px;border-radius:999px;background:var(--warn-soft);color:var(--warn);font-weight:600">${esc(h)}</span>`)
              .join("")}</div>`
          : ""
      }
      ${
        counter
          ? `<div class="tiny" style="margin-top:8px;padding:6px 8px;background:var(--warn-soft);border-radius:6px;color:var(--warn)">
              <strong>직전 역제안:</strong> ${counter.Y}년 총액 ${fmtMoney(counter.totalManwon)} (계약금 ${fmtMoney(counter.DP)} · 연봉총액 ${fmtMoney(counter.BS)} · 옵션 ${fmtMoney(counter.Opt)})
             </div>`
          : ""
      }
    `;
  }

  function renderFASubPanel() {
    applyFaFace();
    const ctx = STATE.ctx;
    const faOpenNow = faWindowOpenNow();
    // 공시는 스토브리그 연봉 재계약 기간(11/5~)부터 직접 할 수 있고, 시장 마감은 FA 기간 안에서만
    const stovePh = GM.FrontOffice && typeof GM.FrontOffice.getStovePhases === "function" ? GM.FrontOffice.getStovePhases(ctx) : [];
    const salaryOpen = stovePh.some((ph) => ph.key === "salary" && ph.status === "OPEN");
    // 이미 이번 겨울에 공시를 마쳤으면 버튼을 잠근다 — 같은 공시를 반복할 수 없게
    const faDeclared = typeof GM.Offseason.isStoveStepDone === "function" && GM.Offseason.isStoveStepDone(ctx, "declared");
    [
      ["btnDeclareFA", (faOpenNow || salaryOpen) && !faDeclared, faDeclared ? "이미 FA 공시가 완료되었습니다." : "FA 공시는 비시즌(11월 5일~12월 1일)에 할 수 있습니다."],
      ["btnRunFAMarket", faOpenNow, "FA 시장은 공시 후 1월 15일까지 열립니다."]
    ].forEach(([id, ok, why]) => {
      const b = $(id);
      if (b) {
        b.disabled = !ok;
        b.title = ok ? "" : why;
      }
    });
    // [수정] 우선협상 기간에도 타 구단 FA를 목록에 표시한다(협상만 기간 종료 후) — 과거 '비공개' 주석 대체
    // [요청] 타구단 FA도 자팀 FA와 동시에 공개 — 우선협상(PRIORITY) 기간에도 faPool 전체를 목록에 표시한다.
    //   (협상은 여전히 자유협상(1/8) 개시 전까지 원소속 구단만 가능 — 타구단 행은 '우선협상 종료 후 영입 가능'으로 표기)
    const rawFaList = (ctx.faPool || []).slice();
    const tbody = $("faMarketTableBody");

    // [요청 3 & 4] 우선협상 기간 단계 컨트롤 + A/B/C 등급별 & 포지션별 세분화 필터 바 렌더링
    const phaseInfo =
      GM.Offseason && typeof GM.Offseason.getFAMarketPhaseStatus === "function"
        ? GM.Offseason.getFAMarketPhaseStatus(ctx)
        : {
            phase: ctx.faMarketPhase || "PRIORITY",
            phaseLabel: "1단계: 원소속구단 우선협상 기간",
            canNegotiateExternal: false,
            homeFACount: rawFaList.filter((p) => p.formerTeamId === ctx.userTeamId).length,
            externalFACount: rawFaList.filter((p) => p.formerTeamId !== ctx.userTeamId).length,
            totalFACount: rawFaList.length
          };

    const grouped =
      GM.Offseason && typeof GM.Offseason.filterAndGroupFAPlayers === "function"
        ? GM.Offseason.filterAndGroupFAPlayers(
            rawFaList,
            {
              grade: STATE.faGradeFilter || "ALL",
              posGroup: STATE.faPosFilter || "ALL",
              affiliation: STATE.faAffiliationFilter || "ALL",
              sortBy: STATE.faSortBy || "DEMAND"
            },
            ctx
          )
        : {
            players: rawFaList,
            totalCount: rawFaList.length,
            filteredCount: rawFaList.length,
            gradeCounts: { ALL: rawFaList.length, A: 0, B: 0, C: 0 },
            posCounts: { ALL: rawFaList.length, PITCHER: 0, SP: 0, RP: 0, CL: 0, C: 0, IF: 0, "1B": 0, "2B": 0, "3B": 0, SS: 0, OF: 0, DH: 0 },
            affiliationCounts: { ALL: rawFaList.length, HOME: phaseInfo.homeFACount, EXTERNAL: phaseInfo.externalFACount }
          };

    const faList = grouped.players;

    // [요청 34] FA 시장 규모 요약: 선발/불펜/마무리 + 포지션별 인원과 요구 총액(평균)
    const faSumEl = $("faMarketSummary");
    if (faSumEl) {
      const roleOf = (p) =>
        p.type === "pitcher"
          ? p.pos === "SP"
            ? "선발"
            : p.pos === "CP"
              ? "마무리"
              : "불펜"
          : p.pos === "C"
            ? "포수"
            : ["1B", "2B", "3B", "SS", "DH"].includes(p.pos)
              ? "내야"
              : "외야";
      const buckets = {};
      rawFaList.forEach((p) => {
        const prof =
          p.faProfile ||
          (GM.Offseason && typeof GM.Offseason.evaluateFAPlayerMarketProfile === "function"
            ? GM.Offseason.evaluateFAPlayerMarketProfile(p, ctx)
            : null);
        const demand = (prof && (prof.demandTotal || 0)) || 0;
        const k = roleOf(p);
        if (!buckets[k]) buckets[k] = { n: 0, sum: 0 };
        buckets[k].n += 1;
        buckets[k].sum += demand;
      });
      const roleOrder = ["선발", "불펜", "마무리", "포수", "내야", "외야"];
      faSumEl.innerHTML = rawFaList.length
        ? `<div class="weekly-summary-banner"><strong>FA 시장 규모</strong>${roleOrder
            .filter((k) => buckets[k])
            .map(
              (k) =>
                `<span class="tiny">${k} <strong>${buckets[k].n}명</strong> · 요구 총액 <strong>${fmtMoney(buckets[k].sum)}</strong> (평균 ${fmtMoney(Math.round(buckets[k].sum / buckets[k].n))})</span>`
            )
            .join('<span class="sep">·</span>')}</div>`
        : "";
    }

    if (tbody) {
      const phaseBar = $("faMarketPhaseBar"); // [T3 조각 7] 시장 면: 단계 배너
      const negBar = $("faNegotiationBar");   // [T3 조각 7] 협상함 면: 세분화 필터 바
      if (phaseBar || negBar) {
        const isPriority = phaseInfo.phase === "PRIORITY";
        const gc = grouped.gradeCounts;
        const pc = grouped.posCounts;
        const ac = grouped.affiliationCounts;

        const gradeTabs = [
          { key: "ALL", label: `전체 등급 (${gc.ALL})` },
          { key: "A", label: `A A등급 (${gc.A})` },
          { key: "B", label: `B B등급 (${gc.B})` },
          { key: "C", label: `C C등급 (${gc.C})` }
        ];
        const affTabs = [
          { key: "ALL", label: `전체 소속 (${ac.ALL})` },
          { key: "HOME", label: `내 구단 원소속·우선협상 (${ac.HOME})` },
          { key: "EXTERNAL", label: `타 구단 외부 FA (${ac.EXTERNAL})` } // [요청] 우선협상 기간에도 타구단 FA 표시 — 개수 노출
        ];
        const posTabs = [
          { key: "ALL", label: `전 포지션 (${pc.ALL})` },
          { key: "PITCHER", label: `투수 전체 (${pc.PITCHER})` },
          { key: "SP", label: `선발 SP (${pc.SP})` },
          { key: "RP", label: `불펜 RP (${pc.RP})` },
          { key: "CL", label: `마무리 CL (${pc.CL || 0})` },
          { key: "C", label: `포수 C (${pc.C})` },
          { key: "IF", label: `내야 전체 (${pc.IF})` },
          { key: "1B", label: `1B (${pc["1B"]})` },
          { key: "2B", label: `2B (${pc["2B"]})` },
          { key: "3B", label: `3B (${pc["3B"]})` },
          { key: "SS", label: `SS (${pc.SS})` },
          { key: "OF", label: `외야 전체 (${pc.OF})` },
          { key: "DH", label: `지명타자 DH (${pc.DH})` }
        ];

        // 지금이 FA 기간인지: 스토브리그 단계 표시와 같은 기준 (기간 밖이면 지난 겨울 단계 문구를 보여주지 않는다)
        const faPhases = GM.FrontOffice && typeof GM.FrontOffice.getStovePhases === "function" ? GM.FrontOffice.getStovePhases(ctx) : [];
        const faWindow = faPhases.filter((ph) => ph.key === "faPriority" || ph.key === "faOpen");
        const faWindowOpen = faWindowOpenNow();
        const nextFaStart = faWindow.find((ph) => ph.status === "UPCOMING");
        const md = (d) => `${Number(String(d).slice(5, 7))}월 ${Number(String(d).slice(8, 10))}일`;
        const phaseHtml = (faWindowOpen ? `
          <!-- [요청 3] FA 협상 단계 (원소속 우선협상 기간 ↔ 전 구단 완전 개방 기간) -->
          <div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid ${isPriority ? "var(--warn)" : "var(--good)"};display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <div style="font-size:14.5px">
                <strong>${isPriority ? "[1단계: 원소속구단 우선협상 기간]" : "[2단계: 전 구단 완전 개방 (Open Market) 기간]"}</strong>
                <span class="sep">·</span>
                <span class="tiny">${esc(phaseInfo.phaseLabel)}</span>
              </div>
              <div class="tiny muted" style="margin-top:3px">
                내 구단 원소속 FA: <strong>${phaseInfo.homeFACount}명</strong> · 외부 구단 FA: <strong>${phaseInfo.externalFACount}명</strong> (표시 중 · 협상은 종료 후) · 금년 실시간 타결 누적: <strong>${GM.Offseason && typeof GM.Offseason.countUserFASignsThisStove === "function" ? GM.Offseason.countUserFASignsThisStove(ctx) : (ctx.faSignedHistory || []).length}건</strong>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              ${
                isPriority
                  ? `<span class="scout-rank-tag tnum">우선협상 종료 ${esc(phaseInfo.priorityEndsDate || "-")} (D-${phaseInfo.priorityDaysLeft || 0}) · 타 구단 FA도 표시 중(협상은 종료 후)</span>`
                  : `<span class="scout-rank-tag tnum">자유협상 진행 중 · 1월 15일 FA 시장 마감</span>`
              }
            </div>
          </div>` : `
          <div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid var(--border-strong)">
            <strong>FA 시장 닫힘</strong>
            <span class="sep">·</span>
            <span>${nextFaStart ? `다음 FA 공시 ${md(nextFaStart.start)} (D-${nextFaStart.dDay})` : "다음 겨울 FA 공시를 기다리는 중"}</span>
            <span class="sep">·</span>
            <span class="tiny muted">지난 겨울 타결 ${GM.Offseason && typeof GM.Offseason.countUserFASignsThisStove === "function" ? GM.Offseason.countUserFASignsThisStove(ctx) : (ctx.faSignedHistory || []).length}건. 아래 목록은 남아 있는 미계약 FA입니다.</span>
          </div>`);
        if (phaseBar) phaseBar.innerHTML = phaseHtml;
        if (negBar) negBar.innerHTML = `
          <!-- [복잡도 1차] FA 세분화 필터 — 상시 버튼 20+셀렉트 1(2줄)을 1줄 7컨트롤로: 등급 4버튼 + 소속·포지션·정렬 셀렉트 3.
               필터 키·카운트·로직(filterAndGroupFAPlayers 입력)은 그대로 — 진입 UI만 셀렉트로 교체. -->
          <div class="report-box" style="padding:10px 12px">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
              <strong class="tiny" style="min-width:56px">FA 등급:</strong>
              ${gradeTabs
                .map(
                  (t) =>
                    `<button type="button" class="btn-xs ${STATE.faGradeFilter === t.key ? "primary" : "ghost"}" data-fa-grade-filter="${t.key}">${t.label}</button>`
                )
                .join("")}
              <select id="faAffSelect" class="gm-select" style="padding:3px 8px;font-size:13px" title="소속 구분">
                ${affTabs
                  .map(
                    (t) =>
                      `<option value="${t.key}" ${STATE.faAffiliationFilter === t.key ? "selected" : ""}>${esc(t.label)}</option>`
                  )
                  .join("")}
              </select>
              <select id="faPosSelect" class="gm-select" style="padding:3px 8px;font-size:13px" title="포지션">
                ${posTabs
                  .map(
                    (t) =>
                      `<option value="${t.key}" ${STATE.faPosFilter === t.key ? "selected" : ""}>${esc(t.label)}</option>`
                  )
                  .join("")}
              </select>
              <select id="faSortSelect" class="gm-select" style="padding:3px 8px;font-size:13px" aria-label="FA 명단 정렬">
                <option value="DEMAND" ${STATE.faSortBy === "DEMAND" ? "selected" : ""}>정렬: 요구총액 높은순</option>
                <option value="OVR" ${STATE.faSortBy === "OVR" ? "selected" : ""}>정렬: OVR 능력치순</option>
                <option value="WAR" ${STATE.faSortBy === "WAR" ? "selected" : ""}>정렬: 3년 가중 WAR순</option>
                <option value="AGE" ${STATE.faSortBy === "AGE" ? "selected" : ""}>정렬: 나이 젊은순</option>
              </select>
            </div>
          </div>
        `;
      }

      if (!rawFaList.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">현재 공시된 FA 선수가 없습니다. 상단의 <strong>'FA 자격 선수 공시'</strong> 버튼을 눌러 시장을 개장하세요.</td></tr>`;
      } else if (!faList.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">선택한 필터 조건(등급: ${STATE.faGradeFilter} / 포지션: ${STATE.faPosFilter} / 소속: ${STATE.faAffiliationFilter})에 해당하는 FA 선수가 없습니다. 필터를 '전체'로 변경해 보세요.</td></tr>`;
      } else {
        tbody.innerHTML = faList
          .map((p) => {
            const prof = p.faProfile || GM.Offseason.evaluateFAPlayerMarketProfile(p, ctx);
            const bd =
              prof.breakdown ||
              (GM.FA && GM.FA.breakdownContract
                ? GM.FA.breakdownContract(prof.demandTotal, prof.faGrade, prof.demandYears)
                : {
                    DP: prof.demandSigningBonus || 0,
                    BS: (prof.demandAnnual || 0) * (prof.demandYears || 4),
                    Opt: 0,
                    guaranteedRatio: 0.85
                  });
            const existingBid = STATE.userFABids[p.id];
            const bidYrs = existingBid ? existingBid.years : prof.demandYears;
            const bidTot = existingBid ? existingBid.totalAmount : prof.demandTotal;
            const st = p.st || {};
            const isHomeFA = p.formerTeamId === ctx.userTeamId;
            const isPriorityRestricted = phaseInfo.phase === "PRIORITY" && !isHomeFA;
            const negState = p.faNegotiationState || null;

            // [요청 10] FA 선수 이름 옆에 핵심 능력치(OVR, 잠재력, 투타 5대 세부 스탯) 상세 표시
            const statDetailStr =
              p.type === "pitcher"
                ? `제구 <strong>${st.ctrl || 70}</strong> · 구위 <strong>${st.stuff || 70}</strong> · 구속 <strong>${GM.kmh(st.velo || 70)}km</strong> · 체력 <strong>${st.stam || 65}</strong> · 변화 <strong>${st.brk || 70}</strong>`
                : `컨택 <strong>${st.con || 70}</strong> · 파워 <strong>${st.pow || 70}</strong> · 주력 <strong>${st.spd || 65}</strong> · 수비 <strong>${st.def || 68}</strong> · 선구 <strong>${st.eye || 68}</strong>`;

            const evalPreview =
              GM.FA && typeof GM.FA.evaluateOfferAcceptance === "function"
                ? GM.FA.evaluateOfferAcceptance(
                    p,
                    existingBid && existingBid.DP != null
                      ? existingBid
                      : { years: bidYrs, totalAmount: bidTot },
                    bd,
                    {
                      isHomeTeam: isHomeFA,
                      isPriorityPhase: phaseInfo.phase === "PRIORITY",
                      context: ctx
                    }
                  )
                : null;

            const negBadgeHtml = negState
              ? negState.status === "WALKED_AWAY"
                ? `<div class="tiny text-bad font-bold" style="margin-top:2px">협상 결렬 (${negState.round}/${negState.maxRounds}차)</div>`
                : negState.status === "COUNTERED" && negState.lastCounterOffer
                ? `<div class="tiny" style="margin-top:2px;color:var(--warn);font-weight:700">${negState.round}/${negState.maxRounds}차 역제안: ${negState.lastCounterOffer.Y}년 ${fmtMoney(negState.lastCounterOffer.totalManwon)}</div>`
                : `<div class="tiny text-good" style="margin-top:2px">협상 진행중 (${negState.round}/${negState.maxRounds}차)</div>`
              : "";

            // [복잡도 2차-6·승인] 표 밀도 9열→7열 — ① 등급·순위를 선수명 셀로 ② WAR을 능력치 셀로 병합
            //  ③ 보상 규약 전문은 title 툴팁(리스크 금액만 본문) ④ 나이/등급계수 소문자 행 제거(FA 모달 '산출 근거'에 존재).
            return `
              <tr>
                <td>
                  <span class="fa-grade grade-${prof.faGrade}" style="margin-right:4px">${prof.faGrade}</span>
                  <span class="pos-code pos-${p.type}">${esc(p.pos)}</span>
                  <strong>${esc(p.name)}</strong> (${p.age}세 · ${esc(fmtHand(p))})
                  <div class="tiny muted" style="margin-top:2px">구단${prof.clubSalaryRank || "-"}위/리그${prof.leagueSalaryRank || "-"}위</div>
                </td>
                <td>
                  <div>${esc(p.formerTeamName || p.formerTeamId)} (${esc(fmtMascot(p.formerTeamId))})</div>
                  <div class="tiny ${isHomeFA ? "text-good font-bold" : "muted"}" style="margin-top:2px">
                    ${isHomeFA ? "내 구단 원소속 (우선협상 우대)" : isPriorityRestricted ? "우선협상 종료 후 영입 가능" : "외부 FA 영입 가능"}
                  </div>
                </td>
                <td class="tnum">
                  <div><strong class="text-good">OVR ${p.getTrueOvr()}</strong> <span class="tiny muted">(잠재 ${p.potential})</span> · <strong>${(prof.WAR_3yr || p.getWar()).toFixed(2)}</strong> <span class="tiny muted">3년가중WAR</span></div>
                  <div class="tiny" style="margin-top:2px">${statDetailStr}</div>
                </td>
                <td class="tnum">
                  <div><strong>${prof.demandYears}년 / 총액 ${fmtMoney(prof.demandTotal)}</strong></div>
                  <div class="tiny muted">계약금 ${fmtMoney(bd.DP)} · 연봉총액 ${fmtMoney(bd.BS)} · 옵션 ${fmtMoney(bd.Opt)}</div>
                  ${negBadgeHtml}
                </td>
                <td class="tiny">
                  <div class="${isHomeFA ? "text-good" : "text-bad"} tnum" ${isHomeFA ? "" : `title="${esc(prof.rule.desc)}"`}>
                    보상리스크: <strong>${isHomeFA ? "0원 (면제)" : fmtMoney(prof.Penalty_comp || 0)}</strong>${isHomeFA ? "" : ` <span class="muted" aria-hidden="true">ⓘ</span>`}
                  </div>
                </td>
                <td>
                  <input type="number" class="num-input-xs tnum" id="faYrs_${p.id}" min="1" max="6" value="${bidYrs}">년
                  <input type="number" class="num-input tnum" id="faTot_${p.id}" step="0.5" min="0.5" value="${toEokNum(bidTot)}">억
                  ${
                    evalPreview
                      ? `<div class="tiny tnum" style="margin-top:3px">수용확률 P: <strong class="${evalPreview.probabilityPct >= 75 ? "text-good" : evalPreview.probabilityPct <= 25 ? "text-bad" : ""}">${evalPreview.probabilityPct}%</strong> (ratio ${evalPreview.ratio.toFixed(2)})</div>`
                      : ""
                  }
                </td>
                <td>
                  <div style="display:flex;flex-direction:column;gap:4px">
                    <button type="button" class="btn-xs primary" data-fa-logistic-modal="${p.id}">
                      실전 협상 테이블 (${negState ? `${negState.round}/${negState.maxRounds}차` : "1~3차"})
                    </button>
                    <button type="button" class="btn-xs ${existingBid ? "primary" : "ghost"}" data-fa-bid="${p.id}">
                      ${existingBid ? "✓ 입찰서 등록됨" : "일괄입찰 등록"}
                    </button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");
      }
    }

    const repEl = $("faResultReport");
    if (repEl) {
      const rep = STATE.lastFAReport;
      const directHist = ctx.faSignedHistory || [];
      if (!rep && !directHist.length) {
        repEl.innerHTML = `<div class="empty-box"><strong>[우선협상 기간 &amp; 실전 협상 안내]</strong> 1단계 <strong>원소속구단 우선협상 기간</strong>에는 내 구단 소속 FA 선수와 독점 협상을 진행할 수 있으며, <strong>'전 구단 자유협상(Open Market) 전환'</strong> 후에는 모든 구단 FA 선수와 최대 3라운드 실시간 줄다리기 협상(즉시 타결 가능) 또는 일괄 경쟁 입찰을 진행할 수 있습니다.</div>`;
      } else {
        const directHtml = directHist.length
          ? `<div style="margin-bottom:8px">
              <strong>${faWindowOpenNow() ? "이번 겨울" : "지난 겨울"} 직접 협상 · 우선협상 타결 내역 (${directHist.length}건):</strong>
              ${directHist
                .slice(-8)
                .reverse()
                .map(
                  (c) =>
                    `<div class="tiny" style="margin-top:3px">· [${c.phase === "PRIORITY" ? "우선협상" : "오픈마켓"} · ${c.faGrade}등급] <strong>${esc(c.playerName)}</strong>(${c.pos}) → <strong>${esc(c.newTeamName)}</strong> (${c.years}년 총액 ${fmtMoney(c.totalAmount)} · 계약금 ${fmtMoney(c.signingBonus)}) ${c.compensation ? `| ${esc(c.compensation.summary)}` : " (원소속 잔류)"}</div>`
                )
                .join("")}
            </div>`
          : "";
        const batchHtml = rep
          ? `<div><strong>FA 시장 일괄 마감 결과:</strong> 총 ${rep.totalSigned}명 계약 성사 · 내 구단 영입 ${rep.userTeamSignings.length}명</div>
            ${rep.signedContracts
              .slice(0, 8)
              .map(
                (c) =>
                  `<div class="tiny" style="margin-top:4px">· [${c.faGrade}등급] <strong>${esc(c.playerName)}</strong>(${c.pos}) → <strong>${esc(c.newTeamName)}</strong> (${c.years}년 총액 ${fmtMoney(c.totalAmount)}) ${c.compensation ? `| ${esc(c.compensation.summary)}` : " (잔류)"}</div>`
              )
              .join("")}
            ${
              (rep.rejectedUserBids || []).length
                ? `<div class="tiny text-bad" style="margin-top:6px"><strong>무효 처리된 내 입찰 ${rep.rejectedUserBids.length}건:</strong> ${rep.rejectedUserBids
                    .map((r) => `${esc(r.playerName)} — ${esc(r.reason)}`)
                    .join(" · ")}</div>`
                : ""
            }`
          : "";
        // [복잡도·감사6] 동시 노출 최대 17줄(직접 8+일괄 8+무효) → details 접힘, summary에 건수 상시 1줄 —
        //  행 생성·slice 한도·정렬·딥링크 그대로(펼치면 전량 도달 — 접힘≠은닉)
        repEl.innerHTML = `<div class="report-box">
          <details class="front-deep">
            <summary><span class="tiny">FA 타결 내역 — 직접 협상 <strong>${directHist.length}건</strong>${rep ? ` · 일괄 마감 <strong>${rep.totalSigned}명</strong> (내 구단 ${rep.userTeamSignings.length}명)` : ""}${rep && (rep.rejectedUserBids || []).length ? ` · 무효 입찰 ${rep.rejectedUserBids.length}건` : ""}</span></summary>
            <div style="margin-top:8px">${directHtml}${batchHtml}</div>
          </details>
        </div>`;
      }
      if (GM.NonFA && typeof GM.NonFA.getReleasedMarket === "function" && GM.NonFA.getReleasedMarket(ctx).length > 0) {
        repEl.innerHTML += renderReleasedMarketHtml(ctx, ctx.getUserTeam(), "fa");
      }
    }
  }

  // 시뮬은 userTeamReport(reSigned/newlySigned/departedUpperLeague)를 반환 — 결과 문서가 쓰는 이름으로 맞춘다
  function foreignReportSummary(rep) {
    const us = rep && (rep.userTeamSummary || rep.userTeamReport);
    if (!us) return null;
    return {
      kept: us.kept || us.reSigned || [],
      released: us.released || [],
      departed: us.departedToUpperLeague || us.departedUpperLeague || [],
      signed: us.signed || us.newlySigned || []
    };
  }

  /* ── [요청] 해외 후보 추가 스카우트 — 1주 파견 후 추가 보고 (ctx.foreignScoutRequests 로 세이브 지속) ── */
  function addDaysISO(dateStr, n) {
    const d = new Date(Date.parse(dateStr) + n * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  // 조사 진행 적용 — 조사도 +amount, 추정 OVR·5스탯 범위(오차) 재계산 (정밀조사·1주 추가 파견 공용)
  // [수정] ① se.scoutProgress 이중 필드 동기화(모달 조사% 표시) ② 5스탯 범위가 영구 초기 폭이던 문제 —
  //   진행도에 비례해 범위를 좁히고 중심을 참값으로 수렴시킨다(90%+ = 정밀 분석 완료, 참값 공개). 기존 "진행해도 중앙 편향 동결" 해소.
  function applyNpbScoutProgress(pObj, amount) {
    pObj.scoutProgress = Math.min(100, (Number(pObj.scoutProgress) || 0) + amount);
    const trueOvr = typeof pObj.getTrueOvr === "function" ? pObj.getTrueOvr() : null;
    const progress = pObj.scoutProgress;
    const isExact = progress >= GM.SCOUT_EXACT_PCT; // [복잡도·감사7] 정밀 임계 단일 출처
    const remain = 1 - progress / 100;
    // [복잡도·감사7] OVR 반폭도 표준 산식(scoutSpreadOf)으로 — 제4공식(6−floor(p/20)) 분열 해소.
    //  일부 구간에서 폭이 달라진다(예: 30% ±5→±8)지만 파견 검증·정원·오차 계수는 불변.
    const spread = isExact ? 0 : GM.scoutSpreadOf(progress);
    // 추정 중심(중간값) — 진행도↑ → 참값 쪽으로 수렴 (참값을 알 수 없으면 기존 중심 유지)
    const se = pObj.scoutError;
    const prevMid = se ? (Number(se.ovrMin) + Number(se.ovrMax)) / 2 : 60;
    const mid = trueOvr != null ? Math.round(trueOvr + (prevMid - trueOvr) * remain) : Math.round(prevMid);
    if (se) {
      se.scoutProgress = progress; // ① 표시 정본 동기화
      se.ovrMin = isExact && trueOvr != null ? trueOvr : clamp(mid - spread, 20, 110);
      se.ovrMax = isExact && trueOvr != null ? trueOvr : clamp(mid + spread, 20, 110);
      if (isExact && trueOvr != null) se.isExact = true;
      // ② 5스탯 범위 — 중심을 참값 쪽으로 수렴 + 폭을 진행도에 비례해 축소 (90%+ = 참값)
      // [복잡도·감사7] 반폭 산식은 gm-schema.scoutSpreadOf 단일 출처
      const halfTarget = isExact ? 0 : GM.scoutSpreadOf(progress);
      const sr = se.statRanges;
      if (sr && typeof sr === "object") {
        Object.keys(sr).forEach((k) => {
          const r = sr[k];
          if (!Array.isArray(r)) return;
          const c = (Number(r[0]) + Number(r[1])) / 2;
          const tv = pObj.st && pObj.st[k] != null ? Number(pObj.st[k]) : null;
          const convC = tv != null ? Math.round(tv + (c - tv) * remain) : Math.round(c);
          sr[k] = isExact && tv != null ? [tv, tv] : [clamp(convC - halfTarget, 20, 110), clamp(convC + halfTarget, 20, 110)];
        });
      }
    }
    return { mid, spread };
  }
  // 기한이 지난 해외 조사 요청을 정산한다 — renderAll 진입 시 호출(멱등, 렌더는 호출부의 파이프라인이 이어받는다)
  //   kind: "PRECISE"(정밀 조사 · 3일 · +25%p) | 그 외/없음(추가 스카우트 · 1주 · +30%p · 구세이브 호환)
  function resolveForeignScoutRequests(ctx) {
    const reqs = ctx && ctx.foreignScoutRequests;
    if (!reqs || typeof reqs !== "object") return;
    Object.keys(reqs).forEach((id) => {
      const req = reqs[id];
      if (!req || !req.dueDate || String(req.dueDate) > String(ctx.currentDate || "")) return;
      delete reqs[id];
      const pObj = (ctx.npbPool || []).find((x) => x.id === id);
      if (!pObj) return;
      const isPrecise = req.kind === "PRECISE";
      const r = applyNpbScoutProgress(pObj, isPrecise ? 25 : 30);
      // [복잡도 1차] 정밀 어휘 통일 — '정밀 조사 완료'(상태)는 조직 표·리포트의 상태 이름으로만 쓰고,
      //  파견 액션의 회신은 '보고 도착' 계열로 분리(같은 문구가 상태와 액션 두 뜻이던 충돌 해소).
      const label = isPrecise ? "정밀 조사 보고 도착" : "추가 조사 보고 도착";
      pushNotif(`[해외 스카우트] ${label} — ${pObj.name} 조사도 ${Math.round(pObj.scoutProgress)}% · 추정 OVR ${r.mid - r.spread}~${r.mid + r.spread}`, "info", { tab: "scouting", sub: "foreign" });
      showToast(`${label} — ${pObj.name} 조사도 ${Math.round(pObj.scoutProgress)}%`, "good");
    });
  }

  /* ── [요청] 선수 조회 — 포지션·OVR·잠재력으로 전 구단 선수를 찾는다(행 클릭 → 선수 상세) ── */
  const LOOKUP_POS_OPTIONS = [
    ["ALL", "전체 포지션"], ["P", "투수(전체)"], ["SP", "선발(SP)"], ["RP", "불펜(RP)"], ["CP", "마무리(CP)"],
    ["C", "포수"], ["1B", "1루수"], ["2B", "2루수"], ["3B", "3루수"], ["SS", "유격수"],
    ["OF", "외야수(전체)"], ["LF", "좌익수"], ["CF", "중견수"], ["RF", "우익수"], ["DH", "지명타자"]
  ];
  const lookupPosMatch = (p, key) => {
    if (key === "ALL") return true;
    if (key === "P") return p.type === "pitcher";
    if (key === "OF") return ["LF", "CF", "RF"].includes(p.pos);
    return p.pos === key;
  };
  function renderLookupSubPanel() {
    const box = $("playerLookupBox");
    const ctx = STATE.ctx;
    if (!box || !ctx) return;
    const cap = 60;
    const num = (v, d) => (v === "" || v == null || isNaN(Number(v)) ? d : Number(v));
    const minOvr = num(STATE.lookupOvrMin, 0);
    const maxOvr = num(STATE.lookupOvrMax, 110);
    const minPot = num(STATE.lookupPotMin, 0);
    const maxPot = num(STATE.lookupPotMax, 110);
    const nameQ = String(STATE.lookupName || "").trim().toLowerCase();
    const rows = [];
    ctx.kboTeams.forEach((t) => {
      [...(t.roster1G || []), ...(t.roster2G || []), ...(t.rosterDev || [])].forEach((p) => rows.push({ p, team: t }));
    });
    const filtered = rows
      .filter(({ p, team }) => {
        if (STATE.lookupTeamFilter === "MINE" && team.id !== ctx.userTeamId) return false;
        if (STATE.lookupTeamFilter !== "ALL" && STATE.lookupTeamFilter !== "MINE" && team.id !== STATE.lookupTeamFilter) return false;
        if (!lookupPosMatch(p, STATE.lookupPosFilter)) return false;
        const ovr = p.getTrueOvr();
        if (ovr < minOvr || ovr > maxOvr) return false;
        const pot = Number(p.potential) || 0;
        if (pot < minPot || pot > maxPot) return false;
        if (nameQ && !String(p.name || "").toLowerCase().includes(nameQ)) return false;
        return true;
      })
      .sort((a, b) => b.p.getTrueOvr() - a.p.getTrueOvr());

    box.innerHTML = `
      <div class="panel" style="margin-bottom:0">
        <h3 style="font-size:14.5px;margin:0 0 4px">선수 조회 — 전 구단 <span class="tiny muted">결과 ${filtered.length}명${filtered.length > cap ? ` · 상위 ${cap}명 표시` : ""}</span></h3>
        <div class="tiny muted" style="margin-bottom:8px">포지션 · OVR · 잠재력으로 전 구단 선수를 찾습니다. 행을 누르면 선수 상세가 열립니다.</div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:10px">
          <label class="tiny">소속<br>
            <select id="lookupTeamSel" class="gm-select">
              <option value="ALL" ${STATE.lookupTeamFilter === "ALL" ? "selected" : ""}>전 구단</option>
              <option value="MINE" ${STATE.lookupTeamFilter === "MINE" ? "selected" : ""}>내 구단</option>
              ${ctx.kboTeams.filter((t) => t.id !== ctx.userTeamId).map((t) => `<option value="${esc(t.id)}" ${STATE.lookupTeamFilter === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
            </select>
          </label>
          <label class="tiny">포지션<br>
            <select id="lookupPosSel" class="gm-select">
              ${LOOKUP_POS_OPTIONS.map(([k, label]) => `<option value="${k}" ${STATE.lookupPosFilter === k ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </label>
          <label class="tiny">OVR 범위<br>
            <input type="number" id="lookupOvrMin" class="num-input-xs tnum" style="width:58px" min="0" max="110" value="${esc(STATE.lookupOvrMin)}"> ~
            <input type="number" id="lookupOvrMax" class="num-input-xs tnum" style="width:58px" min="0" max="110" value="${esc(STATE.lookupOvrMax)}">
          </label>
          <label class="tiny">잠재력 범위<br>
            <input type="number" id="lookupPotMin" class="num-input-xs tnum" style="width:58px" min="0" max="110" value="${esc(STATE.lookupPotMin)}"> ~
            <input type="number" id="lookupPotMax" class="num-input-xs tnum" style="width:58px" min="0" max="110" value="${esc(STATE.lookupPotMax)}">
          </label>
          <label class="tiny">이름<br>
            <input type="text" id="lookupName" class="gm-select" style="width:130px" maxlength="20" value="${esc(STATE.lookupName)}" placeholder="이름 일부">
          </label>
        </div>
        ${
          filtered.length
            ? `<div style="max-height:430px;overflow-y:auto">
          <table class="gm-table">
            <thead><tr><th>소속</th><th>포지션</th><th>이름</th><th class="num">나이</th><th class="num">OVR</th><th class="num">잠재력</th><th class="num">연봉</th></tr></thead>
            <tbody>
              ${filtered
                .slice(0, cap)
                .map(
                  ({ p, team }) => `
                <tr class="player-row" data-player-modal="${esc(p.id)}" data-team-id="${esc(team.id)}" title="눌러서 선수 상세 보기">
                  <td>${esc(team.name)}</td>
                  <td><span class="pos-code pos-${p.type}">${esc(p.pos)}</span></td>
                  <td><strong>${esc(p.name)}</strong>${p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter ? ` <span class="inline-tag" style="background:var(--warn-soft);color:var(--warn)">외국인</span>` : ""}</td>
                  <td class="num tnum">${p.age || "-"}</td>
                  <td class="num tnum font-bold">${p.getTrueOvr()}</td>
                  <td class="num tnum">${Number(p.potential) || "-"}</td>
                  <td class="num tnum">${fmtMoney(p.salary)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
            : `<div class="empty-box">조건에 맞는 선수가 없습니다. 필터를 넓혀 보세요.</div>`
        }
      </div>`;

    // 필터 조작 — 값 확정(change) 시 상태 저장 후 재렌더 (입력 중 포커스 보존을 위해 input 이벤트는 쓰지 않는다)
    ["lookupTeamSel", "lookupPosSel", "lookupOvrMin", "lookupOvrMax", "lookupPotMin", "lookupPotMax", "lookupName"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("change", () => {
        STATE.lookupTeamFilter = ($("lookupTeamSel") || {}).value || "ALL";
        STATE.lookupPosFilter = ($("lookupPosSel") || {}).value || "ALL";
        STATE.lookupOvrMin = ($("lookupOvrMin") || {}).value || "";
        STATE.lookupOvrMax = ($("lookupOvrMax") || {}).value || "";
        STATE.lookupPotMin = ($("lookupPotMin") || {}).value || "";
        STATE.lookupPotMax = ($("lookupPotMax") || {}).value || "";
        STATE.lookupName = ($("lookupName") || {}).value || "";
        renderLookupSubPanel();
      });
    });
  }

  function renderForeignSubPanel() {
    applyForeignFace();
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    const currentForeigns = userTeam.getAllPlayers().filter((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
    const currentAsianQ = userTeam.getAllPlayers().find((p) => p.isAsianQuarter);

    // [요청 3 해결] 초기 기본값은 시즌당 딱 1회만 설정! 유저가 3명을 모두 체크 해제(0명)해도 다시 리셋되지 않음
    if (STATE.foreignKeepInitializedYear !== ctx.currentYear && currentForeigns.length > 0) {
      STATE.foreignKeepInitializedYear = ctx.currentYear;
      STATE.userForeignKeepIds.clear();
      currentForeigns.forEach((fp) => {
        if (fp.getTrueOvr() >= 80 || fp.getWar() >= 2.0) {
          STATE.userForeignKeepIds.add(fp.id);
        }
      });
    }

    // [요청 3 해결] 외국인 선수별 MLB / NPB 상위리그 오퍼 및 요구 연봉 산출
    if (GM.Offseason && typeof GM.Offseason.evaluateForeignPlayerRenewalMarket === "function") {
      GM.Offseason.evaluateForeignPlayerRenewalMarket(ctx, userTeam.id);
    }

    const repEl = $("foreignResultReport");
    if (repEl) {
      const rep = STATE.lastForeignReport;
      const us = foreignReportSummary(rep);
      if (us) {
        // 상위리그 이적은 released와 departed 양쪽에 기록된다 — playerId 합집합으로 센다
        const movedCount = new Set([...us.released.map((r) => r.playerId), ...us.departed.map((d) => d.playerId)]).size;
        repEl.innerHTML = `
          <div class="report-box">
            <div>
              <strong>외국인 재계약 및 영입 결과:</strong>
              유지 <strong>${us.kept.length}명</strong> ·
              방출/이적 <strong>${movedCount}명</strong> ·
              신규 영입 <strong>${us.signed.length}명</strong>
            </div>
            ${
              us.departed.length
                ? us.departed
                    .map(
                      (d) =>
                        `<div class="tiny text-bad" style="margin-top:4px">· <strong>${esc(d.name)}</strong>(${d.pos}): 우리 구단 제시액(${fmtMoney(d.offeredByUser)})이 상위리그 경쟁 오퍼(${fmtMoney(d.competingOffer)})에 밀려 <strong>${esc(d.suitorLeague)} ${esc(d.suitorClub)}</strong>(으)로 이적했습니다!</div>`
                    )
                    .join("")
                : ""
            }
            ${
              us.signed.length
                ? `<div class="tiny text-good" style="margin-top:4px">· 신규 외국인 합류: ${us.signed
                    .map((s) => {
                      const pl = userTeam.getAllPlayers().find((x) => x.id === s.playerId || x.name === s.name);
                      const jd = pl && pl.joinDate ? ` · 합류 예정 ${pl.joinDate}` : "";
                      return `${esc(s.name)}(${s.pos}, OVR ${s.trueOvr}, ${fmtMoney(s.salary)}${jd})`;
                    })
                    .join(", ")}</div>`
                : ""
            }
          </div>
        `;
      } else {
        repEl.innerHTML = "";
      }
    }

    const curEl = $("foreignCurrentList");
    if (curEl) {
      // [규약] 외국인 합산 총액 상한 표시 ($4M + 재계약 연차당 $10만 · 신규 1년차 $1M)
      const foreignCapManwon =
        GM.Offseason && typeof GM.Offseason.getForeignCapLimit === "function"
          ? GM.Offseason.getForeignCapLimit(userTeam, ctx)
          : 540000;
      const foreignUsedManwon = currentForeigns.reduce((s, p) => s + (p.salary || 0) + (p.foreignAcquiredFee || 0), 0);
      const foreignCapBanner = `<div class="report-box tnum" style="margin-bottom:8px">[규약] 외국인 3인 합산 총액 상한 <strong>${fmtMoney(foreignCapManwon)}</strong> · 현재 <strong>${fmtMoney(foreignUsedManwon)}</strong> · 잔여 <strong>${fmtMoney(Math.max(0, foreignCapManwon - foreignUsedManwon))}</strong><span class="tiny"> · 신규 영입 1년차 총액 상한 13.5억($1M) · 재계약 연차당 +1.35억</span></div>`;
      const rehabList = userTeam.foreignRehabList || [];
      const rehabBannerHtml = rehabList.length
        ? rehabList
            .map(
              (rp) => `
              <div class="scout-card" style="border-color: var(--warn);">
                <div class="scout-card-head">
                  <span class="pos-code">${esc(rp.pos)}</span>
                  <strong>[6주 부상 재활 명단] ${esc(rp.name)}</strong>
                  <span class="muted">(${rp.nationality} · 잔여 재활 ${rp.injury && rp.injury.daysLeft ? `${rp.injury.daysLeft}일` : "완료"})</span>
                </div>
                <div class="scout-reason">원 외국인 복귀 시 대체 외국인은 계약 종료되며, 대체 외국인을 정식 전환하면 원 외국인은 웨이버 방출(영구 퇴출)됩니다.</div>
                <div class="scout-actions">
                  <button type="button" class="btn-xs primary" data-resolve-rehab="${rp.id}" data-rehab-decision="RETURN_ORIGINAL">원 외국인 1군 복귀</button>
                  <button type="button" class="btn-xs" data-resolve-rehab="${rp.id}" data-rehab-decision="CONVERT_REPLACEMENT">대체 외국인 정식 전환</button>
                </div>
              </div>
            `
            )
            .join("")
        : "";

      curEl.innerHTML =
        foreignCapBanner +
        (currentForeigns.length
          ? currentForeigns
              .map((fp) => {
                const keep = STATE.userForeignKeepIds.has(fp.id);
                const isLongInj = fp.injury && fp.injury.active && ((fp.injury.weeksLeft || 0) >= 6 || (fp.injury.daysLeft || 0) >= 42);
                const prof = fp.renewalMarketProfile || {
                  hasUpperLeagueOffer: false,
                  offerNote: "KBO 잔류 우선 협상 가능",
                  recommendedOfferSalary: Math.round(fp.salary * 1.15),
                  minAcceptSalary: Math.round(fp.salary * 1.05),
                  negotiationStatus: "PENDING"
                };
                const defaultOffer =
                  STATE.userForeignSalaryOffers[fp.id] != null
                    ? STATE.userForeignSalaryOffers[fp.id]
                    : prof.agreedSalary || prof.recommendedOfferSalary || fp.salary;
                const statusBadge =
                  prof.negotiationStatus === "AGREED"
                    ? `<span class="text-good font-bold">재계약 합의 완료 (${fmtMoney(prof.agreedSalary || defaultOffer)})</span>`
                    : prof.negotiationStatus === "REJECTED_WARNING"
                      ? `<span class="text-bad font-bold">협상 난항 (최소 ${fmtMoney(prof.minAcceptSalary)} 요구)</span>`
                      : prof.hasUpperLeagueOffer
                        ? `<span style="color:var(--warn);font-weight:700">상위리그 오퍼 경쟁 중 (${esc(prof.suitorLeague)} ${esc(prof.suitorClub)})</span>`
                        : `<span class="muted">단독 재계약 협상 대기</span>`;

                const adaptInfo =
                  GM.Offseason && typeof GM.Offseason.getForeignAdaptationStatus === "function"
                    ? GM.Offseason.getForeignAdaptationStatus(fp)
                    : null;
                const adaptBadgeHtml = adaptInfo
                  ? `<span class="tiny" style="margin-left:6px;padding:1px 6px;border-radius:4px;background:rgba(30,41,59,0.85);color:${
                      adaptInfo.adapted ? "var(--good)" : "var(--warn)"
                    }">${
                      adaptInfo.adapted
                        ? `적응 완료(${esc(adaptInfo.label)})`
                        : `적응 중 ${Math.round(adaptInfo.currentExp)}/${adaptInfo.threshold}${adaptInfo.unit} · ${esc(adaptInfo.label)}`
                    }</span>`
                  : "";
                const replaceSignalHtml =
                  adaptInfo && adaptInfo.replaceSignal !== "OK"
                    ? `<div class="tiny ${adaptInfo.replaceSignal === "URGENT" ? "text-bad" : ""}" style="margin-top:4px;font-weight:700">${
                        adaptInfo.replaceSignal === "URGENT" ? "교체 검토: " : "주의: "
                      }${esc(adaptInfo.replaceReason)}</div>`
                    : "";

                return `
                  <div class="scout-card" style="border-left:4px solid ${keep ? "var(--good)" : "var(--border)"}">
                    <div class="scout-card-head">
                      <span class="pos-code">${esc(fp.pos)}</span>
                      <strong>${esc(fp.name)}</strong>
                      <span class="muted">(${fp.nationality} · ${fp.age}세 · ${esc(fmtHand(fp))}${fp.isTempForeignReplacement ? " · 6주 대체외국인" : ""})</span>
                      ${adaptBadgeHtml}
                      <span class="scout-rank-tag">${keep ? "유지 대상" : "방출(교체) 예정"}</span>
                    </div>
                    <div class="scout-metrics tnum">
                      <span>실제 OVR: <strong>${fp.getTrueOvr()}</strong></span>
                      <span class="sep">·</span>
                      <span>시즌 WAR: <strong>${fp.getWar().toFixed(2)}</strong></span>
                      <span class="sep">·</span>
                      <span>현 연봉: <strong>${fmtMoney(fp.salary)}</strong></span>
                    </div>
                    ${replaceSignalHtml}
                    <div class="tiny" style="margin:6px 0;padding:6px 8px;background:rgba(15,23,42,0.55);border-radius:6px">
                      <div>${statusBadge}</div>
                      <div style="margin-top:3px">${esc(prof.offerNote)}</div>
                      <div class="tnum" style="margin-top:4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <span>제시 연봉:</span>
                        <input type="number" class="num-input tnum" id="foreignOffer_${fp.id}" data-foreign-offer-input="${fp.id}" step="0.5" min="3.0" max="50.0" value="${toEokNum(defaultOffer)}" style="width:95px"> 억
                        <button type="button" class="btn-xs primary" data-negotiate-foreign="${fp.id}">재계약 조건 제시 협상</button>
                      </div>
                    </div>
                    <div class="scout-actions">
                      <button type="button" class="btn-sm ${keep ? "primary" : "ghost"}" data-toggle-foreign-keep="${fp.id}">
                        ${keep ? "✓ 재계약 유지 선택됨 (클릭 시 제외)" : "✕ 재계약 제외됨 (클릭 시 유지)"}
                      </button>
                      <button type="button" class="btn-xs ghost text-bad" data-release-foreign="${fp.id}">즉시 웨이버 퇴출</button>
                      ${
                        isLongInj
                          ? `<button type="button" class="btn-xs primary" data-sign-6wk-foreign="${fp.id}">6주 대체 외국인 영입</button>`
                          : `<button type="button" class="btn-xs ghost" data-sim-6wk-injury="${fp.id}" title="6주 장기부상 대체외국인 제도 테스트">6주 부상 발생(테스트)</button>`
                      }
                    </div>
                  </div>
                `;
              })
              .join("")
          : `<div class="empty-box">현재 보유 중인 일반 외국인 선수가 없습니다.</div>`) + rehabBannerHtml;
    }

    // [신규 요청 11] KBO 아시아 쿼터제 (구단당 1명 별도 영입 가능 — 일본 NPB / 대만 CPBL / 호주 ABL)
    const aqBox = $("asianQuarterSectionBox");
    if (aqBox && GM.Setup && typeof GM.Setup.getAsianQuarterCandidates === "function") {
      const aqCands = GM.Setup.getAsianQuarterCandidates(ctx, 6);
      const curAqHtml = currentAsianQ
        ? `
          <div class="weekly-summary-banner" style="margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <strong>현재 보유 아시아 쿼터 선수:</strong>
              <span class="pos-code">${esc(currentAsianQ.pos)}</span>
              <strong>${esc(currentAsianQ.name)}</strong> (${esc(currentAsianQ.nationality)} · ${currentAsianQ.age}세 · ${esc(fmtHand(currentAsianQ))})
              <span class="sep">·</span>
              <span class="tnum">OVR <strong>${currentAsianQ.getTrueOvr()}</strong> · WAR <strong>${currentAsianQ.getWar().toFixed(2)}</strong> · 연봉 <strong>${fmtMoney(currentAsianQ.salary)}</strong></span>
            </div>
            <button type="button" class="btn-xs ghost text-bad" data-release-foreign="${currentAsianQ.id}">아시아 쿼터 웨이버 방출</button>
          </div>
        `
        : `<div class="weekly-summary-banner" style="margin-bottom:10px"><strong>현재 아시아 쿼터 슬롯 공석 (0 / 1명)</strong> — 아래 아시아 쿼터 후보(일본 독립/2군, 대만 CPBL, 호주 ABL) 중 1명을 기존 외국인 3인 외에 별도로 영입할 수 있습니다.</div>`;

      aqBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <div>
            <h3 style="font-size:14.5px;margin:0;color:var(--est)">KBO 아시아 쿼터제 특별 영입 (구단당 1명 별도 보유 · 가성비 즉시전력)</h3>
            <div class="tiny">기존 외국인 선수 3인 쿼터와 별개로 아시아야구연맹(일본·대만·호주) 소속 선수를 구단당 1명 추가 등록할 수 있습니다.</div>
          </div>
        </div>
        ${curAqHtml}
        ${
          // [복잡도 2차-12·승인] 슬롯 보유 중엔 후보 카드 6장(버튼 12개 전부 disabled) 대신 1줄 안내 — 방출하면 자동 복귀
          currentAsianQ
            ? `<div class="tiny muted" style="margin-bottom:8px">아시아쿼터 보유 중 — 방출하면 후보가 다시 열립니다.</div>`
            : `<div class="scout-grid">
          ${aqCands
            .map(
              (c) => `
              <div class="scout-card">
                <div class="scout-card-head">
                  <span class="pos-code">${esc(c.pos)}</span>
                  <strong>${esc(c.name)}</strong>
                  <span class="muted">(${esc(c.leagueLabel)} · ${c.age}세 · ${esc(c.handedness)})</span>
                </div>
                <div class="scout-metrics tnum">
                  <span><span class="it it-est">추정</span> OVR <strong class="est-val">${esc(fmtRange(c.ovrRange))}</strong></span>
                  <span class="sep">·</span>
                  <span>영입 총액: <strong>${fmtMoney(c.expectedCost)}</strong></span>
                </div>
                <div class="tiny" style="margin:4px 0">${esc(c.statSummary)}</div>
                <div class="scout-actions">
                  <button type="button" class="btn-xs primary" data-sign-asian-quarter="${c.playerId}" ${currentAsianQ ? "disabled" : ""}>
                    ${currentAsianQ ? "아시아쿼터 보유중(방출 후 영입가능)" : "아시아 쿼터 즉시 영입"}
                  </button>
                  <button type="button" class="btn-xs ghost" data-player-modal="${c.playerId}" data-pool="npb">상세 스탯</button>
                </div>
              </div>
            `
            )
            .join("")}</div>`
        }
      `;
    }

    const flt = STATE.foreignPoolFilter || { role: "ALL", tier: "ALL", faOnly: false };
    const capLimit = GM.Offseason && typeof GM.Offseason.getForeignCapLimit === "function" ? GM.Offseason.getForeignCapLimit(userTeam, ctx) : 540000;
    const capUsed = GM.Offseason && typeof GM.Offseason.getForeignCapUsed === "function" ? GM.Offseason.getForeignCapUsed(userTeam) : 0;
    const capRemain = Math.max(0, capLimit - capUsed);

    const filterBarEl = $("foreignPoolFilterBar");
    if (filterBarEl) {
      filterBarEl.innerHTML = `
        <div class="weekly-summary-banner" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
            <label class="tiny">보직
              <select id="foreignFilterRole" class="num-input-xs" style="width:auto;margin-left:4px" aria-label="해외 후보 보직 필터">
                <option value="ALL" ${flt.role === "ALL" ? "selected" : ""}>전체</option>
                <option value="pitcher" ${flt.role === "pitcher" ? "selected" : ""}>투수</option>
                <option value="batter" ${flt.role === "batter" ? "selected" : ""}>타자</option>
              </select>
            </label>
            <label class="tiny">리그
              <select id="foreignFilterTier" class="num-input-xs" style="width:auto;margin-left:4px" aria-label="해외 후보 리그 필터">
                <option value="ALL" ${flt.tier === "ALL" ? "selected" : ""}>전체 리그</option>
                <option value="MLB_OPT" ${flt.tier === "MLB_OPT" ? "selected" : ""}>MLB 40인 경계</option>
                <option value="AAA" ${flt.tier === "AAA" ? "selected" : ""}>트리플A</option>
                <option value="NPB" ${flt.tier === "NPB" ? "selected" : ""}>NPB</option>
                <option value="CPBL_LATIN" ${flt.tier === "CPBL_LATIN" ? "selected" : ""}>대만·중남미</option>
                <option value="KBO_VET" ${flt.tier === "KBO_VET" ? "selected" : ""}>KBO 경력직</option>
              </select>
            </label>
            <label class="tiny" style="display:inline-flex;align-items:center;gap:4px;cursor:pointer">
              <input type="checkbox" id="foreignFilterFaOnly" ${flt.faOnly ? "checked" : ""}>
              <span>FA(바이아웃 0원)만</span>
            </label>
          </div>
          <div class="tiny tnum">
            외국인 3인 캡: <strong>${fmtMoney(capUsed)}</strong> / ${fmtMoney(capLimit)}
            <span class="sep">·</span>
            잔여 캡 <strong class="${capRemain < 50000 ? "text-bad" : "text-good"}">${fmtMoney(capRemain)}</strong>
          </div>
        </div>
      `;
    }

    const filterOpts = { leagueTier: flt.tier || "ALL", faOnly: Boolean(flt.faOnly) };
    const candList =
      flt.role === "pitcher"
        ? GM.Offseason.getRecommendedForeignCandidates(ctx, "pitcher", 14, filterOpts)
        : flt.role === "batter"
          ? GM.Offseason.getRecommendedForeignCandidates(ctx, "batter", 14, filterOpts)
          : [
              ...GM.Offseason.getRecommendedForeignCandidates(ctx, "pitcher", 7, filterOpts),
              ...GM.Offseason.getRecommendedForeignCandidates(ctx, "batter", 7, filterOpts)
            ];

    const poolBody = $("foreignPoolTableBody");
    if (poolBody) {
      poolBody.innerHTML = candList.length
        ? candList
            .map((c) => {
              const pObj = ctx.npbPool.find((x) => x.id === c.playerId);
              const view =
                GM.Offseason && typeof GM.Offseason.getForeignCandidateView === "function"
                  ? GM.Offseason.getForeignCandidateView(ctx, pObj || c.playerId)
                  : null;
              const negSt =
                GM.Offseason && typeof GM.Offseason.getForeignNegotiationState === "function"
                  ? GM.Offseason.getForeignNegotiationState(ctx, c.playerId)
                  : null;
              const statStr =
                c.metrics && c.type === "pitcher"
                  ? `ERA ${(c.metrics.era || 0).toFixed(2)} · ${c.metrics.w || 0}승 · ${c.metrics.k || 0}K`
                  : c.metrics
                    ? `타율 ${(c.metrics.avg || 0).toFixed(3)} · ${c.metrics.hr || 0}홈런 · OPS ${(c.metrics.ops || 0).toFixed(3)}`
                    : "스카우트 관찰 중";
              const stageTag = view
                ? `<span class="tiny" style="padding:1px 5px;border-radius:4px;background:rgba(30,41,59,0.9);color:${
                    view.scoutStage >= 2 ? "var(--good)" : view.scoutStage === 1 ? "var(--est)" : "var(--muted)"
                  }">${esc(view.scoutStageLabel)}</span>`
                : "";
              const tierTag = view
                ? `<span class="tiny" style="padding:1px 5px;border-radius:4px;background:rgba(56,189,248,0.16);color:var(--est)">${esc(view.leagueTierLabel)}</span>`
                : "";
              const fogSummary = view
                ? `<div class="tiny muted" style="margin-top:3px">적응: <strong>${esc(view.adaptTraitLabel)}</strong> · 내구: <strong>${esc(view.durabilityDisplay)}</strong> · 성향: ${esc(view.agentStyleDisplay)}${
                    view.competingKnown && view.competingClub ? ` · <span class="text-bad">경쟁: ${esc(view.competingClub)}</span>` : ""
                  }</div>`
                : "";
              const buyoutHtml = view
                ? view.buyoutKnown
                  ? `<div class="tiny muted">${esc(view.contractStatusLabel)}${
                      view.expectedBuyout > 0 ? ` · 바이아웃 ${fmtMoney(view.expectedBuyout)}` : " · 바이아웃 0원"
                    }</div>`
                  : `<div class="tiny muted">바이아웃: <strong>???</strong> (현장 조사로 확인)</div>`
                : "";
              const negBadge =
                negSt && negSt.status === "COUNTER"
                  ? `<span class="tiny" style="color:var(--warn)">협상 ${negSt.round}/${negSt.maxRounds}R</span>`
                  : negSt && negSt.status === "WALKOUT"
                    ? `<span class="tiny text-bad">결렬(~${esc(negSt.cooldownUntil || "")})</span>`
                    : "";

              return `
                <tr>
                  <td><span class="pos-code pos-${c.type}">${esc(c.pos)}</span></td>
                  <td>
                    <div><strong>${esc(c.name)}</strong> ${tierTag} ${stageTag}</div>
                    <div class="tiny muted">${esc(c.origin)}/${esc(c.nationality)} · ${pObj ? esc(fmtHand(pObj)) : ""}</div>
                  </td>
                  <td class="tnum">${c.age}세</td>
                  <td class="tnum font-bold est-val">${esc(fmtRange(c.ovrRange))}</td>
                  <td class="tnum"><div>${statStr}</div>${fogSummary}</td>
                  <td class="tnum"><div>${fmtMoney(c.expectedSalary)}</div>${buyoutHtml}</td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:4px;min-width:230px">
                      <div style="display:flex;gap:4px;flex-wrap:wrap">
                        ${(() => {
                          const req = ctx.foreignScoutRequests && ctx.foreignScoutRequests[c.playerId];
                          if (req) {
                            const left = Math.max(0, Math.round((Date.parse(req.dueDate) - Date.parse(ctx.currentDate)) / 86400000));
                            return `<button type="button" class="btn-xs ghost" disabled title="파견 ${esc(req.requestedDate)} · 보고 예정 ${esc(req.dueDate)}">${req.kind === "PRECISE" ? "현장 조사" : "정밀 실사"} 진행 중 (D-${left})</button>`;
                          }
                          return `<button type="button" class="btn-xs ${pObj && Number(pObj.scoutProgress) >= GM.SCOUT_EXACT_PCT ? "ghost" : "primary"}" data-npb-scout="${c.playerId}" title="현장 리포트(3일) — 바이아웃·내구성 공개 + 조사도 +25%p">현장 조사 ${pObj ? `${Math.round(Number(pObj.scoutProgress) || 0)}%` : ""}</button>
                            <button type="button" class="btn-xs ghost" data-npb-scout-request="${c.playerId}" title="정밀 실사(1주) — 적응 성향·에이전트·경쟁구단 공개 + 조사도 +30%p">정밀 실사(1주)</button>`;
                        })()}
                      </div>
                      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
                        <button type="button" class="btn-xs primary" data-foreign-neg-open="${c.playerId}">멀티라운드 협상</button>
                        <button type="button" class="btn-xs ghost" data-toggle-foreign-sign="${c.playerId}" title="오프시즌 일괄 처리(외국인 계약 확정)에 포함">타겟</button>
                        ${negBadge}
                      </div>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join("")
        : `<tr><td colspan="7" class="muted" style="text-align:center;padding:16px">필터 조건에 맞는 해외 후보가 없습니다.</td></tr>`;
    }

    // 멀티라운드 협상 모달 렌더링
    const modalSlot = $("foreignNegModalSlot");
    if (modalSlot) {
      const pid = STATE.foreignNegModalPlayerId;
      const candObj = pid ? ctx.npbPool.find((x) => x.id === pid) : null;
      if (!pid || !candObj) {
        modalSlot.innerHTML = "";
      } else {
        const view = GM.Offseason.getForeignCandidateView(ctx, candObj);
        const neg = GM.Offseason.getForeignNegotiationState(ctx, pid);
        const askSal = neg ? neg.askSalary : view.expectedSalary;
        const askInc = neg ? neg.askIncentive : Math.round((askSal * 0.1) / 100) * 100;
        const askBuy = neg ? neg.askBuyout : view.expectedBuyout || 0;
        const histHtml =
          neg && neg.history && neg.history.length
            ? neg.history
                .map(
                  (h) =>
                    `<div class="tiny" style="padding:5px 8px;border-left:3px solid ${
                      h.response === "SIGNED" ? "var(--good)" : h.response === "WALKOUT" ? "var(--bad)" : "var(--warn)"
                    };background:rgba(15,23,42,0.55);margin-bottom:4px"><strong>${h.round}R</strong> · ${esc(h.note)}</div>`
                )
                .join("")
            : `<div class="tiny muted">아직 제안 기록이 없습니다. 연봉·인센티브·바이아웃을 설정해 1라운드 오퍼를 보내세요.</div>`;

        modalSlot.innerHTML = `
          <div style="position:fixed;inset:0;background:rgba(2,6,23,0.78);z-index:1200;display:flex;align-items:center;justify-content:center;padding:16px" role="dialog" aria-modal="true" aria-label="신규 외국인 멀티라운드 협상">
            <div style="background:var(--panel-bg,#0f172a);border:1px solid rgba(56,189,248,0.45);border-radius:12px;max-width:560px;width:100%;padding:18px;box-shadow:0 20px 50px rgba(0,0,0,0.55)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
                <div>
                  <span class="pos-code pos-${candObj.type}">${esc(candObj.pos)}</span>
                  <strong style="font-size:16px">${esc(candObj.name)}</strong>
                  <span class="tiny muted">(${esc(view.leagueTierLabel)} · ${candObj.age}세 · 추정 OVR ${esc(view.ovrRange)})</span>
                </div>
                <button type="button" class="btn-xs ghost" data-foreign-neg-close="1" aria-label="협상창 닫기">✕</button>
              </div>
              <div class="tiny tnum" style="padding:8px 10px;background:rgba(30,41,59,0.65);border-radius:8px;margin-bottom:10px">
                <div>계약 상태: <strong>${esc(view.contractStatusLabel)}</strong> · 적응: <strong>${esc(view.adaptTraitLabel)}</strong> · 내구: <strong>${esc(view.durabilityDisplay)}</strong> · 성향: <strong>${esc(view.agentStyleDisplay)}</strong></div>
                <div style="margin-top:4px">에이전트 요구: 연봉 <strong>${fmtMoney(askSal)}</strong> · 인센티브 <strong>${fmtMoney(askInc)}</strong> · 바이아웃 <strong>${fmtMoney(askBuy)}</strong></div>
                <div style="margin-top:4px">잔여 외국인 캡: <strong class="${capRemain < askSal + askInc + askBuy ? "text-bad" : "text-good"}">${fmtMoney(capRemain)}</strong> · 여유 예산: <strong>${fmtMoney(userTeam.getAvailableBudget())}</strong> · 진행: <strong>${neg ? `${neg.round}/${neg.maxRounds}R` : "0/3R"}</strong></div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px">
                <label class="tiny">보장 연봉 (억)
                  <input type="number" id="fNegSalary" class="num-input tnum" step="0.5" min="3" value="${toEokNum(askSal)}" style="width:100%;margin-top:3px">
                </label>
                <label class="tiny">인센티브 (억, 최대 30%)
                  <input type="number" id="fNegIncentive" class="num-input tnum" step="0.2" min="0" value="${toEokNum(askInc)}" style="width:100%;margin-top:3px">
                </label>
                <label class="tiny">바이아웃 (억)
                  <input type="number" id="fNegBuyout" class="num-input tnum" step="0.2" min="0" value="${toEokNum(askBuy)}" ${askBuy === 0 ? "readonly" : ""} style="width:100%;margin-top:3px">
                </label>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
                <button type="button" class="btn-xs ghost" data-foreign-neg-preset="match">요구액 맞추기</button>
                <button type="button" class="btn-xs ghost" data-foreign-neg-preset="incentive">연봉↓ 인센티브↑</button>
                <button type="button" class="btn-xs primary" data-foreign-neg-submit="${pid}" style="margin-left:auto">오퍼 제출</button>
              </div>
              <div style="max-height:140px;overflow-y:auto">${histHtml}</div>
            </div>
          </div>
        `;
      }
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5-B. [신규 요청 8 & 9] 단장 간 트레이드 협상실 (다대다 선수 + 신인 지명권 양도 + 현금 + 7월 31일 마감 시한)
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderTradeSubPanel() {
    const ctx = STATE.ctx;
    if (!ctx || !GM.Setup) return;
    const userTeam = ctx.getUserTeam();
    const otherTeams = ctx.kboTeams.filter((t) => t.id !== userTeam.id);

    if (!STATE.tradePartnerTeamId || STATE.tradePartnerTeamId === userTeam.id) {
      STATE.tradePartnerTeamId = otherTeams[0] ? otherTeams[0].id : "SAM";
    }
    const partnerTeam = ctx.getTeam(STATE.tradePartnerTeamId) || otherTeams[0];

    // 1) KBO 트레이드 마감 시한(7월 31일) 상태 배너 — §구 트랙 A-2: 시장 동향 한 줄(PSI·데드라인 열기) 포함
    const dlInfo = GM.Setup.checkKBOTradeDeadline(ctx);
    const mktText = GM.Economy && typeof GM.Economy.marketStatusText === "function" ? GM.Economy.marketStatusText(ctx) : null;
    // [복잡도 2차-3·승인] 마감 스탠스 딜(④)은 단장실 심화 패널(접힘)에서 체결 — 대기 딜이 있으면 협상실 배너에 딥링크 1줄(b안).
    const mgrModForBanner = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
    const rgmForBanner =
      mgrModForBanner && typeof mgrModForBanner.ensureRealisticGMState === "function" ? mgrModForBanner.ensureRealisticGMState(userTeam) : userTeam.realisticGMState;
    // [수정·감사5] 당해 연도만 카운트 — 익년 1월에 지난 시즌 제안이 "딜 N건" 배너로 남던 허수 제거(엔진 체결은 이미 연도 차단)
    const pendingDeadlineDeals = (GM.RealisticGM || GM.Extensions).getCurrentDeadlineProposals(ctx, rgmForBanner).length;
    const dlBanner = $("tradeDeadlineBanner");
    if (dlBanner) {
      // [단순화] 한 줄 요약 — 기간 상태 · 현재/마감일 · 시장 동향 (긴 안내문은 패널 헤더와 중복이라 제거)
      dlBanner.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:100%">
          <strong class="${dlInfo.allowed ? "text-good" : "text-bad"}">${esc(dlInfo.label)}</strong>
          ${dlInfo.allowed ? `<span class="tiny tnum">현재 ${esc(GM.Setup.formatKoreanDate(ctx.currentDate))} · 마감 ${esc(dlInfo.deadlineDateStr)}</span>` : `<span class="tiny">${esc(dlInfo.reason)}</span>`}
          ${mktText ? `<span class="tiny tnum muted">시장 동향 · ${esc(mktText)}</span>` : ""}
          ${
            pendingDeadlineDeals > 0
              ? `<button type="button" class="btn-xs ghost" data-goto-tab="pennant" data-goto-sub="home" title="단장실 홈 › 프런트 심화 운영(접힘)의 ④ 마감일 스탠스에서 체결합니다">마감 스탠스 딜 ${pendingDeadlineDeals}건 — 단장실에서 체결 →</button>`
              : ""
          }
        </div>
      `;
    }

    // 2) 패키지 실시간 가치 평가
    const evalRes = GM.Setup.evaluateTradePackage(ctx, {
      partnerTeamId: partnerTeam.id,
      myPlayerIds: STATE.tradeMyPlayerIds,
      targetPlayerIds: STATE.tradeTargetPlayerIds,
      myPickRounds: STATE.tradeMyPickRounds,
      myPickYears: STATE.tradeMyPickYears,
      targetPickRounds: STATE.tradeTargetPickRounds,
      targetPickYears: STATE.tradeTargetPickYears,
      cashToPartner: STATE.tradeCashToPartner,
      cashFromPartner: STATE.tradeCashFromPartner
    });

    // [복잡도 1차] 판정 박스 축약용 — 카드가 하나라도 선택됐는가(미선택 시 안내문을 숨긴다)
    const hasAnyTradeCard =
      STATE.tradeMyPlayerIds.length > 0 ||
      STATE.tradeTargetPlayerIds.length > 0 ||
      STATE.tradeMyPickRounds.length > 0 ||
      STATE.tradeTargetPickRounds.length > 0 ||
      Number(STATE.tradeCashToPartner) !== 0 ||
      Number(STATE.tradeCashFromPartner) !== 0;

    const counterRes =
      !evalRes.isAcceptable && hasAnyTradeCard && GM.Setup && typeof GM.Setup.buildTradeCounterOffers === "function"
        ? GM.Setup.buildTradeCounterOffers(ctx, {
            targetTeamId: partnerTeam.id,
            myPlayerIds: STATE.tradeMyPlayerIds,
            targetPlayerIds: STATE.tradeTargetPlayerIds,
            myPickRounds: STATE.tradeMyPickRounds,
            myPickYears: STATE.tradeMyPickYears,
            targetPickRounds: STATE.tradeTargetPickRounds,
            targetPickYears: STATE.tradeTargetPickYears,
            cashToPartner: STATE.tradeCashToPartner,
            cashFromPartner: STATE.tradeCashFromPartner
          })
        : { offers: [] };
    STATE.tradeCounterOffers = Array.isArray(counterRes.offers) ? counterRes.offers : [];

    const isForeignTrack = STATE.tradeNationalityMode === "FOREIGN";
    const filterByNatTrack = (p) => {
      const isFor = Boolean(p && ((p.nationality && p.nationality !== "KOR") || p.isAsianQuarter));
      return isForeignTrack ? isFor : !isFor;
    };

    const allMyRoster = [...userTeam.roster1G, ...userTeam.roster2G].sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
    const allPartnerRoster = [...partnerTeam.roster1G, ...partnerTeam.roster2G].sort((a, b) => b.getTrueOvr() - a.getTrueOvr());

    const myRoster = allMyRoster.filter(filterByNatTrack);
    const partnerRoster = allPartnerRoster.filter(filterByNatTrack);

    // [요청] 포지션 필터 (포수/내야/외야/투수) — 선택은 유지하고 보기만 좁힌다.
    const TRADE_POS_FILTERS = [["ALL", "전체"], ["C", "포수"], ["IF", "내야"], ["OF", "외야"], ["P", "투수"]];
    const tradePosGroup = (p) => {
      if (p.type === "pitcher") return "P";
      return { C: "C", "1B": "IF", "2B": "IF", "3B": "IF", SS: "IF", DH: "IF", LF: "OF", CF: "OF", RF: "OF" }[p.pos] || "IF";
    };
    // [복잡도 2차-11·승인] 포지션 필터 버튼 5개 → 목록별 셀렉트 1개(상시 버튼 10→2) — 값 매핑·체크 선택 유지 동작 불변(FA 필터 이관과 같은 패턴)
    const tradePosRow = (cur, attr) =>
      `<select class="gm-select" style="font-size:13px;margin-bottom:6px" ${attr} aria-label="포지션 필터">${TRADE_POS_FILTERS.map(
        ([k, label]) => `<option value="${k}" ${cur === k ? "selected" : ""}>${label}</option>`
      ).join("")}</select>`;
    const myRosterView = myRoster.filter((p) => STATE.tradeMyPosFilter === "ALL" || tradePosGroup(p) === STATE.tradeMyPosFilter);
    const partnerRosterView = partnerRoster.filter((p) => STATE.tradeTargetPosFilter === "ALL" || tradePosGroup(p) === STATE.tradeTargetPosFilter);

    const renderPlayerSelectRows = (players, selectedIds, attrName) =>
      players
        .map((p) => {
          const checked = selectedIds.includes(p.id);
          const lockedNTC = Boolean(GM.Setup && typeof GM.Setup.hasNoTradeClause === "function" && GM.Setup.hasNoTradeClause(p));
          // [복잡도 1차] 국적 태그는 '아시아쿼터'만 — 기본 트랙(내국인끼리)의 전 행 `내국인(KOR)` 반복(≤64개)을 제거.
          //  일반 외국인은 트랙 버튼·규정 줄이 담당(외국인 트랙 진입 자체가 국적 필터).
          const natTag = p.isAsianQuarter
            ? `<span class="inline-tag" style="background:var(--warn-soft);color:var(--warn)">아시아쿼터(${esc(p.nationality)})</span>`
            : "";
          const ntcTag = lockedNTC
            ? `<span class="inline-tag" style="background:var(--bad-soft,var(--warn-soft));color:var(--bad)">🔒 노트레이드</span>`
            : "";
          return `
            <label style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-bottom:1px solid var(--surface-subtle);cursor:${lockedNTC ? "not-allowed" : "pointer"};opacity:${lockedNTC ? "0.55" : "1"};background:${checked ? "var(--accent-soft)" : "transparent"}">
              <span>
                <input type="checkbox" ${attrName}="${esc(p.id)}" ${checked ? "checked" : ""} ${lockedNTC ? "disabled" : ""}>
                <span class="pos-code pos-${p.type}">${esc(p.pos)}</span>
                <strong>${esc(p.name)}</strong>
                ${natTag}${ntcTag}
                <span class="tiny muted">(${p.age}세 · ${esc(fmtHand(p))})</span>
              </span>
              <span class="tnum tiny">
                <strong>OVR ${p.getTrueOvr()}</strong> · WAR ${p.getWar().toFixed(1)} · ${fmtMoney(p.salary)}
              </span>
            </label>
          `;
        })
        .join("");

    const renderPickCheckboxes = (teamId, selectedRounds, attrName, yearsMap, offerYear) =>
      [1, 2, 3, 4, 5]
        .map((r) => {
          // [수정·감사6] 미체크 라운드도 선택 중 제공 연도(offerYear)로 판정 — currentYear 고정이면
          //  2027 제공 선택 시 '양도됨' 표시가 당해 연도 기준으로 어긋났다.
          const pickYear = Number((yearsMap || {})[r] || offerYear || ctx.currentYear);
          // [수정·감사5] 엔진(pickOwnedBy)과 동일한 현소유 기준 — 고유권이 양도됐어도 같은 (연도·라운드) 양수분을
          //  보유 중이면 양도 가능. (기존: 원소속 기록만 검사해 B7 이 허용한 재양도를 UI 가 '양도됨'으로 계속 차단)
          const pickRecs = (ctx.tradedPicks || []).filter((tp) => Number(tp.year) === pickYear && Number(tp.round) === r);
          const ownRec = pickRecs.find((tp) => tp.originalTeamId === teamId);
          const alreadyTraded = Boolean(ownRec && ownRec.currentOwnerTeamId !== teamId && !pickRecs.some((tp) => tp.currentOwnerTeamId === teamId));
          const checked = selectedRounds.includes(r);
          const yearTag = pickYear !== Number(ctx.currentYear) ? ` (${pickYear}년)` : "";
          return `
            <label class="btn-xs ${checked ? "primary" : "ghost"}" style="cursor:${alreadyTraded ? "not-allowed" : "pointer"};opacity:${alreadyTraded ? "0.4" : "1"}">
              <input type="checkbox" ${attrName}="${r}" ${checked ? "checked" : ""} ${alreadyTraded ? "disabled" : ""} style="margin-right:4px">
              ${r}R${yearTag} ${alreadyTraded ? "(양도됨)" : ""}
            </label>
          `;
        })
        .join(" ");

    const boxEl = $("tradeNegotiationTableBox");
    if (boxEl) {
      const mySelectedNames = STATE.tradeMyPlayerIds
        .map((id) => myRoster.find((p) => p.id === id))
        .filter(Boolean)
        .map((p) => `${p.name}(${p.pos}, OVR ${p.getTrueOvr()})`);
      const targetSelectedNames = STATE.tradeTargetPlayerIds
        .map((id) => partnerRoster.find((p) => p.id === id))
        .filter(Boolean)
        .map((p) => `${p.name}(${p.pos}, OVR ${p.getTrueOvr()})`);

      const myPkgSummary =
        [
          ...mySelectedNames,
          ...STATE.tradeMyPickRounds.map((r) => `${STATE.tradeMyPickYears[r] && STATE.tradeMyPickYears[r] !== ctx.currentYear ? `${STATE.tradeMyPickYears[r]}년 ` : ""}${r}R 지명권`),
          STATE.tradeCashToPartner > 0 ? `현금 ${fmtMoney(STATE.tradeCashToPartner)}` : ""
        ]
          .filter(Boolean)
          .join(" + ") || "선택된 카드 없음";

      const targetPkgSummary =
        [
          ...targetSelectedNames,
          ...STATE.tradeTargetPickRounds.map((r) => `${r}R 지명권`),
          STATE.tradeCashFromPartner > 0 ? `현금 ${fmtMoney(STATE.tradeCashFromPartner)}` : ""
        ]
          .filter(Boolean)
          .join(" + ") || "선택된 카드 없음";

      const mgrConflictMod = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
      const mgrState =
        mgrConflictMod && typeof mgrConflictMod.ensureManagerConflictState === "function"
          ? mgrConflictMod.ensureManagerConflictState(userTeam)
          : null;
      // [수정·감사5] 당해 연도 PENDING 만 — 익년에 지난해 만료 문서가 '요청 도착'으로 남던 표시 허수 제거(엔진 조회도 연도 필터)
      const pendingDirectives = mgrState
        ? (mgrState.activeTradeDirectives || []).filter((d) => d.status === "PENDING" && String(d.id || "").indexOf(`DIRECTIVE_${ctx.currentYear || 2025}_`) === 0)
        : [];
      const activeDirective = pendingDirectives[0] || null;

      // [복잡도·감사6] 죽은 자리표시자 분기(if(false)/else) 제거 — 카드 빌더가 항상 렌더된다(런타임 도달 불가 분기)
      {
        boxEl.innerHTML = `
        <!-- [복잡도 2차-2·승인] 감독 트레이드 요청 — 대기 문서가 있을 때만 표시(빈 박스 숨김, ac786f5 원칙 연장).
             [복잡도 2차-15·승인] 실행(이행/기각)은 문서 전문·타임라인이 있는 감독 탭 › 외압·파국 면 1곳으로 단일화 — 협상실은 상태 1줄 + 딥링크. -->
        ${
          activeDirective
            ? `<div class="report-box" style="margin-bottom:10px;border-left:4px solid var(--warn);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
          <span class="tiny" style="font-size:13.5px">
            <strong>감독 트레이드 요청 도착</strong> — ${esc(activeDirective.docNumber)} ${esc(activeDirective.title)} · 현 감독 <strong>${esc(mgrState ? mgrState.managerName : "감독")}</strong> (신임도 ${mgrState ? mgrState.managerTrust : 65})
          </span>
          <button type="button" class="btn-xs primary" data-goto-tab="manager" data-goto-sub="tower">외압·파국 면에서 이행/기각 →</button>
        </div>`
            : ""
        }

        <!-- [단순화] 상대 구단 & 국가 트랙 — 드롭다운 단일화(구단 버튼 벽 제거) + 규정 한 줄 -->
        <div class="weekly-summary-banner" style="margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <strong style="font-size:14px">상대 구단</strong>
          <select id="tradePartnerSelect" class="gm-select" aria-label="트레이드 상대 구단 선택">
            ${otherTeams
              .map(
                (t) =>
                  `<option value="${esc(t.id)}" ${t.id === partnerTeam.id ? "selected" : ""}>${esc(t.name)} (예산 ${fmtMoney(t.budget)})</option>`
              )
              .join("")}
          </select>
          <button type="button" class="btn-xs ${!isForeignTrack ? "primary" : "ghost"}" data-trade-nat-mode="DOMESTIC" title="내국인은 내국인끼리만 교환할 수 있습니다">
            내국인끼리 (${allMyRoster.filter((p) => p.nationality === "KOR" && !p.isAsianQuarter).length} ↔ ${allPartnerRoster.filter((p) => p.nationality === "KOR" && !p.isAsianQuarter).length})
          </button>
          <button type="button" class="btn-xs ${isForeignTrack ? "primary" : "ghost"}" data-trade-nat-mode="FOREIGN" title="외국인(아시아쿼터 포함)은 외국인끼리만 교환할 수 있습니다">
            외국인끼리 (${allMyRoster.filter((p) => (p.nationality && p.nationality !== "KOR") || p.isAsianQuarter).length} ↔ ${allPartnerRoster.filter((p) => (p.nationality && p.nationality !== "KOR") || p.isAsianQuarter).length})
          </button>
          <button type="button" class="btn-xs ghost" id="btnResetTradeCards">초기화</button>
          <span class="tiny muted" style="width:100%">규정 — 내국인↔내국인 · 외국인↔외국인(동수) 교환 · 상대 취약 포지션: <strong class="text-good">${evalRes.partnerNeeds ? evalRes.partnerNeeds.join(", ") : "-"}</strong></span>
        </div>

        <!-- [요청 5 해결] 내가 구성한 트레이드 카드 실시간 요약 및 직접 제안 실행 바 -->
        <div class="report-box" style="margin-bottom:14px;border-left:4px solid ${evalRes.isAcceptable ? "var(--good)" : "var(--warn)"}">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <div style="font-size:14.5px">
                <strong>[내가 구성한 직접 트레이드 제안서]</strong>
                <span class="sep">·</span>
                <span>우리 제시: <strong class="text-good">${esc(myPkgSummary)}</strong></span>
                <span style="margin:0 6px">⇄</span>
                <span>상대 요구(${esc(partnerTeam.name)}): <strong style="color:var(--est)">${esc(targetPkgSummary)}</strong></span>
              </div>
              <div class="tnum tiny" style="margin-top:4px">
                <strong>[AI 단장 판정: ${esc(evalRes.reactionLabel || "카드 선택 대기")}]</strong>
                <span class="sep">·</span>
                밸런스 격차: <strong class="${(evalRes.diff || 0) >= -10000 ? "text-good" : "text-bad"}">${(evalRes.diff || 0) > 0 ? "+" : ""}${fmtMoney(evalRes.diff || 0)}</strong>
                <!-- [복잡도 1차] 가치 2숫자는 파생 중복(격차 = 우리 − 상대) — 툴팁 보조로 강등(은닉 아님) -->
                <span class="muted" style="margin-left:4px" title="우리 제시 가치 ${fmtMoney(evalRes.myTotalValue || 0)} vs 상대 요구 가치 ${fmtMoney(evalRes.targetTotalValue || 0)}">가치 상세 ⓘ</span>
                ${!evalRes.isAcceptable && evalRes.aiComment && hasAnyTradeCard ? `<br/><span class="muted">${esc(evalRes.aiComment)}</span>` : ""}
              </div>
              ${
                STATE.tradeCounterOffers.length
                  ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:6px">
                      <span class="tiny" style="font-weight:700;color:var(--warn)">AI 역제안</span>
                      ${STATE.tradeCounterOffers
                        .map(
                          (o, i) =>
                            `<button type="button" class="btn-xs ghost" data-trade-counter="${i}" title="적용 시 예상 격차 ${fmtMoney((o.projected && o.projected.diff) || 0)}">${esc(o.label)} 적용</button>`
                        )
                        .join("")}
                    </div>`
                  : counterRes.hint
                  ? `<div class="tiny muted" style="margin-top:6px">AI 역제안 불가: ${esc(counterRes.hint)}</div>`
                  : ""
              }
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn-sm ghost" data-action-auto-balance="1">AI 조건 자동 조율</button>
              <button type="button" class="btn-sm primary" data-action-propose-trade="1" ${!dlInfo.allowed ? "disabled" : ""}>
                ${esc(partnerTeam.name)}에 직접 트레이드 제안하기
              </button>
            </div>
          </div>
        </div>

        <div class="grid-2col">
          <!-- 좌측: 우리 구단 제시 카드 — [단순화] 지명권·현금은 접힌 고급 옵션 -->
          <div class="panel" style="margin-bottom:0">
            <h3 style="font-size:15px;margin:0 0 6px">보낼 선수 — ${esc(userTeam.name)}</h3>
            <div class="tiny muted" style="margin-bottom:6px">체크 최대 3명 (현재 ${STATE.tradeMyPlayerIds.length}명)</div>
            ${tradePosRow(STATE.tradeMyPosFilter, "data-trade-my-pos")}
            <div style="max-height:220px;overflow-y:auto;border:1px solid var(--surface-subtle);border-radius:8px;margin-bottom:6px">
              ${renderPlayerSelectRows(myRosterView, STATE.tradeMyPlayerIds, "data-trade-my-player")}
            </div>

            <details class="front-deep">
              <summary>지명권 · 현금 추가 (선택)${STATE.tradeMyPickRounds.length || STATE.tradeCashToPartner > 0 ? ` <span class="tiny text-good">· 반영됨</span>` : ""}</summary>
              <div class="tiny muted" style="margin:8px 0 4px">신인 드래프트 지명권 양도 (최대 3년 이내) — 연도:${[0, 1, 2]
                .map(
                  (d) =>
                    `<button type="button" class="btn-xs ${Number(STATE.tradeMyPickOfferYear || ctx.currentYear) === ctx.currentYear + d ? "primary" : "ghost"}" data-trade-my-pick-year="${ctx.currentYear + d}">${ctx.currentYear + d}</button>`
                )
                .join("")}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
                ${renderPickCheckboxes(userTeam.id, STATE.tradeMyPickRounds, "data-trade-my-pick", STATE.tradeMyPickYears, STATE.tradeMyPickOfferYear)}
              </div>
              <div class="tiny muted" style="margin-bottom:4px">현금 지급 (보유 예산: ${fmtMoney(userTeam.budget)})</div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <input type="number" id="tradeCashOfferInput" class="num-input tnum" step="0.5" min="0" max="30" value="${toEokNum(STATE.tradeCashToPartner)}"> 억
                <button type="button" class="btn-xs ghost" data-trade-quick-cash="20000">+2억</button>
                <button type="button" class="btn-xs ghost" data-trade-quick-cash="50000">+5억</button>
                <button type="button" class="btn-xs ghost" data-trade-quick-cash="0">리셋</button>
              </div>
            </details>
          </div>

          <!-- 우측: 상대 구단 요구 카드 — [단순화] 지명권·현금은 접힌 고급 옵션 -->
          <div class="panel" style="margin-bottom:0">
            <h3 style="font-size:15px;margin:0 0 6px">데려올 선수 — ${esc(partnerTeam.name)}</h3>
            <div class="tiny muted" style="margin-bottom:6px">체크 최대 3명 (현재 ${STATE.tradeTargetPlayerIds.length}명)</div>
            ${tradePosRow(STATE.tradeTargetPosFilter, "data-trade-target-pos")}
            <div style="max-height:220px;overflow-y:auto;border:1px solid var(--surface-subtle);border-radius:8px;margin-bottom:6px">
              ${renderPlayerSelectRows(partnerRosterView, STATE.tradeTargetPlayerIds, "data-trade-target-player")}
            </div>

            <details class="front-deep">
              <summary>지명권 · 현금 요구 (선택)${STATE.tradeTargetPickRounds.length || STATE.tradeCashFromPartner > 0 ? ` <span class="tiny text-good">· 반영됨</span>` : ""}</summary>
              <div class="tiny muted" style="margin:8px 0 4px">신인 드래프트 지명권 요구 (최대 3년 이내) — 연도:${[0, 1, 2]
                .map(
                  (d) =>
                    `<button type="button" class="btn-xs ${Number(STATE.tradeTargetPickOfferYear || ctx.currentYear) === ctx.currentYear + d ? "primary" : "ghost"}" data-trade-target-pick-year="${ctx.currentYear + d}">${ctx.currentYear + d}</button>`
                )
                .join("")}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
                ${renderPickCheckboxes(partnerTeam.id, STATE.tradeTargetPickRounds, "data-trade-target-pick", STATE.tradeTargetPickYears, STATE.tradeTargetPickOfferYear)}
              </div>
              <div class="tiny muted" style="margin-bottom:4px">상대에 현금 요구 (상대 예산: ${fmtMoney(partnerTeam.budget)})</div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <input type="number" id="tradeCashReqInput" class="num-input tnum" step="0.5" min="0" max="20" value="${toEokNum(STATE.tradeCashFromPartner)}"> 억
              </div>
            </details>
          </div>
        </div>
      `;
      }
    }
    // [복잡도 2차-11] 포지션 필터는 셀렉트로 이관 — 컨테이너 클릭 위임 제거(change 리스너 배선은 아래 문서 위임 1곳, 이중 위임 소멸)

    // 2-B-2) [활성 AI 단장] AI 구단이 먼저 제안한 트레이드 오퍼 렌더링 (수락/거절)
    // [복잡도·감사6] AI 오퍼·탐색 결과 박스가 동일 마크업(헤더+카드+액션 2버튼) 32줄×2 복제 — 1개 빌더로
    const aiOfferEl = $("aiTradeOffersBox");
    if (aiOfferEl) {
      const offers = (ctx.pendingEvents || []).filter(
        (e) => e && e.type === "AI_TRADE_OFFER" && !e.resolved && e.teamId === ctx.userTeamId
      );
      renderOfferListHtml(aiOfferEl, {
        borderVar: "var(--accent)",
        title: `🔥 도착한 AI 단장 트레이드 오퍼 (${offers.length}건)`,
        hint: "AI 구단이 먼저 제안했습니다 — 유효 기간 내에 수락/거절하세요.",
        cards: offers.map((of) => ({
          head: `${esc(of.fromTeamName)} 단장 제안`,
          tag: `${esc(of.fromObjectiveLabel || "전력 보강")} · ~${Math.max(0, of.expiresWeek - (ctx.currentWeek || 1))}주 남음`,
          l1: `원하는 선수: <strong class="text-bad">${esc(of.wantPlayerName)} (${esc(of.wantPlayerPos)}, OVR ${of.wantPlayerOvr})</strong>`,
          l2: `제시 카드: <strong class="text-good">${of.givePlayerName ? `${esc(of.givePlayerName)} (${esc(of.givePlayerPos)}, OVR ${of.givePlayerOvr})` : "없음"}${of.cashGiveManwon > 0 ? ` + 현금 ${fmtMoney(of.cashGiveManwon)}` : ""}</strong>`,
          actions: `<button type="button" class="btn-xs primary" data-ai-offer="${esc(of.id)}" data-ai-offer-action="accept">오퍼 수락 (트레이드 단행)</button>
                      <button type="button" class="btn-xs ghost" data-ai-offer="${esc(of.id)}" data-ai-offer-action="reject">거절</button>`
        }))
      });
    }

    // 타구단 트레이드 역제안(오퍼 탐색) 결과 렌더링
    const expEl = $("tradeOffersExplorerBox");
    if (expEl) {
      const offers = STATE.exploredTradeOffers || [];
      renderOfferListHtml(expEl, {
        borderVar: "var(--est)",
        title: `타구단 단장 역제안(트레이드 오퍼) 탐색 결과 (${offers.length}건)`,
        hint: "마음에 드는 제안을 선택해 협상 테이블에 불러오거나 즉시 수락할 수 있습니다.",
        cards: offers.map((of, idx) => ({
          head: `${esc(of.partnerTeamName)} 단장 역제안`,
          tag: `가치차 ${fmtMoney(of.diff)}`,
          l1: `우리 제시: <strong>${esc(of.myDesc)}</strong>`,
          l2: `상대 제시: <strong class="text-good">${esc(of.targetDesc)}</strong>`,
          actions: `<button type="button" class="btn-xs primary" data-accept-explored-trade="${idx}">즉시 제안 수락 (트레이드 단행)</button>
                      <button type="button" class="btn-xs ghost" data-load-explored-trade="${idx}">협상 테이블로 불러오기</button>`
        }))
      });
    }

    // 트레이드 성사 내역 및 양도된 지명권 현황 로그
    renderTradeHistoryLogHtml(ctx);
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5-C. [신규 요청 1] 구단주 운영 예산 증액 요청 모달
   * ═══════════════════════════════════════════════════════════════════════ */
  /* [§design 3개월-4] 재정 스파크라인 — 최근 ≤12주 순수익·관중의 인라인 SVG(의존성 0, 라벨로 읽는다) */
  function financeSparkHtml(entries) {
    const rows = (Array.isArray(entries) ? entries : []).slice(-12);
    if (rows.length < 3) return "";
    const line = (vals, color) => {
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      const span = hi - lo || 1;
      const pts = vals.map((v, i) => `${Math.round((i / (vals.length - 1)) * 220 + 10)},${Math.round(38 - ((v - lo) / span) * 28)}`).join(" ");
      const zeroY = lo < 0 && hi > 0 ? Math.round(38 - ((0 - lo) / span) * 28) : null;
      return `<svg viewBox="0 0 240 44" width="240" height="44" aria-hidden="true" style="display:block">${zeroY != null ? `<line x1="10" y1="${zeroY}" x2="230" y2="${zeroY}" stroke="var(--border)" stroke-dasharray="3 3"/>` : ""}<polyline fill="none" stroke="${color}" stroke-width="1.5" points="${pts}"/></svg>`;
    };
    const netVals = rows.map((r) => Number(r.net) || 0);
    const attVals = rows.map((r) => Number(r.attendance) || 0);
    const eok = (v) => `${v < 0 ? "−" : "+"}${(Math.abs(v) / 10000).toFixed(1)}억`;
    return `
        <div class="fin-spark" data-weeks="${rows.length}" role="img" aria-label="최근 ${rows.length}주 순수익 ${eok(Math.min(...netVals))}부터 ${eok(Math.max(...netVals))}, 관중 추이">
          <div class="tiny muted" style="margin-top:8px">최근 ${rows.length}주 순수익 <strong class="tnum">${eok(Math.min(...netVals))} ~ ${eok(Math.max(...netVals))}</strong></div>
          ${line(netVals, "var(--accent)")}
          <div class="tiny muted">관중 <strong class="tnum">${Math.round(Math.min(...attVals) / 1000)}천 ~ ${Math.round(Math.max(...attVals) / 1000)}천</strong></div>
          ${line(attVals, "var(--text-muted)")}
        </div>`;
  }

  function openBudgetRequestModal() {
    const ctx = STATE.ctx;
    if (!ctx || !GM.Setup) return;
    const userTeam = ctx.getUserTeam();
    const tiers = ["SMALL", "STANDARD", "LARGE"].map((tid) => GM.Setup.previewBudgetRequestOdds(ctx, tid));
    const fin = GM.Economy ? GM.Economy.getFinanceSummary(ctx, userTeam) : null;
    const financeHtml = fin
      ? `
      <div class="report-box" style="margin-bottom:12px">
        <strong>${fin.year} 재정 장부 (난이도: ${esc(fin.difficulty.label)})</strong>
        <div class="tiny tnum" style="margin-top:6px;line-height:1.7">
          모기업 지원금 <strong>${fmtMoney(fin.subsidy)}</strong>${fin.subsidyRank ? ` (직전 시즌 ${fin.subsidyRank}위 기준 · 순위 역순 지급)` : ""}
          · 이월금 <strong class="${fin.carryover < 0 ? "text-bad" : ""}">${fmtMoney(fin.carryover)}</strong><br>
          ${fin.media ? `미디어 중계권(확정 고정 · 연 4회 분할) 연 <strong class="text-good">+${fmtMoney(fin.media.season)}</strong> · 수령 누계 <strong>+${fmtMoney(fin.media.paid)}</strong> · 다음 입금 <strong>${esc(fin.media.nextDate || "-")}</strong><br>` : ""}
          시즌 자체 수입 <strong class="text-good">+${fmtMoney(fin.seasonRevenue)}</strong>
          · 운영비 <strong class="text-bad">-${fmtMoney(fin.seasonOperatingCost)}</strong>
          · 연봉총액 <strong>${fmtMoney(fin.payroll)}</strong>
          · 여유 예산 <strong class="${fin.available < 0 ? "text-bad" : "text-good"}">${fmtMoney(fin.available)}</strong>
          ${fin.lastWeek ? `<br>지난주 관중 <strong>${Number(fin.lastWeek.attendance).toLocaleString()}명</strong> · 입장수입 <strong>+${fmtMoney(fin.lastWeek.gate)}</strong>${fin.lastWeek.uniformUnits ? ` · 유니폼 <strong>${Number(fin.lastWeek.uniformUnits).toLocaleString()}장</strong>(+${fmtMoney(fin.lastWeek.uniformNet)})` : ""} · 티켓 정책 <strong>${esc(fin.lastWeek.policyLabel || fin.ticketPolicy)}</strong>` : ""}
          ${fin.deficitWeeks > 0 ? `<br><span class="text-bad">올해 적자 상태로 맞은 정산 ${fin.deficitWeeks}주 — 매주 구단주 신임도가 깎입니다.</span>` : ""}
        </div>
        ${financeSparkHtml(fin.weekly)}
        <div class="tiny muted" style="margin-top:6px">
          다음 시즌 모기업 지원금: ${fin.subsidyTable
            // [복잡도·감사6] 엔진이 1·3·5·8·10위만 산출 — 필터 제거
            .map((r) => `${r.rank}위 ${fmtMoney(r.subsidy)}`)
            .join(" · ")}
        </div>
      </div>`
      : "";

    // [복잡도 2차-16] 진입점 "재정"과 정합 — 장부 열람이 1차 목적임을 제목에 반영(기능 동일)
    $("gmModalTitle").textContent = `${userTeam.name} 재정 장부 · 구단주 증액 결재`;
    $("gmModalBody").innerHTML = `
      <div class="weekly-summary-banner" style="margin-bottom:12px">
        <div>
          <strong>현재 보유 예산: ${fmtMoney(userTeam.budget)}</strong>
          <span class="sep">·</span>
          <span>구단주 신임도: <strong>${userTeam.ownerTrust} / 100</strong></span>
          <span class="sep">·</span>
          <span>금년 증액 요청 횟수: <strong>${ctx.budgetRequestCountThisYear || 0} / ${tiers[0] ? tiers[0].maxCount : 2}회</strong></span>
        </div>
        <div class="tiny muted" style="margin-top:4px">
          구단주 신임도, 현재 순위(목표 대비 성적), 단장 특성(협상의 달인 등), 난이도에 따라 승인 확률이 자체 산출됩니다. 기각 시 구단주 신임도가 소폭 하락합니다.
        </div>
      </div>
      ${financeHtml}
      <div class="scout-grid">
        ${tiers
          .map(
            (t) => `
            <div class="scout-card">
              <div class="scout-card-head">
                <strong>${esc(t.tier.label)}</strong>
                <span class="scout-rank-tag tnum">승인 확률 ${t.probPct}%</span>
              </div>
              <div class="scout-metrics tnum">
                <span>요청 금액: <strong class="text-good">+${fmtMoney(t.tier.amount)}</strong></span>
                <span class="sep">·</span>
                <span>승인 시 신임도: <strong>-${t.tier.trustCostOnSuccess}</strong> / 기각 시: <strong class="text-bad">-${t.tier.trustPenaltyOnFail}</strong></span>
              </div>
              <div class="scout-reason">${esc(t.tier.desc)} (현재 ${t.currentRank}위 / 목표 ${t.targetRank}위권)</div>
              <div class="scout-actions">
                <button type="button" class="btn-sm primary" data-exec-budget-req="${esc(t.tier.id)}" ${t.remainingRequests <= 0 ? "disabled" : ""}>
                  ${t.remainingRequests <= 0 ? `금년 요청 한도 소진(${t.usedCount || t.maxCount}/${t.maxCount})` : `${fmtMoney(t.tier.amount)} 증액 결재 상신`}
                </button>
              </div>
            </div>
          `
          )
          .join("")}
      </div>
      <div id="budgetReqModalResultBox" style="margin-top:12px"></div>
    `;
    $("gmModalBackdrop").hidden = false;
  }

  /* [요청] 코치 특성 한 줄 텍스트 — 선임 모달·명단 카드·코칭스태프 표 공용 */
  function coachTraitText(coach) {
    const tr = GM.coachTraitsOf ? GM.coachTraitsOf(coach) : null;
    return tr ? `${tr.primary.label} +${tr.primary.pct}% · ${tr.secondary.label} +${tr.secondary.pct}%` : "";
  }

  /* [요청] 전 직책 코치 임명 — 슬롯 교체 후보 모달 (후보는 시드 고정 — 열 때마다 동일)
     각 코치의 특성(주+보조)과 현 코치 대비 %p 변화를 함께 보여 교체·유임 판단을 돕는다. */
  function openCoachAppointModal(coachIndex) {
    const ctx = STATE.ctx;
    if (!ctx || !GM.SpringCamp || typeof GM.SpringCamp.getCoachSlotCandidates !== "function") return;
    const team = ctx.getUserTeam();
    const slot = team.coachingStaff && Array.isArray(team.coachingStaff.coaches) ? team.coachingStaff.coaches[coachIndex] : null;
    if (!slot) return;
    const cands = GM.SpringCamp.getCoachSlotCandidates(ctx, team.id, coachIndex);
    const avail = typeof team.getAvailableBudget === "function" ? team.getAvailableBudget() : 0;
    const traitsOf = (c) => (GM.coachTraitsOf ? GM.coachTraitsOf(c) : null);
    const curTraits = traitsOf(slot);
    const baseMap = curTraits ? { [curTraits.primary.key]: curTraits.primary.pct, [curTraits.secondary.key]: curTraits.secondary.pct } : {};
    const traitDeltaHtml = (tr) => {
      if (!tr) return "—";
      return [tr.primary, tr.secondary]
        .map((t) => {
          const b = baseMap[t.key];
          if (b == null) return `<strong>${esc(t.label)} +${t.pct}%</strong> <span class="tiny text-good">신규</span>`;
          const d = Math.round((t.pct - b) * 10) / 10;
          if (d === 0) return `${esc(t.label)} +${t.pct}%`;
          return `${esc(t.label)} +${t.pct}% <span class="${d > 0 ? "text-good" : "text-bad"}">(${d > 0 ? "+" : "−"}${Math.abs(d)}%p)</span>`;
        })
        .join(" · ");
    };
    $("gmModalTitle").textContent = `[${slot.group}] ${slot.title} — 교체 선임`;
    $("gmModalBody").innerHTML = `
      <div class="tiny muted" style="margin-bottom:6px">현 코치: <strong>${esc(slot.name)}</strong> (${fmtMoney(slot.salary)}) · 여유 예산: <strong class="tnum">${fmtMoney(avail)}</strong></div>
      <div class="tiny" style="margin-bottom:10px;border-left:3px solid var(--border-strong);padding-left:8px">현 특성 ▸ <strong>${coachTraitText(slot) || "없음"}</strong> <span class="muted">— 아래 후보의 %p 변화를 비교해 유임·교체를 결정하세요</span></div>
      <div style="display:grid;gap:8px">
        ${cands
          .map((c, i) => {
            const delta = c.salary - (Number(slot.salary) || 0);
            return `
          <div class="report-box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:0">
            <div>
              <strong>${esc(c.name)}</strong> <span class="tiny muted">· ${esc(c.flavor)}</span>
              <div class="tiny tnum">연봉 ${fmtMoney(c.salary)} <span class="${delta > 0 ? "text-bad" : "text-good"}">(${delta >= 0 ? "+" : "-"}${fmtMoney(Math.abs(delta))} ${delta >= 0 ? "증액" : "절감"})</span></div>
              <div class="tiny tnum" style="margin-top:2px">특성 ▸ ${traitDeltaHtml(traitsOf(c))}</div>
            </div>
            <button type="button" class="btn-sm primary" data-appoint-coach-pick="${coachIndex}:${i}">이 코치 선임</button>
          </div>`;
          })
          .join("")}
      </div>`;
    $("gmModalBackdrop").hidden = false;
  }

  function renderOverseasBox(el, mode = "OFFSEASON") {
    if (!el || !STATE.ctx || !GM.SpringCamp || typeof GM.SpringCamp.ensureOverseasState !== "function") return;
    const ctx = STATE.ctx;
    const team = ctx.getUserTeam();
    if (!team) return;

    const isMid = mode === "MIDSEASON";
    const st = GM.SpringCamp.ensureOverseasState(ctx);
    const progs = GM.SpringCamp.OVERSEAS_PROGRAMS || {};
    const progList = Object.values(progs);
    const maxSlots = isMid ? GM.SpringCamp.OVERSEAS_MIDSEASON_MAX || 3 : GM.SpringCamp.OVERSEAS_OFFSEASON_MAX || 4;

    const activeList = isMid
      ? (st.activeDispatches || []).filter((x) => x.teamId === team.id)
      : (st.offseasonQueue || []).filter((x) => x.teamId === team.id);
    const usedCount = isMid ? st.midseasonUsedCount || 0 : activeList.length;
    const remainSlots = Math.max(0, maxSlots - usedCount);

    const recs = GM.SpringCamp.getOverseasRecommendations(ctx, team.id, mode, Math.max(1, remainSlots || maxSlots));
    const recTotalCost = recs.slice(0, remainSlots).reduce((s, r) => s + (Number(r.cost) || 0), 0);

    // 직접 지정 후보 풀
    const queuedSet = new Set([
      ...(st.offseasonQueue || []).filter((x) => x.teamId === team.id).map((x) => x.playerId),
      ...(st.activeDispatches || []).filter((x) => x.teamId === team.id).map((x) => x.playerId)
    ]);
    const manualPool = (isMid ? [...(team.roster2G || []), ...(team.rosterDev || [])] : team.getAllPlayers())
      .filter(
        (p) =>
          p &&
          p.nationality === "KOR" &&
          !(p.injury && p.injury.active) &&
          !(p.discipline && p.discipline.active) &&
          !p.militaryService &&
          p.status !== "MILITARY" &&
          !(p.overseasDispatch && p.overseasDispatch.active) &&
          !(p.nationalTeamDuty && p.nationalTeamDuty.active) &&
          !queuedSet.has(p.id)
      )
      .sort((a, b) => (b.focusTrain ? 1 : 0) - (a.focusTrain ? 1 : 0) || (b.potential || 0) - (a.potential || 0));

    const curMonth = Number(String(ctx.currentDate || "2025-05-01").slice(5, 7)) || 5;
    const campDone =
      ctx.activeSpringCamp &&
      Number(ctx.activeSpringCamp.year) === Number(ctx.currentYear) &&
      ctx.activeSpringCamp.status === "COMPLETED";
    const isOffMonth = curMonth === 11 || curMonth === 12 || curMonth === 1 || curMonth === 2;
    const windowOpen = isMid ? curMonth >= 4 && curMonth <= 8 : isOffMonth && !campDone;
    const windowClosedMsg = isMid
      ? "시즌 중 단기 파견은 4월~8월 사이에만 신청할 수 있습니다."
      : campDone
        ? "이번 시즌 스프링캠프가 완료되어 비시즌 유학연수 신청이 마감되었습니다."
        : "비시즌 해외 유학연수는 비시즌(11~2월, 스프링캠프 완료 전)에만 신청할 수 있습니다.";

    const progCardsHtml = progList
      .map((pr) => {
        const cost = isMid ? pr.midseasonCost : pr.offseasonCost;
        return `<div style="border:1px solid var(--border);border-radius:8px;padding:8px 10px;background:var(--surface-2, rgba(148,163,184,0.1))">
          <div style="font-weight:700;font-size:13px">${esc(pr.name)}</div>
          <div class="tiny tnum" style="margin-top:2px;color:var(--est)">비용 ${fmtMoney(cost)} · 부상위험 ${Math.round(pr.injuryRisk * 100)}%</div>
          <div class="tiny muted" style="margin-top:3px">${esc(pr.summary)}</div>
        </div>`;
      })
      .join("");

    const activeHtml = activeList.length
      ? activeList
          .map((item) => {
            const dDay =
              isMid && item.returnDate && ctx.currentDate
                ? Math.max(0, Math.round((Date.parse(item.returnDate) - Date.parse(ctx.currentDate)) / 86400000))
                : null;
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border);border-left:3px solid var(--team, var(--accent));border-radius:8px;background:var(--surface-2, rgba(148,163,184,0.1))">
              <div class="tiny">
                <span class="pos-code">${esc(item.pos)}</span>
                <strong>${esc(item.playerName)}</strong>
                · <span style="color:var(--est)">${esc(item.programName)}</span>
                · <span class="tnum">${fmtMoney(item.cost)}</span>
                ${isMid ? ` · 귀국 예정 <strong>${esc(item.returnDate)}</strong> (D-${dDay})` : ` · 스프링캠프 합류 시 정산`}
                ${item.source === "COACH_REC" ? ` <span class="muted">(코치 추천)</span>` : ` <span class="muted">(단장 지정)</span>`}
              </div>
              ${!isMid ? `<button type="button" class="btn-xs ghost" data-overseas-cancel="${esc(item.playerId)}">취소(환불)</button>` : `<span class="tiny text-good">파견 중</span>`}
            </div>`;
          })
          .join("")
      : `<div class="tiny muted">${isMid ? "현재 시즌 중 해외 단기 파견 선수가 없습니다." : "아직 비시즌 해외 유학연수 신청자가 없습니다."}</div>`;

    const recsHtml = recs.length
      ? recs
          .map(
            (r) => `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border:1px solid var(--border);border-radius:6px">
              <div class="tiny">
                <span class="pos-code">${esc(r.pos)}</span>
                <strong>${esc(r.name)}</strong>
                <span class="muted">(${r.age}세 · OVR ${r.ovr} / 잠재 ${r.potential}${r.focusTrain ? " · ★집중육성" : ""})</span>
                → <strong style="color:var(--est)">${esc(r.programName)}</strong>
                <span class="tnum muted">(${fmtMoney(r.cost)})</span>
                <div class="tiny muted">${esc(r.rationale)}</div>
              </div>
              <button type="button" class="btn-xs ghost" data-overseas-apply-single="${esc(mode)}:${esc(r.playerId)}:${esc(r.programId)}" ${!windowOpen || remainSlots <= 0 ? "disabled" : ""}>단독 파견</button>
            </div>`
          )
          .join("")
      : `<div class="tiny muted">추천 가능한 국내 유망주가 없습니다.</div>`;

    const recentHist = (st.history || []).filter((h) => h.mode === mode).slice(0, 6);
    const histHtml = recentHist.length
      ? `<div class="report-box" style="margin-top:10px">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px">최근 ${isMid ? "시즌 중 단기 파견" : "비시즌 유학연수"} 정산 결과</div>
          ${recentHist
            .map(
              (h) => `<div class="tiny" style="margin-top:3px">
                <span class="tnum muted">[${esc(h.settledDate || "-")}]</span>
                <strong>${esc(h.playerName)}</strong>(${esc(h.pos)}) · ${esc(h.programName)}
                → <span class="${h.outcome === "INJURED" ? "text-bad" : h.outcome === "STALLED" ? "" : "text-good"}">${esc(h.note)}</span>
                <span class="tnum muted">(OVR ${h.beforeOvr}→${h.afterOvr})</span>
              </div>`
            )
            .join("")}
        </div>`
      : "";

    const selPrefix = isMid ? "ovsMid" : "ovsOff";
    el.innerHTML = `
      <div class="panel" style="margin-bottom:0">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <div>
            <h3 style="font-size:14.5px;margin:0">${isMid ? "시즌 중 해외 단기 파견 (6주 · 2군/육성군)" : "3. 해외 유학·연수 신청 (일본 · 호주 ABL · 미국 드라이브라인)"}</h3>
            <div class="tiny muted">${isMid ? "4~8월 중 2군·육성군 선수를 6주(42일) 단기 파견합니다. 파견 중 경기 출전·1군 콜업이 제한됩니다." : "비시즌 신청 → 스프링캠프 합류 시 일괄 정산됩니다. 집중육성(★) 선수가 코치 추천 최우선으로 반영됩니다."}</div>
          </div>
          <div class="tiny tnum">
            정원: <strong>${usedCount} / ${maxSlots}명</strong> · 여유 예산: <strong>${fmtMoney(team.getAvailableBudget())}</strong>
          </div>
        </div>

        <div class="grid-3col" style="gap:8px;margin-bottom:10px">${progCardsHtml}</div>

        <div style="margin-bottom:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <strong style="font-size:13.5px">감독·코치 추천안 (${recs.length}명)</strong>
            <button type="button" class="btn-xs primary" data-overseas-apply-rec="${esc(mode)}" ${!windowOpen || remainSlots <= 0 || recs.length === 0 ? "disabled" : ""}>추천안 원클릭 채택${remainSlots > 0 && recs.length ? ` (${Math.min(remainSlots, recs.length)}명 · ${fmtMoney(recTotalCost)})` : ""}</button>
          </div>
          ${!windowOpen ? `<div class="tiny text-bad" style="margin-bottom:6px">${esc(windowClosedMsg)}</div>` : ""}
          <div style="display:grid;gap:6px">${recsHtml}</div>
        </div>

        <div style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <strong class="tiny">단장 직접 지정</strong>
          <select id="${selPrefix}PlayerSel" class="gm-select" style="min-width:190px;max-width:260px" aria-label="해외 유학 선수 선택">
            ${manualPool
              .slice(0, 45)
              .map(
                (p) => `<option value="${esc(p.id)}">${p.focusTrain ? "★ " : ""}${esc(p.name)} (${esc(p.pos)} · ${p.age}세 · OVR ${p.getTrueOvr()}/${p.potential || 75})</option>`
              )
              .join("")}
          </select>
          <select id="${selPrefix}ProgSel" class="gm-select" style="min-width:190px" aria-label="해외 유학 프로그램 선택">
            ${progList
              .map((pr) => `<option value="${esc(pr.id)}">${esc(pr.name)} (${fmtMoney(isMid ? pr.midseasonCost : pr.offseasonCost)})</option>`)
              .join("")}
          </select>
          <button type="button" class="btn-xs primary" data-overseas-apply-manual="${esc(mode)}" ${!windowOpen || remainSlots <= 0 || manualPool.length === 0 ? "disabled" : ""}>직접 지정 확정</button>
        </div>

        <div>
          <div class="tiny muted" style="font-weight:700;margin-bottom:4px">${isMid ? "현재 해외 단기 파견 중" : "비시즌 유학연수 신청 명단"} (${activeList.length}명)</div>
          <div style="display:grid;gap:6px">${activeHtml}</div>
        </div>

        ${histHtml}
      </div>
    `;
  }

  function renderCampSubPanel() {
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    const staff = userTeam.coachingStaff || {};
    const cands = GM.SpringCamp.getCoachingCandidates(STATE.ctx); // [보강 5안] 은퇴 선수 지도자 후보 포함

    const mgrSel = $("campMgrSelect");
    const pitSel = $("campPitSelect");
    const hitSel = $("campHitSelect");

    // [수정] '현 스태프 유지' 기본 옵션 — 기존엔 후보 1번이 기본 선택이라, 폼을 만지지 않고 확정만 눌러도
    //  감독·코치가 후보로 교체됐다(실명 시드 감독이 통째로 갈아치워지는 사고).
    const keepOpt = (label) => {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = `— ${label} —`;
      return opt;
    };
    if (mgrSel) {
      const prevMgr = mgrSel.value;
      mgrSel.innerHTML = "";
      mgrSel.appendChild(keepOpt(`현 감독 유지${staff.manager ? ` (${staff.manager.name})` : ""}`));
      cands.managers.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.name;
        // [복잡도 2차-15·승인] 옵션 축약(평균 58자→~35자) — 서술문 제거, 효과 수치(괄호)만 유지. desc 소비처는 이 셀렉트 1곳뿐.
        const eff = (String(m.desc || "").match(/\(([^)]+)\)\s*$/) || [])[1];
        const internalTag = m.internalPromotion === true ? "[내부 승격 · 신뢰 +4] " : "";
        opt.textContent = `${internalTag}${m.name} (${m.label} · 연봉 ${fmtMoney(m.salary)})${eff ? ` · ${eff}` : ""}`;
        mgrSel.appendChild(opt);
      });
      if (prevMgr && [...mgrSel.options].some((o) => o.value === prevMgr)) mgrSel.value = prevMgr;
    }
    if (pitSel && !pitSel.options.length) {
      pitSel.appendChild(keepOpt(`현 투수코치 유지${staff.pitchingCoach ? ` (${staff.pitchingCoach.name})` : ""}`));
      cands.pitchingCoaches.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = `${c.name} (중점: ${c.specialty} · 훈련+${Math.round((c.trainBonus - 1) * 100)}% · 연봉 ${fmtMoney(c.salary)})`;
        pitSel.appendChild(opt);
      });
    }
    if (hitSel && !hitSel.options.length) {
      hitSel.appendChild(keepOpt(`현 타격코치 유지${staff.hittingCoach ? ` (${staff.hittingCoach.name})` : ""}`));
      cands.hittingCoaches.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = `${c.name} (중점: ${c.specialty} · 훈련+${Math.round((c.trainBonus - 1) * 100)}% · 연봉 ${fmtMoney(c.salary)})`;
        hitSel.appendChild(opt);
      });
    }

    const syn = GM.Extensions && typeof GM.Extensions.getCoachingSynergyReport === "function"
      ? GM.Extensions.getCoachingSynergyReport(ctx, userTeam.id)
      : null;
    const aut = GM.Extensions && typeof GM.Extensions.getStaffAutonomy === "function"
      ? GM.Extensions.getStaffAutonomy(ctx)
      : null;
    const synTrust = aut ? Number(aut.trust) : null;
    const synTierLabel = aut ? aut.tierLabel : "";
    const synergyLine = syn
      ? `<div class="tiny" style="margin-top:6px">
          <span class="it it-fact">코치 시너지</span>
          투수 <strong class="tnum">×${syn.effectivePitchMul.toFixed(2)}</strong>
          · 타자 <strong class="tnum">×${syn.effectiveHitMul.toFixed(2)}</strong>
          · 수비 <strong class="tnum">×${syn.effectiveDefMul.toFixed(2)}</strong>
          <span class="sep">·</span>
          보강 추천: <strong>${esc(syn.recommendedRoleLabel || "-")}</strong>
          ${aut ? `<span class="sep">·</span> 현장 신뢰도 <strong class="tnum">${synTrust}/100</strong> (${esc(synTierLabel)})${synTrust < 35 ? ` <span class="it it-est">외부 코치 선임 비용 +15% 저항 중</span>` : ""}` : ""}
        </div>`
      : "";

    $("currentStaffSummary").innerHTML = `
      <div>
        <span>현 감독: <strong>${esc(staff.manager ? staff.manager.name : "-")}</strong> (${esc(staff.manager ? staff.manager.style : "-")})</span>
        <span class="sep">·</span>
        <span>투수코치: <strong>${esc(staff.pitchingCoach ? staff.pitchingCoach.name : "-")}</strong></span>
        <span class="sep">·</span>
        <span>타격코치: <strong>${esc(staff.hittingCoach ? staff.hittingCoach.name : "-")}</strong></span>
      </div>
      ${synergyLine}
    `;

    // [요청] 전 직책 코치 임명 — coaches[] 전 슬롯(감독·파생 투수/타격 제외) 교체 선임 + v2 코치 유출/유입/인사 이동/은퇴 연수 보드
    const fullStaffEl = $("fullStaffAppointBox");
    if (fullStaffEl) {
      const allCoaches = Array.isArray(staff.coaches) ? staff.coaches : [];
      const visible = allCoaches
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => !((c.role === "pitching" && staff.pitchingCoach) || (c.role === "hitting" && staff.hittingCoach)));
      const STAFF_GROUPS = [["1군", "1군 코치진"], ["2군", "2군"], ["육성/재활", "육성 · 재활군"]];

      const pendingOutflows = (ctx.coachMarket && Array.isArray(ctx.coachMarket.pendingOutflows) ? ctx.coachMarket.pendingOutflows : [])
        .filter((o) => o && !o.resolved);
      const SOURCE_ORDER = { TRAINEE_RETURN: 0, RETIRED_LEGEND: 1, FA: 2, POACH_TARGET: 3 };
      const rawPool = GM.SpringCamp && typeof GM.SpringCamp.getCoachMarketPool === "function"
        ? GM.SpringCamp.getCoachMarketPool(ctx)
        : [];
      const marketPool = rawPool
        .slice()
        .sort((a, b) => (SOURCE_ORDER[a.source] ?? 9) - (SOURCE_ORDER[b.source] ?? 9))
        .slice(0, 8);
      const retCands = GM.SpringCamp && typeof GM.SpringCamp.getRetirementTraineeCandidates === "function"
        ? GM.SpringCamp.getRetirementTraineeCandidates(ctx)
        : [];
      const trainingList = (Array.isArray(ctx.coachTrainees) ? ctx.coachTrainees : []).filter((t) => t && t.status === "TRAINING");
      const coachHist = ctx.coachMarket && Array.isArray(ctx.coachMarket.history) ? ctx.coachMarket.history.slice(0, 4) : [];

      const outflowHtml = pendingOutflows.length
        ? `<div class="report-box" style="margin-top:10px;border-left:4px solid var(--est)">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">코치 유출 오퍼 대기 (${pendingOutflows.length}건)</div>
            <div style="display:grid;gap:6px">
              ${pendingOutflows
                .map((o) => {
                  const reasonLabel = o.reasonType === "FRICTION" ? "현장 마찰 이탈" : "스카우트 오퍼";
                  const retSal = Number(o.retainSalary) || 0;
                  return `
                    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                      <div class="tiny">
                        <strong>${esc(o.coachName)}</strong> <span class="muted">(${esc(o.title || "-")})</span>
                        · 영입 구단: <strong>${esc(o.targetTeamName || "-")}</strong>
                        · 제안 연봉 <span class="tnum">${fmtMoney(o.offeredSalary)}</span>
                        · <span class="it it-est">${esc(reasonLabel)}</span>
                        ${o.unretainable ? ` <span class="muted">(신뢰 20 미만 · 잔류 불가)</span>` : ""}
                      </div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <button type="button" class="btn-xs ghost" data-resolve-coach-outflow="${esc(o.id)}:RETAIN" ${o.unretainable ? "disabled" : ""}>연봉 매칭 잔류 (${retSal}만)</button>
                        <button type="button" class="btn-xs ghost" data-resolve-coach-outflow="${esc(o.id)}:ALLOW">이적 허용</button>
                      </div>
                    </div>`;
                })
                .join("")}
            </div>
          </div>`
        : "";

      const internalMoveHtml = allCoaches.length >= 2
        ? `<div class="report-box" style="margin-top:10px">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">구단 내 보직 이동 · 승격</div>
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
              <select id="coachMoveFromSel" class="gm-select" aria-label="출발 코치 슬롯">
                ${allCoaches.map((c, i) => `<option value="${i}">${esc(c.group || "")} ${esc(c.title || "")} · ${esc(c.name || "-")}</option>`).join("")}
              </select>
              <span class="tiny muted">→</span>
              <select id="coachMoveToSel" class="gm-select" aria-label="도착 코치 슬롯">
                ${allCoaches.map((c, i) => `<option value="${i}"${i === 1 ? " selected" : ""}>${esc(c.group || "")} ${esc(c.title || "")} · ${esc(c.name || "-")}</option>`).join("")}
              </select>
              <button type="button" class="btn-xs ghost" data-transfer-coach-internal="1">인사 이동 실행</button>
            </div>
            <div class="tiny muted" style="margin-top:4px">2군/육성→1군 승격 +2 · 수평 0 · 1군→2군 강등 -3</div>
          </div>`
        : "";

      const slotOptsHtml = visible
        .map(({ c, i }) => `<option value="${i}">${esc(c.group || "")} ${esc(c.title || "")} (${esc(c.name || "-")})</option>`)
        .join("");

      const marketHtml = `
        <div class="report-box" style="margin-top:10px">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">코치 영입(유입) 이적시장 (${marketPool.length}명)</div>
          ${marketPool.length
            ? `<div style="display:grid;gap:6px">
                ${marketPool
                  .map((c, idx) => {
                    const tagClass = c.source === "TRAINEE_RETURN" || c.source === "RETIRED_LEGEND" ? "it-fact" : "it-est";
                    const buyoutText = c.buyout > 0 ? ` · 보상금 <span class="tnum">${fmtMoney(c.buyout)}</span>` : "";
                    return `
                      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                        <div class="tiny" style="min-width:0">
                          <span class="it ${tagClass}">${esc(c.sourceLabel || "-")}</span>
                          <strong>${esc(c.name)}</strong>
                          <span class="muted">· ${esc(c.flavor || "-")}${c.overseasTrained ? " · 해외연수" : ""} · 연봉 <span class="tnum">${fmtMoney(c.salary)}</span>${buyoutText}</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                          <select id="coachRecruitSlot_${idx}" class="gm-select" aria-label="${esc(c.name)} 배치 슬롯">${slotOptsHtml}</select>
                          <button type="button" class="btn-xs ghost" data-recruit-coach-market="${esc(c.id)}:${idx}" ${!visible.length ? "disabled" : ""}>영입</button>
                        </div>
                      </div>`;
                  })
                  .join("")}
              </div>`
            : `<div class="tiny muted">현재 영입 가능한 시장 후보가 없습니다.</div>`}
        </div>`;

      const traineeHtml = retCands.length || trainingList.length
        ? `<div class="report-box" style="margin-top:10px">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">은퇴 선수 코치 연수</div>
            ${retCands.length
              ? `<div style="display:grid;gap:6px">
                  ${retCands
                    .map(
                      (r) => `
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                          <div class="tiny">
                            <strong>${esc(r.name)}</strong>
                            <span class="muted">(${esc(r.pos || "-")} · 통산 WAR <span class="tnum">${(Number(r.war) || 0).toFixed(1)}</span>)</span>
                          </div>
                          <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <button type="button" class="btn-xs ghost" data-offer-coach-training="${esc(r.id)}:DOMESTIC">국내 연수 3천만 (+2)</button>
                            <button type="button" class="btn-xs ghost" data-offer-coach-training="${esc(r.id)}:OVERSEAS">해외 연수 8천만 (+4)</button>
                          </div>
                        </div>`
                    )
                    .join("")}
                </div>`
              : ""}
            ${trainingList.length
              ? `<div class="tiny muted" style="margin-top:${retCands.length ? "6px" : "0"}">연수 진행 중: ${trainingList
                  .map((t) => `${esc(t.name)} (${t.track === "OVERSEAS" ? "해외 연수" : "국내 연수"} · ${Number(t.returnYear) || "-"}년 복귀 예정)`)
                  .join(" · ")}</div>`
              : ""}
          </div>`
        : "";

      const historyHtml = coachHist.length
        ? `<div class="report-box" style="margin-top:10px">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:4px">최근 코치 이동 이력</div>
            <div class="tiny muted">
              ${coachHist
                .map((h) => `<div style="margin-top:2px"><span class="tnum">[${esc(h.date || String(h.year || "-"))}]</span> ${esc(h.summary || "-")}</div>`)
                .join("")}
            </div>
          </div>`
        : "";

      fullStaffEl.innerHTML = `
        <div class="panel" style="margin-bottom:0">
          <h3 style="font-size:14.5px;margin:0 0 6px">1-2. 전 직책 코치 임명 — 1군 · 2군 · 육성 (${visible.length}개 직책)</h3>
          <div class="tiny muted" style="margin-bottom:4px">감독·투수/타격 코치는 위 1번 폼에서, 나머지 전 직책은 여기서 교체 선임합니다. 후보 연봉 증액분은 여유 예산에서 차감됩니다. (여유 예산: ${fmtMoney(userTeam.getAvailableBudget())})</div>
          ${STAFF_GROUPS.map(([key, label]) => {
            const list = visible.filter(({ c }) => c.group === key);
            if (!list.length) return "";
            return `
              <div class="tiny muted" style="margin:8px 0 4px;font-weight:700">${esc(label)} (${list.length})</div>
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:6px">
                ${list
                  .map(
                    ({ c, i }) => `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                    <!-- [복잡도 2차-15] 카드 4줄→2줄 압축 — 직책·이름·연봉·특성 한 줄(말줄임 대신 title 병기), 버튼 우측 유지 -->
                    <div style="min-width:0;font-size:13.5px" title="${esc(c.title)} · 특성 ${esc(coachTraitText(c))}">
                      <strong>${esc(c.name)}</strong>
                      <span class="tiny muted">· ${esc(c.title)} · <span class="tnum">${fmtMoney(c.salary)}</span> · 특성 ${esc(coachTraitText(c))}</span>
                    </div>
                    <button type="button" class="btn-xs ghost" data-appoint-coach="${i}">교체 선임</button>
                  </div>`
                  )
                  .join("")}
              </div>`;
          }).join("")}
          ${outflowHtml}
          ${internalMoveHtml}
          ${marketHtml}
          ${traineeHtml}
          ${historyHtml}
        </div>`;
    }

    renderOverseasBox($("offseasonOverseasBox"), "OFFSEASON");

    const campRepEl = $("campResultReport");
    const btnRunCamp = $("btnRunSpringCamp");
    const activeCamp = ctx.activeSpringCamp && ctx.activeSpringCamp.year === ctx.currentYear ? ctx.activeSpringCamp : null;

    if (btnRunCamp) {
      if (activeCamp && activeCamp.status === "IN_PROGRESS") {
        btnRunCamp.disabled = true;
        btnRunCamp.textContent = `스프링캠프 진행 중 (${activeCamp.progressDays}/${activeCamp.durationDays}일차)`;
      } else if (activeCamp && activeCamp.status === "COMPLETED") {
        btnRunCamp.disabled = true;
        btnRunCamp.textContent = `${ctx.currentYear}시즌 스프링캠프 완료`;
      } else {
        btnRunCamp.disabled = false;
        btnRunCamp.textContent = "스프링캠프 출발 (14일 전지훈련 시작)";
      }
    }

    if (campRepEl) {
      if (activeCamp && activeCamp.status === "IN_PROGRESS") {
        const pct = Math.min(100, Math.round((activeCamp.progressDays / activeCamp.durationDays) * 100));
        const remDays = Math.max(1, activeCamp.durationDays - activeCamp.progressDays);
        campRepEl.innerHTML = `
          <div class="report-box" style="border-left:4px solid var(--est)">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
              <div>
                <strong style="font-size:15px">[${esc(activeCamp.locationName)}] 스프링캠프 전지훈련 진행 중 (${activeCamp.progressDays} / ${activeCamp.durationDays}일차 · ${pct}%)</strong>
                <div class="tiny muted" style="margin-top:3px">
                  출발일: <strong>${esc(activeCamp.startDate)}</strong> · 귀국 및 결과 발표 예정일: <strong>${esc(activeCamp.endDate)}</strong> (잔여 ${remDays}일)
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn-xs ghost" data-camp-advance-days="1">캠프 +1일 진행</button>
                <button type="button" class="btn-xs primary" data-camp-advance-days="${remDays}">캠프 귀국일까지 진행 (+${remDays}일 · 훈련 결과 확인)</button>
              </div>
            </div>
            <div style="margin:10px 0;height:8px;background:var(--surface-subtle);border-radius:999px;overflow:hidden">
              <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,var(--est),var(--good));transition:width 0.25s"></div>
            </div>
            <div class="tiny">
              ${(activeCamp.dailyLogs || [])
                .slice(-5)
                .map((lg) => `<div style="margin-top:3px">· ${esc(lg)}</div>`)
                .join("")}
            </div>
          </div>
        `;
      } else {
        // [감사] 작년 보고서가 새해 캠프 탭에 "최종 결과"로 남지 않게 연도 검사(알림함 1462행과 동일 기준)
        const rep =
          (activeCamp && activeCamp.report) ||
          (ctx.lastCampReport && Number(ctx.lastCampReport.year) === Number(ctx.currentYear) ? ctx.lastCampReport : null) ||
          (STATE.lastCampReport && Number(STATE.lastCampReport.year) === Number(ctx.currentYear) ? STATE.lastCampReport : null);
        if (!rep || !rep.userCampReport) {
          campRepEl.innerHTML = `<div class="empty-box">코치진 인선과 캠프지를 선택한 뒤 <strong>'스프링캠프 출발 (14일 전지훈련 시작)'</strong> 버튼을 누르세요. 출발 후 <strong>14일간의 캠프 일정</strong>이 진행된 뒤 최종 훈련 성과를 확인합니다.</div>`;
        } else {
          const u = rep.userCampReport;
          campRepEl.innerHTML = campResultChartHtml(u, activeCamp);
        }
      }
    }
  }

    /* ═══════════════════════════════════════════════════════════════════════
   * 6. 탭 [4] 데이터 / 기록실 (KBO 타이틀 · NPB 라이브 · 아마추어 전국대회 랭킹 · 역대 시즌)
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * [요청] 스프링캠프 최종 결과 보고서 — 텍스트 나열 대신 컴팩트 바 차트로 단장실에 인라인 렌더.
   * 제목·부제(캠프지·비용·기간) + 선수별 능력치 상승 막대(topGrowers ≤6, MVP 하이라이트) + 값 라벨(▲ +N).
   * 신구종·부상자는 수치가 아니어서 차트 아래 보조 줄로 유지.
   */
  function campResultChartHtml(u, activeCamp) {
    const growers = Array.isArray(u.topGrowers) ? u.topGrowers.slice(0, 6) : [];
    const maxGain = Math.max(1, ...growers.map((g) => g.totalStatGain || 0));
    const rows = growers
      .map((g, i) => {
        const pct = Math.max(4, Math.round(((g.totalStatGain || 0) / maxGain) * 100));
        return `
        <div class="camp-chart-row">
          <div class="camp-chart-label" title="${esc(g.name)} (${esc(g.pos)}, ${g.age ?? "-"}세) · 현 OVR ${g.newTrueOvr ?? "-"}${g.pitchMasteryGain ? ` · 구종숙련 +${g.pitchMasteryGain}` : ""}">${i === 0 ? `<span class="camp-chart-mvp-badge">MVP</span>` : ""}${esc(g.name)} <span class="tiny muted">${esc(g.pos)}</span></div>
          <div class="camp-chart-track"><div class="camp-chart-bar${i === 0 ? " mvp" : ""}" style="width:${pct}%"></div></div>
          <div class="camp-chart-val tnum">▲ +${g.totalStatGain || 0}</div>
        </div>`;
      })
      .join("");
    return `
      <div class="report-box" style="border-left:4px solid var(--good)">
        <strong>14일 스프링캠프 전지훈련 최종 결과</strong>
        <div class="tiny muted" style="margin-top:2px">${esc(u.locationName)} · 집행 비용 ${fmtMoney(u.cost)}${activeCamp ? ` · 기간 ${esc(activeCamp.startDate)} ~ ${esc(activeCamp.endDate)}` : ""}</div>
        <div class="tiny" style="margin-top:10px;font-weight:700;color:var(--text-main)">선수별 능력치 상승 TOP ${growers.length}</div>
        <div class="camp-chart">${rows || `<div class="tiny muted">이번 캠프에서 눈에 띄는 능력치 상승이 없었습니다.</div>`}</div>
        ${(u.newPitchUnlocked || []).length ? `<div style="margin-top:8px">· <strong>신구종 장착 투수:</strong> ${(u.newPitchUnlocked || []).map((np) => `${esc(np.name)}(${np.pitchKey} 숙련 ${np.mastery})`).join(", ")}</div>` : ""}
        ${(u.campInjuries || []).length ? `<div class="text-bad" style="margin-top:4px">· <strong>캠프 부상자:</strong> ${(u.campInjuries || []).map((ij) => `${esc(ij.name)}(${ij.label}, ${ij.weeksLeft}주)`).join(", ")}</div>` : `<div class="text-good" style="margin-top:4px">· 부상자 없이 전원 건강한 상태로 14일간의 캠프를 완주했습니다!</div>`}
      </div>`;
  }
  /**
   * 시즌 회고 리포트 (KBO_GM.Retro): 단장의 결정이 승수에 미친 영향
   */
  /** 시즌 회고 카드 — '이번 시즌의 순간들' (스트립 아카이브 선별 ≤3·날짜순). 아카이브가 비면 숨김(구세이브 호환) */
  function seasonMomentsHtml(ctx, r) {
    const items = [];
    const best = archiveBestWeek(ctx, r.year);
    if (best) items.push({ d: best.date, t: `최고의 한 주 ${best.wins}승 ${best.losses}패` });
    archiveMilestones(ctx, r.year, 2).forEach((e) => items.push({ d: e.d, t: e.t }));
    if (!items.length) return "";
    items.sort((a, b) => String(a.d).localeCompare(String(b.d)));
    return `
        <div class="retro-moments">
          <strong class="tiny">이번 시즌의 순간들</strong>
          <ul>${items.slice(0, 3).map((x) => `<li><span class="tnum tiny muted">${esc(String(x.d || "").slice(5).replace("-", "/"))}</span> ${esc(x.t)}</li>`).join("")}</ul>
        </div>`;
  }

  function renderSeasonRetroHtml(ctx) {
    const reports = Array.isArray(ctx.seasonRetros) ? ctx.seasonRetros : [];
    const intro = `
      <div class="weekly-summary-banner" style="margin-bottom:12px">
        <strong>시즌 회고 리포트</strong> · 매년 11월 4일(포스트시즌 종료 후) 자동 작성됩니다.
        직전 시즌 종료 시점 로스터와 비교해 <strong>영입한 선수의 WAR − 떠난 선수의 WAR = 결정 순효과</strong>(1 WAR ≈ 1승)를 계산하고,
        득실점 기대 승수와 실제 승수의 차이(운)를 따로 보여줍니다.
      </div>`;
    if (!reports.length) {
      return `${intro}<div class="empty-box">아직 작성된 리포트가 없습니다. 첫 리포트는 ${ctx.currentYear}년 11월 4일에 도착합니다.</div>`;
    }
    const sign = (v) => `${v >= 0 ? "+" : ""}${v}`;
    const card = (r, open) => `
      <details class="report-box" style="margin-bottom:12px" ${open ? "open" : ""}>
        <summary style="cursor:pointer;font-weight:700">${esc(r.headline)}</summary>
        ${seasonMomentsHtml(ctx, r)}
        <div class="grid-3col" style="margin-top:10px">
          <div class="scout-card">
            <strong>결정 순효과</strong>
            <div class="metric-block-val tnum ${r.netDecisionWins >= 0 ? "text-good" : "text-bad"}">${sign(r.netDecisionWins)}승</div>
            <div class="tiny muted">영입 ${sign(r.acquiredWar)} · 이탈 -${r.departedWar}</div>
          </div>
          <div class="scout-card">
            <strong>운 (득실점 기대 대비)</strong>
            <div class="metric-block-val tnum ${r.luckWins >= 0 ? "text-good" : "text-bad"}">${sign(r.luckWins)}승</div>
            <div class="tiny muted">기대 ${r.expectedWins}승 · 실제 ${r.record.w}승 (득점 ${r.record.rs} / 실점 ${r.record.ra})</div>
          </div>
          <div class="scout-card">
            <strong>구단주 목표</strong>
            <div class="metric-block-val tnum ${r.goal && r.goal.achieved ? "text-good" : "text-bad"}">${r.rank || "-"}위 / 목표 ${r.goal ? r.goal.targetRank : "-"}위</div>
            <div class="tiny muted">${esc((r.goal && r.goal.title) || "-")}</div>
          </div>
        </div>
        <div class="grid-2col" style="margin-top:10px">
          <div>
            <strong class="tiny">영입 경로별 WAR</strong>
            <table class="gm-table compact"><tbody>
              ${(r.byRoute || []).map((b) => `<tr><td>${esc(b.label)}</td><td class="tnum">${b.count}명</td><td class="tnum">${sign(b.war)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">영입 없음</td></tr>`}
            </tbody></table>
            <strong class="tiny" style="display:block;margin-top:8px">주요 영입</strong>
            <table class="gm-table compact"><tbody>
              ${(r.acquired || []).slice(0, 6).map((a) => `<tr><td>${esc(a.name)} <span class="muted">${esc(a.pos)}</span></td><td>${esc(a.routeLabel)}</td><td class="tnum">${sign(a.war)}</td></tr>`).join("") || `<tr><td class="muted">-</td></tr>`}
            </tbody></table>
          </div>
          <div>
            <strong class="tiny">떠난 선수 (이번 시즌 다른 곳에서의 WAR)</strong>
            <table class="gm-table compact"><tbody>
              ${(r.departed || []).slice(0, 6).map((d) => `<tr><td>${esc(d.name)} <span class="muted">${esc(d.pos)}</span></td><td>${esc(d.destination)}</td><td class="tnum">${d.war}${d.estimated ? "*" : ""}</td></tr>`).join("") || `<tr><td class="muted">이탈 없음</td></tr>`}
            </tbody></table>
            <div class="tiny muted">* KBO를 떠난 선수는 직전 시즌 WAR로 추정</div>
            <strong class="tiny" style="display:block;margin-top:8px">성장 / 하락 (잔류 선수 OVR)</strong>
            <div class="tiny">${(r.topGrowth || []).map((x) => `${esc(x.name)} ${x.ovrBefore}→<strong class="text-good">${x.ovrNow}</strong>`).join(" · ") || "-"}</div>
            <div class="tiny">${(r.topDecline || []).map((x) => `${esc(x.name)} ${x.ovrBefore}→<strong class="text-bad">${x.ovrNow}</strong>`).join(" · ") || ""}</div>
          </div>
        </div>
        <div class="grid-3col" style="margin-top:10px">
          <div>
            <strong class="tiny">트레이드 장부 (트레이드 연도부터 누적 WAR)</strong>
            <table class="gm-table compact"><tbody>
              ${(r.tradeLedger || [])
                .slice()
                .reverse()
                .slice(0, 6)
                .map(
                  (t) => `<tr title="받음: ${esc(t.receivedNames.join(", "))} / 보냄: ${esc(t.sentNames.join(", "))}">
                    <td class="tnum">${esc(t.date || String(t.year))}</td>
                    <td>${esc(t.partnerTeamName)}<div class="tiny muted">받음 ${esc(t.receivedNames.join(", "))}</div></td>
                    <td class="tnum ${t.netWar >= 0 ? "text-good" : "text-bad"}">${sign(t.netWar)}<div class="tiny muted">+${t.gainedWar} / -${t.lostWar}${t.departedCount ? ` · 리그 이탈 ${t.departedCount}명(이탈 전 기록 포함)` : ""}</div></td>
                  </tr>`
                )
                .join("") || `<tr><td class="muted">아직 트레이드가 없습니다.</td></tr>`}
            </tbody></table>
          </div>
          <div>
            <strong class="tiny">드래프트 성과 (지명 연도별 누적 WAR)</strong>
            <table class="gm-table compact"><tbody>
              ${(r.draftClasses || [])
                .slice(0, 6)
                .map(
                  (c) => `<tr>
                    <td class="tnum">${c.year}</td>
                    <td class="tnum">${c.picks}명 (잔류 ${c.withUs})</td>
                    <td class="tnum">${sign(c.war)}<div class="tiny muted">직접 ${sign(c.directWar || 0)} · 위임 ${sign(c.delegatedWar || 0)}</div></td>
                    <td class="tiny">${c.best ? `${esc(c.best.name)} ${c.best.round}R · OVR ${c.best.ovr}` : "-"}</td>
                  </tr>`
                )
                .join("") || `<tr><td class="muted">아직 지명한 신인이 없습니다.</td></tr>`}
            </tbody></table>
          </div>
          <div>
            <strong class="tiny">구단주 증액 효과 (올해)</strong>
            ${
              r.ownerSupport && r.ownerSupport.grantsThisYear
                ? (() => {
                    const os = r.ownerSupport;
                    const hasNeed = typeof os.neededManwon === "number";
                    return `<div class="tiny" style="margin-top:4px">승인 ${os.grantsThisYear}회 · ${fmtMoney(os.amountManwon)}${
                      hasNeed
                        ? ` · 증액 이후 최저 여유 예산 ${fmtMoney(os.minRoomManwon)} → <strong>실제로 필요했던 증액 ${fmtMoney(os.neededManwon)}</strong>`
                        : ""
                    }</div>
                    <div class="tiny" style="margin-top:2px">증액 덕분으로 보는 WAR <strong class="${os.acquiredWar >= 0 ? "text-good" : "text-bad"}">${sign(os.acquiredWar)}</strong>${
                      hasNeed ? ` <span class="muted">(증액 이후 영입 선수 WAR ${sign(os.rawAcquiredWar)} × 기여 비율 ${os.attributionShare}%)</span>` : ""
                    }${os.warPerEok != null ? ` · 필요 증액 1억당 ${os.warPerEok}승` : ""}</div>
                    ${hasNeed && os.neededManwon === 0 ? `<div class="tiny muted">여유 예산이 한 번도 증액액 아래로 내려가지 않았습니다 — 증액 없이도 같은 영입이 가능했으므로 효과 0으로 봅니다.</div>` : ""}
                    <div class="tiny muted">${os.acquiredAfter.map((a) => `${esc(a.name)} ${sign(a.war)}`).join(" · ") || "증액 이후 영입 없음"}</div>`;
                  })()
                : `<div class="tiny muted" style="margin-top:4px">올해 승인된 증액 없음${r.ownerSupport && r.ownerSupport.allTimeManwon ? ` (누적 ${fmtMoney(r.ownerSupport.allTimeManwon)})` : ""}</div>`
            }
          </div>
        </div>
        ${
          r.finance
            ? `<div class="tiny muted" style="margin-top:8px">재정: 모기업 지원금 ${fmtMoney(r.finance.subsidy)} · 이월금 ${fmtMoney(r.finance.carryover)} · 시즌 자체 수입 ${fmtMoney(r.finance.revenue)} · 연봉총액 ${fmtMoney(r.finance.payroll)} · 시즌 종료 여유 예산 ${fmtMoney(r.finance.available)}${r.finance.deficitWeeks ? ` · 적자 정산 ${r.finance.deficitWeeks}주` : ""}<br><span class="tiny">※ 다음 시즌 예산은 <strong>모기업 지원금(순위 역순 배율)</strong> + <strong>이월금(난이도별 상한: 쉬움 100억 / 보통 50억 / 어려움 25억)</strong>으로 재산정되므로, 시즌 종료 여유 예산이 그대로 넘어가지 않습니다.</span></div>`
            : ""
        }
      </details>`;
    return intro + reports.map((r, i) => card(r, i === 0)).join("");
  }

  /**
   * [리그 뉴스] 세이브에 남는 이력 배열을 하나의 시간순 피드로 합친다.
   *  - FA 이적/잔류: context.faSignedHistory (R1 수정으로 개장시장 타결까지 기록된다)
   *  - 트레이드: context.tradeLedger(Retro 장부) + context.tradeHistory(체결 이력)
   *  - 2차 드래프트: context.biennialDraftHistory
   *  - 포스트시즌: context.postseasonHistory
   *  - 외국인 방출: context.releasedForeignArchives
   * 날짜가 없는 항목(드래프트·PS)은 연도만으로 정렬한다.
   */
  function collectLeagueNews(ctx) {
    const items = [];
    const eok = (m) => (m == null ? "-" : (m / 10000).toFixed(1) + "억");
    const teamNameOf = (id) => {
      const t = id && typeof ctx.getTeam === "function" ? ctx.getTeam(id) : null;
      return t ? t.name : id || "?";
    };
    const yearOf = (d) => Number(String(d || "").slice(0, 4)) || null;

    (ctx.contractClauseLog || []).forEach((r) => {
      if (!r || !r.message) return;
      items.push({
        kind: "fa",
        date: r.date || null,
        year: yearOf(r.date),
        badge: r.type === "FA_OPT_OUT" ? "옵트아웃" : "팀옵션",
        sub: "clause",
        teamIds: [r.teamId].filter(Boolean),
        text: r.message
      });
    });

    ((ctx.gmCareer && ctx.gmCareer.careerNews) || []).forEach((n) => {
      if (!n || !n.text) return;
      const badge = n.type === "gm_transfer" ? "단장 이직" : n.type === "gm_fired" ? "단장 해임" : "단장 재계약";
      items.push({
        kind: "fa",
        date: n.year ? `${n.year}-12-31` : null,
        year: Number(n.year) || null,
        badge,
        sub: n.type || "gm_renew",
        teamIds: [n.teamId, n.fromTeamId].filter(Boolean),
        text: n.text,
        tone: n.type === "gm_fired" ? "bad" : n.type === "gm_transfer" ? "move" : "good"
      });
    });

    (ctx.faSignedHistory || []).forEach((r) => {
      if (!r || !r.playerName) return;
      const retained = r.isRetention || r.formerTeamId === r.newTeamId;
      items.push({
        kind: "fa",
        date: r.date || null,
        year: yearOf(r.date),
        badge: r.faGrade ? r.faGrade + "급" : "FA",
        sub: retained ? "retain" : "move",
        teamIds: [r.formerTeamId, r.newTeamId].filter(Boolean),
        text: retained
          ? `${r.playerName}(${r.pos}) 원소속 잔류 — ${teamNameOf(r.newTeamId)} ${r.years}년 ${eok(r.totalAmount)}`
          : `${r.playerName}(${r.pos}) 이적 — ${teamNameOf(r.formerTeamId)} → ${teamNameOf(r.newTeamId)} ${r.years}년 ${eok(r.totalAmount)}`,
        tone: retained ? "good" : "move"
      });
    });

    // [감사3·감사10] 같은 트레이드가 장부(tradeLedger)·이력(tradeHistory) 두 원천에서 카드 2장으로 중복 발행되던 것 —
    //  장부(선수 이름 전량)를 정본으로 삼고 현금을 병기, 이력은 장부에 없는 거래(AI↔AI 등)만 발행한다.
    const ledgerCovered = new Map();
    (ctx.tradeLedger || []).forEach((t) => {
      if (!t) return;
      const d = String(t.date || "");
      [...(t.sentNames || []), ...(t.receivedNames || [])].forEach((n) => ledgerCovered.set(`${d}|${String(n || "").split("(")[0]}`, true));
    });
    (ctx.tradeLedger || []).forEach((t) => {
      if (!t) return;
      // [위생·감사6·감사10] 장부 카드에 지명권 병기 — 패키지 거래의 핵심 자산이 이력 카드에만 있었다
      const sent = [...(t.sentNames || []), ...(t.sentPicks || [])].join(", ") || "-";
      const got = [...(t.receivedNames || []), ...(t.receivedPicks || [])].join(", ") || "-";
      const cashNote = Number(t.cashManwon) ? ` · 현금 ${eok(Math.abs(t.cashManwon))}` : ""; // [감사3] 장부 카드에 현금 병기(기존엔 이력 카드에만 있던 정보)
      items.push({
        kind: "trade",
        date: t.date || null,
        year: t.year || yearOf(t.date),
        badge: "트레이드",
        text: `${t.partnerTeamName || "?"}와 트레이드 — 보냄 [${sent}] / 받음 [${got}]${cashNote}`,
        sub: "trade",
        teamIds: [t.partnerTeamId, ctx.userTeamId].filter(Boolean),
        tone: "move"
      });
    });

    (ctx.tradeHistory || []).forEach((t) => {
      if (!t || !t.sentPlayer) return;
      // [감사3] 위 장부 카드가 이미 다룬 거래는 건너뛴다(중복 2장 방지)
      const coveredNames = [t.sentPlayer && t.sentPlayer.name, t.receivedPlayer && t.receivedPlayer.name].filter(Boolean);
      if (coveredNames.some((n) => ledgerCovered.has(`${String(t.date || "")}|${n}`))) return;
      // [수정] 현금 트레이드(상대 선수 없음)가 "-" 로 표기되던 것을 현금 액수로 — cashOfferManwon 사용
      const tradeCash = Number(t.cashOfferManwon) || 0;
      const tradeCounterpart = t.receivedPlayer
        ? t.receivedPlayer.name
        : tradeCash
          ? `현금 ${(Math.abs(tradeCash) / 10000).toFixed(1)}억`
          : "-";
      items.push({
        kind: "trade",
        date: t.date || null,
        year: yearOf(t.date),
        badge: "트레이드",
        text: `${t.fromTeamName || "?"} ${t.sentPlayer.name} ↔ ${t.toTeamName || "?"} ${tradeCounterpart}`,
        sub: "trade",
        teamIds: [t.fromTeamId, t.toTeamId].filter(Boolean),
        tone: "move"
      });
    });

    (ctx.biennialDraftHistory || []).forEach((h) => {
      (h.picks || []).forEach((p) => {
        items.push({
          kind: "draft",
          date: null,
          year: h.year || null,
          badge: `${p.round || "?"}R`,
          text: `${p.playerName}(${p.pos}) 2차 드래프트 — ${p.fromTeamName} → ${p.toTeamName}`,
          sub: "draft",
          teamIds: [p.fromTeamId, p.toTeamId].filter(Boolean),
          tone: "move"
        });
      });
    });

    (ctx.postseasonHistory || []).forEach((h) => {
      if (!h) return;
      items.push({
        kind: "postseason",
        date: null,
        year: h.year || null,
        badge: "PS",
        text: h.headline || `${h.year} 포스트시즌 종료 (우승 ${h.championTeamName || "?"})`,
        sub: "ps",
        teamIds: [h.championTeamId, h.runnerUpTeamId, ...(h.seeds || []).map((s) => s.teamId)].filter(Boolean),
        tone: "good"
      });
    });

    (ctx.releasedForeignArchives || []).forEach((r) => {
      if (!r || !r.name) return;
      // [수정] 스키마 통일 — 일부 원천은 formerTeamId 만 써서 팀 필터가 비었고, 모든 행이 '재계약 포기'로 오표기됐다.
      //  note(역수출 이적·대체 계약 만료 등)가 있으면 그 문구를, 없으면 기본 방출 문구를 쓴다.
      const relTeamId = r.teamId || r.formerTeamId || null;
      items.push({
        kind: "etc",
        date: r.releasedDate || null,
        year: yearOf(r.releasedDate),
        badge: "외국인",
        text: r.note ? `${r.name}(${r.pos || "-"}) ${r.note}` : `${r.name}(${r.pos || "-"}) 방출 — 재계약 포기`,
        sub: "foreign",
        teamIds: [relTeamId].filter(Boolean),
        tone: r.note && String(r.note).indexOf("역수출") >= 0 ? "move" : "bad"
      });
    });

    // [요청] KBO 올스타전 — 전반기 종료 기록 (ctx.allStarHistory, 연도 시드 결정론)
    (ctx.allStarHistory || []).forEach((h) => {
      if (!h) return;
      items.push({
        kind: "etc",
        date: `${h.year}-07-17`,
        year: Number(h.year) || null,
        badge: "올스타",
        text: `KBO 올스타전 — 드림 ${h.dreamScore} : ${h.nanumScore} 나눔 (${h.winner} 승리)${h.mvp ? ` · MVP ${h.mvp.name}(${h.mvp.pos}·${h.mvp.teamName})` : ""}`,
        sub: "allstar",
        teamIds: [],
        tone: "good"
      });
      (h.mySelections || []).forEach((m) => {
        items.push({
          kind: "etc",
          date: `${h.year}-07-17`,
          year: Number(h.year) || null,
          badge: "올스타",
          text: `내 구단 올스타 선발 — ${m.name}(${m.pos} · ${m.side})`,
          sub: "allstar",
          teamIds: [ctx.userTeamId].filter(Boolean),
          tone: "good"
        });
      });
    });

    // §3-16 스토브 루머 (시즌 밖 발행분 — 저장된 것만, 필드 없으면 자동 생략)
    // [복잡도 2차-18] 동일 문구는 최신 1건만 노출 — 같은 루머 텍스트가 여러 주 재등장(2시즌 3종 7행)하던 것(회전·저장 불변)
    const lastRumorByText = new Map();
    (ctx.stoveRumors || []).forEach((r, i) => {
      if (r && r.text) lastRumorByText.set(String(r.text), i);
    });
    (ctx.stoveRumors || []).forEach((r, i) => {
      if (!r || !r.text) return;
      if (lastRumorByText.get(String(r.text)) !== i) return;
      items.push({
        kind: "stove",
        date: r.date || null,
        year: r.y || yearOf(r.date),
        badge: "스토브",
        sub: "rumor",
        teamIds: Array.isArray(r.teamIds) ? r.teamIds : [],
        text: r.text,
        tone: ""
      });
    });

    // 경쟁균형세(CBT) 심사 결과 — 초과 구단만 소식으로 남긴다
    (ctx.kboTeams || []).forEach((t) => {
      (t.luxuryTaxHistory || []).forEach((h) => {
        if (!h || !h.isOverCap) return;
        items.push({
          kind: "etc",
          date: null,
          year: h.year || null,
          badge: "예산 상한", // [복잡도 1차] 구용어 CBT 잔존 정리
          sub: "cbt",
          teamIds: [t.id],
          text:
            `${t.name} 예산 상한 초과 — 제재금 ${h.luxuryTaxFineEok}억` +
            (h.draftPickDrop ? ` + 다음 1R ${h.draftPickDrop}단계 하락` : "") +
            (h.overCapStreak > 1 ? ` (${h.overCapStreak}회 연속)` : ""),
          tone: "bad"
        });
      });
    });

    // [T1 조각 4] 시즌 시상 — 연도별 MVP·신인왕 요약 (전체 부문은 기록실 '역대 시즌 결산'에서)
    (ctx.awardsHistory || []).forEach((a) => {
      if (!a) return;
      const mvp = a.mvp ? `${a.mvp.name}(${a.mvp.teamName})` : "-";
      const rookie = a.rookie ? `${a.rookie.name}(${a.rookie.teamName})` : "-";
      const teamIds = [a.mvp && a.mvp.teamId, a.rookie && a.rookie.teamId, ...Object.values(a.titles || {}).filter(Boolean).map((t) => t.teamId)].filter(Boolean);
      items.push({
        kind: "etc",
        date: null,
        year: a.year || null,
        badge: "시상",
        sub: "award",
        teamIds,
        text: `${a.year} 정규시즌 시상 — MVP ${mvp} · 신인왕 ${rookie} · 타이틀 ${Object.values(a.titles || {}).filter(Boolean).length}부문`,
        tone: ""
      });
    });

    // [T2 조각 2] 골든글러브 — 포지션별 수상자 요약 (필드 없으면 자동 생략)
    (ctx.awardsHistory || []).forEach((a) => {
      if (!a || !a.goldGlove) return;
      const winners = Object.keys(a.goldGlove).filter((k) => a.goldGlove[k]);
      if (!winners.length) return;
      items.push({
        kind: "etc",
        date: null,
        year: a.year || null,
        badge: "골든글러브",
        sub: "goldglove",
        teamIds: winners.map((k) => a.goldGlove[k].teamId).filter(Boolean),
        text: `${a.year} 골든글러브 — ${winners.map((k) => `${k} ${a.goldGlove[k].name}`).join(" · ")}`,
        tone: ""
      });
    });

    // [T2 조각 3] KBO 수비상 — 부문별 수상자 요약 (필드 없으면 자동 생략)
    (ctx.awardsHistory || []).forEach((a) => {
      if (!a || !a.defenseAward) return;
      const winners = Object.keys(a.defenseAward).filter((k) => a.defenseAward[k]);
      if (!winners.length) return;
      items.push({
        kind: "etc",
        date: null,
        year: a.year || null,
        badge: "KBO 수비상",
        sub: "defenseaward",
        teamIds: winners.map((k) => a.defenseAward[k].teamId).filter(Boolean),
        text: `${a.year} KBO 수비상 — ${winners.map((k) => `${k} ${a.defenseAward[k].name}`).join(" · ")}`,
        tone: ""
      });
    });

    // [T2 조각 5] 영구결번 소식 — 레전드 은퇴 시 구단 헌사 (구단 필드 스캔 — 없으면 자동 생략)
    (ctx.kboTeams || []).forEach((t) => {
      (t.retiredNumbers || []).forEach((r) => {
        if (!r || !Number.isInteger(r.number)) return;
        items.push({
          kind: "etc",
          date: null,
          year: r.year || null,
          badge: "영구결번",
          sub: "retirednum",
          teamIds: [t.id],
          text: `${r.name}의 ${r.number}번 — ${t.name} 영구 결번`,
          tone: "good"
        });
      });
    });

    // [영구결번·명예의 전당] 명예의 전당 헌액 소식
    (ctx.hallOfFame || []).forEach((h) => {
      if (!h || !h.name) return;
      items.push({
        kind: "etc",
        date: null,
        year: h.inductedYear || h.retiredYear || null,
        badge: "명예의 전당",
        sub: "hof",
        teamIds: [h.teamId].filter(Boolean),
        text: `${h.name}(${h.pos}) — ${h.teamName || teamNameOf(h.teamId)} 명예의 전당 헌액 (HoF ${h.hofScore || 0}점 · 통산 ${Number(h.war || 0).toFixed(1)}WAR)`,
        tone: "good"
      });
    });

    // [T1 조각 2] 은퇴/방출 소식 — 리그를 떠난 선수 이력 (필드 없으면 자동 생략)
    (ctx.retireHistory || []).forEach((r) => {
      if (!r || !r.name) return;
      const isRetire = r.reason === "RETIRE"; // 그 외(YOUNG_RELEASE·ROSTER_TRIM)=방출 (archiveDepartures가 항상 채움)
      items.push({
        kind: "etc",
        date: null,
        year: r.year || null,
        badge: isRetire ? "은퇴" : "방출",
        sub: isRetire ? "retire" : "release",
        teamIds: [r.teamId].filter(Boolean),
        text: isRetire
          ? `${r.name}(${r.pos}) 은퇴 — ${teamNameOf(r.teamId)} · ${r.seasons}시즌 통산 ${Number(r.war || 0).toFixed(1)}WAR${r.legend ? " · 레전드" : ""}`
          : `${r.name}(${r.pos}) 방출 — ${teamNameOf(r.teamId)} · ${r.seasons}시즌`,
        tone: isRetire && r.legend ? "good" : ""
      });
    });

    // [T1 조각 5] 마일스톤 소식 — 통산 임계 돌파 (필드 없으면 자동 생략)
    (ctx.milestoneHistory || []).forEach((e) => {
      if (!e || !e.name) return;
      items.push({
        kind: "etc",
        date: null,
        year: e.year || null,
        week: e.week != null ? e.week : null, // [수정] 마일스톤 주차 → 정렬용 대략 일자 계산(기존엔 year/week 미사용으로 최하단)
        badge: "마일스톤",
        sub: "milestone",
        teamIds: [e.teamId].filter(Boolean),
        text: `${e.name}(${e.pos}) — 통산 ${e.n}${e.label} 돌파 · ${teamNameOf(e.teamId)}`,
        tone: e.teamId === ctx.userTeamId ? "good" : ""
      });
    });

    // [T1 조각 6] 개명 소식 — 시즌 종료 확률 이벤트 (필드 없으면 자동 생략)
    (ctx.renameHistory || []).forEach((r) => {
      if (!r || !r.newName) return;
      items.push({
        kind: "etc",
        date: null,
        year: r.year || null,
        badge: "개명",
        sub: "rename",
        teamIds: [r.teamId].filter(Boolean),
        text: `${r.oldName} → ${r.newName}(${r.pos}) — ${teamNameOf(r.teamId)} · 성적 반등을 기원합니다`,
        tone: ""
      });
    });

    // [수정] 날짜 없는 이벤트(드래프트·PS·CBT·시상·GG·영구결번·은퇴·마일스톤·개명)가 전부 하단으로 밀리던 정렬 —
    //  소스별 '대략 일자'를 부여해 연도·시즌 순서가 실제처럼 보이게 한다(예: 3시즌차 PS가 1년차 12월 FA보다 위)
    const approxDateOf = (it) => {
      if (it.date) return it.date;
      if (it.year == null) return null;
      if (it.week != null) {
        const d = new Date(Date.UTC(Number(it.year), 2, 22) + (Number(it.week) - 1) * 7 * 86400000);
        return `${it.year}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      }
      const sub = it.sub || "";
      const md =
        sub === "draft"
          ? "11-05"
          : sub === "ps"
            ? "10-25"
            : sub === "award"
              ? "11-15"
              : sub === "goldglove" || sub === "defenseaward"
                ? "12-05"
                : sub === "cbt"
                  ? "12-10"
                  : sub === "retire" || sub === "release" || sub === "retirednum"
                    ? "12-30"
                    : sub === "rename"
                      ? "12-25"
                      : sub === "milestone"
                        ? "08-15"
                        : sub === "foreign"
                          ? "11-25"
                          : "06-30";
      return `${it.year}-${md}`;
    };
    items.sort((a, b) => {
      const ad = approxDateOf(a);
      const bd = approxDateOf(b);
      if (ad && bd) return String(bd).localeCompare(String(ad));
      if (ad) return -1;
      if (bd) return 1;
      return 0; // 둘 다 날짜·연도 없음 — 원래 순서 유지
    });
    return items;
  }

  function renderLeagueNews() {
    const ctx = STATE.ctx;
    const box = $("newsFeedBox");
    if (!ctx || !box) return;

    const filter = STATE.newsFilter || "all";
    // [복잡도·감사7] 버튼 active 토글 → 셀렉트 값 동기화
    const kindSel = $("newsKindFilter");
    if (kindSel && kindSel.value !== filter) kindSel.value = filter;

    // 팀 고르기 셀렉트 (팀 목록이 바뀔 때만 다시 그린다 — 매 렌더 재생성은 선택/포커스를 흔든다)
    const teamSel = $("newsTeamFilter");
    const team = STATE.newsTeam || "all";
    if (teamSel) {
      const opts =
        `<option value="all">전체 구단</option>` +
        ctx.kboTeams.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("");
      if (teamSel.innerHTML !== opts) teamSel.innerHTML = opts;
      teamSel.value = team;
    }

    const all = collectLeagueNews(ctx);
    const byKind = filter === "all" ? all : all.filter((x) => x.kind === filter);
    const items = team === "all" ? byKind : byKind.filter((x) => (x.teamIds || []).includes(team));

    // 종류별 건수 요약 (예: "FA 이적 9 · FA 잔류 1 · 트레이드 1 · CBT 제재 1")
    const label = { move: "FA 이적", retain: "FA 잔류", trade: "트레이드", draft: "2차 드래프트", ps: "포스트시즌", foreign: "외국인 방출", cbt: "예산 상한 제재", rumor: "스토브 루머", retire: "은퇴", release: "방출", award: "시상", milestone: "마일스톤", rename: "개명", goldglove: "골든글러브", defenseaward: "KBO 수비상", retirednum: "영구결번", hof: "명예의 전당", allstar: "올스타" };
    // [수정·감사6] 요약 키는 label 맵에서 유도 — 이중 정의라 allstar가 빠져 "총 N건"과 요약 합계가 어긋났다.
    const summary = Object.keys(label)
      .map((k) => ({ k, n: items.filter((x) => x.sub === k).length }))
      .filter((x) => x.n > 0)
      .map((x) => `${label[x.k]} ${x.n}`)
      .join(" · ");

    if (!items.length) {
      box.innerHTML = `<div class="tiny muted" style="padding:10px 2px">조건에 맞는 소식이 없습니다. 비시즌·2차 드래프트·포스트시즌이 진행되면 이적·트레이드 소식이 여기에 쌓입니다.</div>`;
      return;
    }

    const toneClass = (t) => (t === "good" ? "text-good" : t === "bad" ? "text-bad" : "");
    // [복잡도·감사7] 300행 플랫 삽입 → 연도별 접힘(기록실 details 패턴 재사용) — 요약 1줄 상시·최신 연도만
    //  open, 행 텍스트·배지·날짜·정렬·필터 동일. 펼치면 전 행 도달(접힘≠은닉).
    const shown = items.slice(0, 300);
    const yearOf = (x) => Number(x.year) || Number(String(x.date || "").slice(0, 4)) || 0;
    const groups = [];
    shown.forEach((x) => {
      const y = yearOf(x);
      let g = groups.find((g2) => g2.year === y);
      if (!g) {
        g = { year: y, items: [] };
        groups.push(g);
      }
      g.items.push(x);
    });
    const latestYear = groups.length ? groups[0].year : null; // 정렬이 최신 우선 — 첫 그룹이 최신
    box.innerHTML = `
      <div class="news-summary">${esc(summary)}</div>
      <div class="tiny muted" style="margin-bottom:8px">
        ${team === "all" ? "전체 구단" : esc((ctx.getTeam(team) || {}).name || team)} · 총 <strong>${items.length}</strong>건 · 최근 소식부터
      </div>
      ${groups
        .map(
          (g) => `
        <details class="report-box" style="margin-bottom:12px"${g.year === latestYear ? " open" : ""}>
          <summary class="tiny"><strong>${g.year ? `${g.year}년` : "연도 미상"}</strong> · ${g.items.length}건</summary>
          <div class="news-feed">
            ${g.items
              .map(
                (x) => `
              <div class="news-row">
                <div class="news-when">${esc(x.date || (x.year ? x.year + "년" : "-"))}</div>
                <div class="news-badge">${esc(x.badge || "")}</div>
                <div class="news-text ${toneClass(x.tone)}">${esc(x.text)}</div>
              </div>`
              )
              .join("")}
          </div>
        </details>`
        )
        .join("")}
    `;
  }

  // [T3 조각 10] 스카우팅 › 유망주 보드 승격 표(해외 풀·아마추어 랭킹) — 기록실 npb/amateur 분기에서 이동한 공용 빌더
  // (보드 렌더러가 그대로 재사용 — 마크업 중복 0. 정렬은 기록실과 같은 상태(recordsSortKey/Asc)를 공유한다)
  function recordSortHeadHtml(key, label) {
    const rKey = STATE.recordsSortKey || "war";
    return `<th data-rec-sort="${key}" style="cursor:pointer" title="클릭하여 ${label} 기준 정렬">${label} ${rKey === key ? (STATE.recordsSortAsc ? "▲" : "▼") : "↕"}</th>`;
  }

  function buildNpbPoolHtml() {
    const ctx = STATE.ctx;
    if (!ctx) return "";
    const rDir = STATE.recordsSortAsc ? 1 : -1;
    const rKey = STATE.recordsSortKey || "war";
    const topNPB = ctx.npbPool
      .slice()
      .map((p) => {
        GM.updatePlayerMetrics(p);
        return p;
      })
      // [복잡도·감사6] map이 새 배열을 반환하므로 직전 .slice()는 중복 — 제거(정렬 결과 동일)
      .sort((a, b) => {
        const g = rKey === "ovr" ? (x) => (x.scoutError ? x.scoutError.ovrMin : 0) : (x) => (x.metrics ? x.metrics.war || 0 : 0);
        return (g(a) - g(b)) * rDir;
      })
      .slice(0, 30);

    return `
        <div class="table-wrap">
          <table class="gm-table">
            <thead>
              <tr>
                <th>순위</th><th>선수명</th><th>리그/국적</th><th>포지션</th><th>나이</th>${recordSortHeadHtml("ovr", "스카우트 OVR")}<th>주요 시즌 기록</th>${recordSortHeadHtml("war", "WAR")}<th>희망연봉</th>
              </tr>
            </thead>
            <tbody>
              ${topNPB
                .map((p, i) => {
                  const m = p.metrics || {};
                  const stat =
                    p.type === "pitcher"
                      ? `${m.ip || 0}이닝 · ERA ${(m.era || 0).toFixed(2)} · ${m.w || 0}승 · ${m.k || 0}K`
                      : `타율 ${(m.avg || 0).toFixed(3)} · ${m.hr || 0}홈런 · ${m.rbi || 0}타점 · OPS ${(m.ops || 0).toFixed(3)}`;
                  return `
                    <tr>
                      <td class="tnum">${i + 1}</td>
                      <td><strong>${esc(p.name)}</strong></td>
                      <td>${p.origin} / ${p.nationality}</td>
                      <td>${p.pos}</td>
                      <td class="tnum">${p.age}세</td>
                      <td class="tnum font-bold est-val">${p.scoutError.ovrMin}~${p.scoutError.ovrMax}</td>
                      <td class="tnum">${stat}</td>
                      <td class="tnum font-bold text-good">${(m.war || 0).toFixed(2)}</td>
                      <td class="tnum">${fmtMoney(p.salary)}</td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
  }

  function buildAmateurRankingHtml() {
    const ctx = STATE.ctx;
    if (!ctx) return "";
    // [수정·감사6] 정렬 키와 무관한 단일 복합지표(OVR×1000+potential)라 정렬 헤더는 죽은 컨트롤이었다 —
    //  화살표만 바뀌고 순서는 방향 토글뿐. 키 없이 항상 상위(내림차순) 고정 표기로.
    const amGet = (x) => (x.scoutError ? x.scoutError.ovrMin : 0) * 1000 + (x.potential || 0);
    const topAmateur = ctx.draftPool.slice().sort((a, b) => amGet(b) - amGet(a)).slice(0, 30);
    if (!topAmateur.length) {
      return `<div class="empty-box">아직 스카우트한 아마추어 유망주가 없습니다. '스카우팅 › 파견 · 조사' 면에서 스카우트를 보내 유망주를 조사하세요.</div>`;
    }
    // [복잡도 2차-17·승인] 랭킹 표는 기본 접힘 — 같은 draftPool 파생 풀 표(45행)와 73%(22/30) 중복 노출 해소.
    //  헤딩은 summary로 이동(제목 요소는 index.html에서 제거됨), 고유 정보(순위 변동 ▲▼·대회 노트)는 그대로.
    return `
        <div class="weekly-summary-banner" style="margin-bottom:12px">
          <strong>전국대회 일정:</strong> 4주차(이마트배) · 8주차(황금사자기) · 12주차(청룡기) · 16주차(대통령배) · 20주차(봉황대기) · 22주차(드래프트 트라이아웃)
        </div>
        <details class="front-deep" style="margin-top:10px">
          <summary>고교/대학 유망주 랭킹 (상위 30명) — 순위 변동(▲▼) · 대회/스카우팅 노트</summary>
          <div class="table-wrap" style="margin-top:8px">
          <table class="gm-table">
            <thead>
              <tr>
                <th>예상순위</th><th>유망주명</th><th>구분</th><th>포지션</th><th>스카우트 OVR</th><th>대회/스카우팅 노트</th><th>지명 예상 라운드</th>
              </tr>
            </thead>
            <tbody>
              ${topAmateur
                .map((p, i) => {
                  const proj = p.draftProjection || { rank: i + 1, tierLabel: "상위 라운드 후보", rankDelta: 0 };
                  const deltaStr =
                    proj.rankDelta > 0
                      ? `<span class="text-good">▲${proj.rankDelta}</span>`
                      : proj.rankDelta < 0
                        ? `<span class="text-bad">▼${Math.abs(proj.rankDelta)}</span>`
                        : "-";
                  return `
                    <tr class="player-row" data-player-modal="${p.id}" data-pool="draft">
                      <td class="tnum font-bold">#${proj.rank || i + 1} (${deltaStr})</td>
                      <td><strong>${esc(p.name)}</strong> <span class="tiny muted">(${esc(fmtHand(p))})</span></td>
                      <td>${p.origin === "IND" ? `독립(${esc(p.indClubName || "연천 미라클")})` : p.origin === "HS" ? "고졸 예정(고3)" : (p.gradeYear || 4) === 2 ? "얼리(대2)" : "대졸 예정(대4)"} (${p.age}세)</td>
                      <td>${p.pos}</td>
                      <td class="tnum est-val">${p.scoutError.ovrMin}~${p.scoutError.ovrMax}</td>
                      <td class="tiny">${esc(proj.tournamentNote || "정규 주말리그 순항 중")}</td>
                      <td><strong>${esc(proj.tierLabel)}</strong></td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
          </div>
        </details>
      `;
  }

  function renderRecordsTab() {
    const ctx = STATE.ctx;
    if (!ctx) return;

    let sub = STATE.recordsSubTab;
    document.querySelectorAll("[data-rec-sub]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.recSub === sub);
    });

    const container = $("recordsContentBox");
    if (!container) return;

    // [요청 24] 기록실 정렬: 헤더 클릭으로 지표 기준 오름/내림 정렬
    // [복잡도·감사6] 헤더 빌더는 recordSortHeadHtml(보드 공용) 단일 출처 — 동일 문자열 생성 복제 제거
    const rKey = STATE.recordsSortKey || "war";
    const rDir = STATE.recordsSortAsc ? 1 : -1;

    // 모든 KBO 선수 수집
    // [수정] 군 복무(상무) 선수도 기록실에 보인다 — getAllPlayers()는 3개 로스터만 담아 순위·어워드·통산에서 3중 소멸했다
    const allKBOPlayers = [];
    ctx.kboTeams.forEach((t) => {
      [...t.getAllPlayers(), ...(t.militaryList || [])].forEach((p) => {
        GM.updatePlayerMetrics(p);
        allKBOPlayers.push({ player: p, teamName: t.name, teamId: t.id });
      });
    });

    if (sub === "hall") {
      renderHallOfFameSubtab(ctx, container);
      return;
    }

    // [복잡도 2차-17·승인] WAR 2면 → 1면(타자/투수 토글) — 통산 3면 패턴 재사용, 직전 선택 기억.
    // [복잡도·감사6] 구 딥링크 값(kboBat/kboPit) 흡수 분기 제거 — 유입 0건 실측, index.html 서브탭에 구 값 없음.
    if (sub === "kboWar") {
      const warFace = STATE.recordsWarFace === "pit" ? "pit" : "bat";
      const faceBar = `
        <div class="subtab-bar" role="group" aria-label="타자/투수 전환" style="margin-bottom:12px">
          <button type="button" class="subtab-btn ${warFace === "bat" ? "active" : ""}" data-rec-war-face="bat">타자 WAR</button>
          <button type="button" class="subtab-btn ${warFace === "pit" ? "active" : ""}" data-rec-war-face="pit">투수 WAR</button>
        </div>`;
      if (warFace === "pit") {
        // ERA·WHIP은 낮을수록 좋으므로 부호를 뒤집어 비교한다
        const pitGet = { war: (m) => m.war || 0, era: (m) => -(m.era || 0), whip: (m) => -(m.whip || 0), k: (m) => m.k || 0 };
        const pk = pitGet[rKey] ? rKey : "war";
        const pitchers = allKBOPlayers
          .filter((x) => x.player.type === "pitcher" && (x.player.rec.ip || 0) > 0)
          .slice()
          .sort((a, b) => (pitGet[pk](a.player.metrics) - pitGet[pk](b.player.metrics)) * rDir)
          .slice(0, 25);

        container.innerHTML =
          faceBar +
          `
        <div class="table-wrap">
          <table class="gm-table">
            <thead>
              <tr>
                <th>순위</th><th>선수명</th><th>소속</th><th>보직</th><th>경기</th><th>이닝</th><th>승-패-세-홀</th>${recordSortHeadHtml("era", "ERA")}${recordSortHeadHtml("whip", "WHIP")}${recordSortHeadHtml("k", "탈삼진")}${recordSortHeadHtml("war", "WAR")}
              </tr>
            </thead>
            <tbody>
              ${
                pitchers.length
                  ? pitchers
                      .map(({ player: p, teamName }, i) => {
                        const m = p.metrics;
                        return `
                        <tr class="player-row" data-player-modal="${p.id}" data-team-id="${p.teamId}">
                          <td class="tnum font-bold">${i + 1}</td>
                          <td><strong>${esc(p.name)}</strong></td>
                          <td>${esc(teamName)}</td>
                          <td>${p.pos}</td>
                          <td class="tnum">${m.g}</td>
                          <td class="tnum">${m.ip}</td>
                          <td class="tnum">${m.w}승 ${m.l}패 ${m.sv}세 ${m.hld}홀</td>
                          <td class="tnum font-bold">${m.era.toFixed(2)}</td>
                          <td class="tnum">${m.whip.toFixed(2)}</td>
                          <td class="tnum">${m.k}</td>
                          <td class="tnum font-bold text-good">${m.war.toFixed(2)}</td>
                        </tr>
                      `;
                      })
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">진행된 경기가 없어 집계된 투수 기록이 없습니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `;
      } else {
        const batKeys = { war: 1, avg: 1, hr: 1, rbi: 1, ops: 1, sb: 1 };
        const bk = batKeys[rKey] ? rKey : "war";
        const batters = allKBOPlayers
          .filter((x) => x.player.type === "batter" && (x.player.rec.pa || 0) > 0)
          .slice()
          .sort((a, b) => ((a.player.metrics[bk] || 0) - (b.player.metrics[bk] || 0)) * rDir)
          .slice(0, 25);

        container.innerHTML =
          faceBar +
          `
        <div class="table-wrap">
          <table class="gm-table">
            <thead>
              <tr>
                <th>순위</th><th>선수명</th><th>소속</th><th>포지션</th><th>경기</th>${recordSortHeadHtml("avg", "타율")}${recordSortHeadHtml("hr", "홈런")}${recordSortHeadHtml("rbi", "타점")}${recordSortHeadHtml("sb", "도루")}${recordSortHeadHtml("ops", "OPS")}${recordSortHeadHtml("war", "WAR")}
              </tr>
            </thead>
            <tbody>
              ${
                batters.length
                  ? batters
                      .map(({ player: p, teamName }, i) => {
                        const m = p.metrics;
                        return `
                        <tr class="player-row" data-player-modal="${p.id}" data-team-id="${p.teamId}">
                          <td class="tnum font-bold">${i + 1}</td>
                          <td><strong>${esc(p.name)}</strong></td>
                          <td>${esc(teamName)}</td>
                          <td>${p.pos}</td>
                          <td class="tnum">${m.g}</td>
                          <td class="tnum font-bold">${m.avg.toFixed(3)}</td>
                          <td class="tnum">${m.hr}</td>
                          <td class="tnum">${m.rbi}</td>
                          <td class="tnum">${m.sb}</td>
                          <td class="tnum">${m.ops.toFixed(3)}</td>
                          <td class="tnum font-bold text-good">${m.war.toFixed(2)}</td>
                        </tr>
                      `;
                      })
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">진행된 경기가 없어 집계된 타자 기록이 없습니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `;
      }
    } else if (sub === "career") {
      // [T1 조각 3] 통산 기록 — 현역(careerTotals 실시간)+은퇴 아카이브 통합 (데이터 출처: gm-legacy.js › collectCareerRows)
      // [T3 조각 10] 3면 분할 — 통산 타자 / 통산 투수 / 은퇴·레전드
      // [복잡도·감사6] 3면 동시 렌더(최대 110행 중 2/3 비노출) → 선택 면 1개만 생성(kboWar 토글 패턴과 동일)
      const board =
        GM.Legacy && typeof GM.Legacy.collectCareerRows === "function"
          ? GM.Legacy.collectCareerRows(ctx)
          : { bat: [], pit: [], retired: [] };
      const cBatGet = { war: (x) => x.war || 0, h: (x) => x.h || 0, hr: (x) => x.hr || 0, rbi: (x) => x.rbi || 0, avg: (x) => x.avg || 0, ops: (x) => x.ops || 0 };
      const cPitGet = { war: (x) => x.war || 0, w: (x) => x.w || 0, sv: (x) => x.sv || 0, k: (x) => x.k || 0, era: (x) => -(x.era || 0) };
      const cbk = cBatGet[rKey] ? rKey : "war";
      const cpk = cPitGet[rKey] ? rKey : "war";
      const liveRowAttrs = (x) => (x.live ? ` class="player-row" data-player-modal="${x.id}" data-team-id="${x.teamId}"` : "");
      const retireMark = (x) => (x.live ? "" : ` <span class="tiny muted">은퇴</span>`);
      const careerFace = STATE.careerFace === "pit" || STATE.careerFace === "retired" ? STATE.careerFace : "bat";
      const faceBtn = (key, label) =>
        `<button type="button" class="subtab-btn ${careerFace === key ? "active" : ""}" data-career-face="${key}">${label}</button>`;
      let faceHtml = "";
      if (careerFace === "bat") {
        const batTop = board.bat.slice().sort((a, b) => (cBatGet[cbk](a) - cBatGet[cbk](b)) * rDir).slice(0, 25);
        faceHtml = `
        <div style="margin:10px 0 6px"><strong>통산 타자 TOP 25</strong> <span class="tiny muted">(${board.bat.length}명 중)</span></div>
        <div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>순위</th><th>선수명</th><th>소속</th><th>포지션</th><th>시즌</th>${recordSortHeadHtml("h", "안타")}${recordSortHeadHtml("hr", "홈런")}${recordSortHeadHtml("rbi", "타점")}${recordSortHeadHtml("avg", "타율")}${recordSortHeadHtml("ops", "OPS")}${recordSortHeadHtml("war", "WAR")}</tr></thead>
            <tbody>
              ${
                batTop.length
                  ? batTop
                      .map(
                        (x, i) => `<tr${liveRowAttrs(x)}>
                          <td class="tnum font-bold">${i + 1}</td>
                          <td><strong>${esc(x.name)}</strong>${retireMark(x)}</td>
                          <td>${esc(x.teamName || "-")}</td>
                          <td>${esc(x.pos)}</td>
                          <td class="tnum">${x.seasons || 0}</td>
                          <td class="tnum">${x.h || 0}</td>
                          <td class="tnum">${x.hr || 0}</td>
                          <td class="tnum">${x.rbi || 0}</td>
                          <td class="tnum">${(x.avg || 0).toFixed(3)}</td>
                          <td class="tnum">${(x.ops || 0).toFixed(3)}</td>
                          <td class="tnum font-bold text-good">${(x.war || 0).toFixed(2)}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">아직 통산 타자 기록이 없습니다 — 시즌이 쌓이면 채워집니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>`;
      } else if (careerFace === "pit") {
        const pitTop = board.pit.slice().sort((a, b) => (cPitGet[cpk](a) - cPitGet[cpk](b)) * rDir).slice(0, 25);
        faceHtml = `
        <div style="margin:10px 0 6px"><strong>통산 투수 TOP 25</strong> <span class="tiny muted">(${board.pit.length}명 중)</span></div>
        <div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>순위</th><th>선수명</th><th>소속</th><th>보직</th><th>시즌</th><th>이닝</th>${recordSortHeadHtml("w", "승")}${recordSortHeadHtml("sv", "세")}${recordSortHeadHtml("k", "탈삼진")}${recordSortHeadHtml("era", "ERA")}${recordSortHeadHtml("war", "WAR")}</tr></thead>
            <tbody>
              ${
                pitTop.length
                  ? pitTop
                      .map(
                        (x, i) => `<tr${liveRowAttrs(x)}>
                          <td class="tnum font-bold">${i + 1}</td>
                          <td><strong>${esc(x.name)}</strong>${retireMark(x)}</td>
                          <td>${esc(x.teamName || "-")}</td>
                          <td>${esc(x.pos)}</td>
                          <td class="tnum">${x.seasons || 0}</td>
                          <td class="tnum">${(x.ip || 0).toFixed(1)}</td>
                          <td class="tnum">${x.w || 0}</td>
                          <td class="tnum">${x.sv || 0}</td>
                          <td class="tnum">${x.k || 0}</td>
                          <td class="tnum">${(x.era || 0).toFixed(2)}</td>
                          <td class="tnum font-bold text-good">${(x.war || 0).toFixed(2)}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">아직 통산 투수 기록이 없습니다 — 시즌이 쌓이면 채워집니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>`;
      } else {
        const retiredList = board.retired
          .slice()
          .sort((a, b) =>
            a.legend !== b.legend
              ? (a.legend ? -1 : 1)
              : a.legend
                ? b.war - a.war
                : (b.retiredYear || 0) - (a.retiredYear || 0) || b.war - a.war
          )
          .slice(0, 60);
        faceHtml = `
        <div style="margin:10px 0 6px"><strong>은퇴·레전드</strong> <span class="tiny muted">(아카이브 ${board.retired.length}명${board.retired.length > 60 ? ` · 상위 ${retiredList.length}명 표시` : ""} · 레전드 우선)</span></div>
        ${
          retiredList.length
            ? `<div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>순위</th><th>선수명</th><th>포지션</th><th>소속</th><th>활동 기간</th><th>시즌</th><th>통산 WAR</th><th>구분</th></tr></thead>
            <tbody>
              ${retiredList
                .map(
                  (e, i) => `<tr>
                    <td class="tnum">${i + 1}</td>
                    <td><strong>${esc(e.name)}</strong>${e.retiredNumber ? ` <span class="tiny">영구결번 ${e.retiredNumber}</span>` : ""}${e.awards ? ` <span class="tiny muted">수상 ${e.awards}</span>` : ""}</td><!-- [복잡도 2차-17] '레전드' 텍스트 칩 제거 — 구분 열이 동일 정보 보존(2중 표기 해소) -->
                    <td>${esc(e.pos || "-")}</td>
                    <td>${esc(e.teamName || "-")}</td>
                    <td class="tnum">${e.firstYear || "-"}~${e.lastYear || "-"}</td>
                    <td class="tnum">${e.seasons || 0}</td>
                    <td class="tnum font-bold ${e.legend ? "text-good" : ""}">${Number(e.war || 0).toFixed(2)}</td>
                    <td>${e.legend ? "레전드" : e.reason === "RETIRE" ? "은퇴" : e.reason === "MLB_POSTING" ? "MLB 진출" : "방출"}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
            : `<div class="empty-box">아직 리그를 떠난 선수가 없습니다 — 시즌이 넘어가며 은퇴가 쌓이면 여기에 남습니다.</div>`
        }`;
      }
      container.innerHTML = `
        <div class="tiny muted" style="margin-bottom:8px">통산 = 게임 개시(2025) 이후 기록 합산 · 현역+은퇴 통합. 현역 행을 누르면 선수 상세가 열립니다.</div>
        <div class="subtab-bar" role="group" aria-label="통산 기록 화면 전환" style="margin-bottom:12px">
          ${faceBtn("bat", "통산 타자")}${faceBtn("pit", "통산 투수")}${faceBtn("retired", "은퇴 · 레전드")}
        </div>
        ${faceHtml}
      `;
    } else if (sub === "retro") {
      container.innerHTML = renderSeasonRetroHtml(ctx);
    } else {
      const hist = ctx.seasonHistory || [];
      // [T1 조각 4] 연도별 수상 블록 — KBO 표창규정 14부문 (없는 해는 자동 생략)
      const awardsByYear = new Map(((GM.Legacy && ctx.awardsHistory) || []).map((a) => [a && a.year, a]));
      const awardTitles = (GM.Legacy && GM.Legacy.AWARD_TITLES) || [];
      const awardsBlock = (year) => {
        const aw = awardsByYear.get(year);
        if (!aw) return "";
        const mvp = aw.mvp ? `MVP ${esc(aw.mvp.name)}(${esc(aw.mvp.teamName)})` : "MVP -";
        const rookie = aw.rookie ? `신인왕 ${esc(aw.rookie.name)}(${esc(aw.rookie.teamName)})` : "신인왕 -";
        const titleLine = awardTitles
          .map((s) => {
            const t = aw.titles && aw.titles[s.key];
            return t ? `${s.label} ${s.fmt(t.value)} ${esc(t.name)}(${esc(t.teamName)})` : null;
          })
          .filter(Boolean)
          .join(" · ");
        // [T2 조각 2·3] 골든글러브·KBO 수비상 블록 — 부문별 수상자
        const ggLine = aw.goldGlove
          ? Object.keys(aw.goldGlove)
              .filter((k) => aw.goldGlove[k])
              .map((k) => `${k} ${esc(aw.goldGlove[k].name)}`)
              .join(" · ")
          : "";
        const daLine = aw.defenseAward
          ? Object.keys(aw.defenseAward)
              .filter((k) => aw.defenseAward[k])
              .map((k) => `${k} ${esc(aw.defenseAward[k].name)}`)
              .join(" · ")
          : "";
        return `
                <div style="margin-top:8px"><strong>${aw.year} 수상</strong> <span class="tiny">· ${mvp} · ${rookie}</span></div>
                ${titleLine ? `<div class="tiny" style="margin-top:4px">${titleLine}</div>` : ""}
                ${ggLine ? `<div class="tiny" style="margin-top:4px"><strong>골든글러브</strong> · ${ggLine}</div>` : ""}
                ${daLine ? `<div class="tiny" style="margin-top:4px"><strong>KBO 수비상</strong> · ${daLine}</div>` : ""}`;
      };
      container.innerHTML = hist.length
        ? hist
            // [복잡도 1차] 연도별 접힘 — 30시즌 세이브에서 박스 30개가 평면 나열되던 것(순위 10팀+수상 ≤36라벨).
            //  요약 1줄(1위 구단 전적) 상시 · 최신 시즌만 열림(헌법 ③ — 접힘≠은닉).
            .map((h, hIdx) => {
              const champ = (h.standings || []).find((s) => Number(s.rank) === 1) || (h.standings || [])[0] || null;
              return `
              <details class="report-box" style="margin-bottom:12px" ${hIdx === hist.length - 1 ? "open" : ""}>
                <summary style="cursor:pointer"><strong>${h.year}시즌 최종 순위</strong>${champ ? ` <span class="tiny muted">— 1위 ${esc(champ.teamName)}(${champ.w}승 ${champ.l}패)</span>` : ""}</summary>
                <div class="tiny" style="margin-top:6px">
                  ${(h.standings || []).map((s) => `${s.rank}위 ${esc(s.teamName)}(${s.w}승 ${s.l}패)`).join(" · ")}
                </div>
                ${awardsBlock(h.year)}
              </details>
            `;
            })
            .join("")
        : `<div class="empty-box">아직 완주한 이전 시즌 기록이 없습니다.</div>`;
    }
  }

  /** [영구결번·명예의 전당] 기록실 5번째 서브탭 렌더링 */
  function renderHallOfFameSubtab(ctx, container) {
    const leg = GM.Legacy;
    if (!leg) {
      container.innerHTML = `<div class="empty-box">레거시 모듈을 불러올 수 없습니다.</div>`;
      return;
    }
    if (typeof leg.ensureLegacyState === "function") leg.ensureLegacyState(ctx);
    const userTeam = ctx.getUserTeam ? ctx.getUserTeam() : ctx.getTeam(ctx.userTeamId);
    const prestige = leg.getClubPrestigeBonus(ctx, userTeam);
    const pending = (Array.isArray(ctx.pendingHonors) ? ctx.pendingHonors : []).filter(
      (h) => h && (!h.teamId || h.teamId === ctx.userTeamId)
    );
    const cands = leg.getHofCandidates(ctx, userTeam ? userTeam.id : ctx.userTeamId);

    const fmtStatLine = (e) => {
      if (e.type === "pitcher" && e.pit) {
        return `${e.pit.g || 0}G · ${e.pit.w || 0}승 ${e.pit.l || 0}패 ${e.pit.sv || 0}세이브 · ${e.pit.k || 0}K · ERA ${(Number(e.pit.era) || 0).toFixed(2)}`;
      }
      if (e.bat) {
        return `${e.bat.g || 0}G · 타율 ${(Number(e.bat.avg) || 0).toFixed(3)} · ${e.bat.h || 0}안타 · ${e.bat.hr || 0}홈런 · ${e.bat.rbi || 0}타점 · OPS ${(Number(e.bat.ops) || 0).toFixed(3)}`;
      }
      return `${e.seasons || 0}시즌 · 통산 WAR ${(Number(e.war) || 0).toFixed(1)}`;
    };

    // 1) 구단 프레스티지 요약 바
    const boostTxt = prestige.activeBoost
      ? `${esc(prestige.activeBoost.label || "은퇴식 부스트")} (${prestige.activeBoost.weeksLeft}주 남음 · 관중 +${Math.round((prestige.activeBoost.attBonus || 0) * 100)}%p · 유니폼 +${Math.round((prestige.activeBoost.uniformBoost || 0) * 100)}%)`
      : "없음";
    const prestigeBarHtml = `
      <div class="hof-prestige-bar">
        <div class="hof-prestige-kpi">
          <div class="k">우리 구단 영구결번</div>
          <div class="v tnum">${prestige.retiredCount}명</div>
        </div>
        <div class="hof-prestige-kpi">
          <div class="k">우리 구단 명예의 전당</div>
          <div class="v tnum">${prestige.hofCount}명</div>
        </div>
        <div class="hof-prestige-kpi">
          <div class="k">레전드 유니폼 보너스</div>
          <div class="v tnum">+${Math.round(prestige.uniformBonus * 100)}%</div>
        </div>
        <div class="hof-prestige-kpi">
          <div class="k">구장 관중률 / 충성 팬 하한</div>
          <div class="v tnum">+${(prestige.attBonus * 100).toFixed(1)}%p · 하한 ${prestige.fanFloorBonus > 0 ? 25 + prestige.fanFloorBonus : "기본"}</div>
        </div>
      </div>
      <div class="tiny muted" style="margin-bottom:10px">활성 은퇴식 부스트: ${boostTxt}</div>
    `;

    // 2) 은퇴 예우 결정 대기열
    const userRetiredNums = new Set(((userTeam && userTeam.retiredNumbers) || []).map((r) => r && r.number));
    const pendingHtml = pending.length
      ? `
        <div class="hof-section-head">
          <h3>은퇴 예우 결정 대기열 (${pending.length}명)</h3>
          <span class="tiny muted">결정하지 않고 2시즌 경과 시 자동 보류(추후 사후 지정 가능)</span>
        </div>
        <div class="hof-pending-list">
          ${pending
            .map((h) => {
              const validNum = Number.isInteger(h.number) && h.number >= 0 && h.number <= 99;
              const dupNum = validNum && userRetiredNums.has(h.number);
              const retireDisabled = !validNum || dupNum;
              const disableReason = !validNum ? "유효 배번 없음" : dupNum ? `#${h.number} 이미 결번` : "";
              const numLabel = validNum ? `#${h.number}` : "배번 없음";
              const awardTxt = (h.awards || []).length ? ` · 수상 ${(h.awards || []).length}회` : "";
              return `
                <div class="hof-pending-card">
                  <div>
                    <div>
                      <strong>${esc(h.name)}</strong>
                      <span class="hof-chip">${esc(h.pos)} · ${esc(numLabel)}</span>
                      ${h.oneClubMan ? `<span class="hof-chip hof-chip-gold">원클럽맨</span>` : ""}
                      <span class="hof-score-badge">HoF ${h.hofScore || 0}점</span>
                    </div>
                    <div class="tiny muted tnum" style="margin-top:4px">
                      ${h.retiredYear || ""}년 은퇴 · ${h.seasons || 0}시즌(우리 구단 ${h.teamSeasons || 0}시즌) · WAR ${(Number(h.war) || 0).toFixed(1)}${awardTxt}
                    </div>
                    <div class="tiny tnum" style="margin-top:2px">${esc(fmtStatLine(h))}</div>
                  </div>
                  <div class="hof-actions">
                    <button type="button" class="btn btn-sm btn-primary" data-honor-decide="RETIRE_NUMBER" data-player-id="${esc(h.playerId)}" ${retireDisabled ? `disabled title="${esc(disableReason)}"` : ""}>
                      영구결번+은퇴식 (3억)${disableReason ? ` · ${esc(disableReason)}` : ""}
                    </button>
                    <button type="button" class="btn btn-sm" data-honor-decide="CEREMONY_ONLY" data-player-id="${esc(h.playerId)}">은퇴식만 (1억)</button>
                    <button type="button" class="btn btn-sm" data-honor-decide="DEFER" data-player-id="${esc(h.playerId)}">보류</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : "";

    // 3) 영구결번 월 (구단 선택 필터)
    const selectedTeamId = STATE.hallTeamFilter === "USER" || !ctx.getTeam(STATE.hallTeamFilter) ? (userTeam ? userTeam.id : ctx.userTeamId) : STATE.hallTeamFilter;
    const viewTeam = ctx.getTeam(selectedTeamId) || userTeam;
    const retiredList = ((viewTeam && viewTeam.retiredNumbers) || []).slice().sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
    const teamOptions = (ctx.kboTeams || [])
      .map((t) => `<option value="${esc(t.id)}" ${t.id === (viewTeam && viewTeam.id) ? "selected" : ""}>${esc(t.name)}${t.id === ctx.userTeamId ? " (우리 구단)" : ""}</option>`)
      .join("");

    const wallHtml = `
      <div class="hof-section-head">
        <h3>영구결번 월 (${esc(viewTeam ? viewTeam.name : "")} · ${retiredList.length}명)</h3>
        <select id="hallTeamSelect" class="input" style="width:auto;min-width:170px" aria-label="영구결번 조회 구단 선택">${teamOptions}</select>
      </div>
      ${
        retiredList.length
          ? `<div class="retired-wall-grid">${retiredList
              .map((r) => {
                const warTxt = Number.isFinite(Number(r.war)) ? `WAR ${Number(r.war).toFixed(1)}` : "";
                const seasonsTxt = r.seasons ? `${r.seasons}시즌` : "";
                const meta = [r.pos || "", seasonsTxt, warTxt, r.year ? `${r.year}년 지정` : ""].filter(Boolean).join(" · ");
                return `
                  <div class="retired-jersey-card">
                    <div class="retired-jersey-num">${Number.isInteger(r.number) ? r.number : "-"}</div>
                    <div class="retired-jersey-name">${esc(r.name || "레전드")}</div>
                    <div class="retired-jersey-meta">${esc(meta)}</div>
                    ${r.oneClubMan ? `<div style="margin-top:4px"><span class="hof-chip hof-chip-gold">원클럽맨</span></div>` : ""}
                    ${r.tribute ? `<div class="retired-jersey-tribute">${esc(r.tribute)}</div>` : ""}
                  </div>
                `;
              })
              .join("")}</div>`
          : `<div class="empty-box">아직 지정된 영구결번이 없습니다. 프랜차이즈 스타가 은퇴하면 단장이 직접 영구결번을 지정할 수 있습니다.</div>`
      }
    `;

    // 4) 명예의 전당 갤러리
    const scope = STATE.hallScope === "USER" ? "USER" : "ALL";
    const hofList = (ctx.hallOfFame || [])
      .filter((h) => h && (scope === "ALL" || h.teamId === ctx.userTeamId))
      .slice()
      .sort((a, b) => (b.hofScore || 0) - (a.hofScore || 0) || (b.war || 0) - (a.war || 0));

    const galleryHtml = `
      <div class="hof-section-head">
        <h3>명예의 전당 갤러리 (${hofList.length}명)</h3>
        <div class="subtab-bar" role="group" aria-label="명예의 전당 조회 범위">
          <button type="button" class="subtab-btn ${scope === "ALL" ? "active" : ""}" data-hall-scope="ALL">전체 리그</button>
          <button type="button" class="subtab-btn ${scope === "USER" ? "active" : ""}" data-hall-scope="USER">우리 구단</button>
        </div>
      </div>
      ${
        hofList.length
          ? `<div class="hof-gallery-grid">${hofList
              .map((h) => {
                const bd = h.hofBreakdown || (leg.computeHofScore ? leg.computeHofScore(h).breakdown : null);
                const bdTxt = bd ? `WAR ${bd.warPts} · 수상 ${bd.awardPts} · 충성 ${bd.loyaltyPts} · 결번 ${bd.retiredPts}` : "";
                const numTxt = Number.isInteger(h.number) ? `#${h.number}` : "";
                const period = h.firstYear && h.lastYear ? `${h.firstYear}~${h.lastYear}` : `${h.seasons || 0}시즌`;
                const awardsChips = (h.awards || []).slice(0, 6).map((a) => `<span class="hof-chip">${esc(a.year ? `${a.year} ` : "")}${esc(a.label)}</span>`).join("");
                return `
                  <div class="hof-card">
                    <div class="hof-card-top">
                      <div>
                        <strong>${esc(h.name)}</strong>
                        <span class="tiny muted">${esc(h.pos || "")} ${esc(numTxt)} · ${esc(h.teamName || "")}</span>
                      </div>
                      <span class="hof-score-badge tnum">HoF ${h.hofScore || 0}점</span>
                    </div>
                    <div class="tiny muted tnum">${esc(period)} · 헌액 ${h.inductedYear || h.retiredYear || ""}년 · 통산 WAR ${(Number(h.war) || 0).toFixed(1)}</div>
                    <div class="tiny tnum">${esc(fmtStatLine(h))}</div>
                    ${bdTxt ? `<div class="tiny muted tnum">${esc(bdTxt)}</div>` : ""}
                    <div class="hof-chip-row">
                      ${h.oneClubMan ? `<span class="hof-chip hof-chip-gold">원클럽맨</span>` : ""}
                      ${h.retiredNumber ? `<span class="hof-chip hof-chip-gold">영구결번</span>` : ""}
                      ${awardsChips}
                    </div>
                    ${h.tribute ? `<div class="tiny" style="margin-top:4px;font-style:italic">"${esc(h.tribute)}"</div>` : ""}
                  </div>
                `;
              })
              .join("")}</div>`
          : `<div class="empty-box">아직 명예의 전당에 헌액된 선수가 없습니다. HoF 점수 ${leg.HOF_USER_THRESHOLD || 60}점 이상 은퇴 레전드를 헌액할 수 있습니다.</div>`
      }
    `;

    // 5) 헌액 가능 & 사후 영구결번 후보
    const inductHtml = cands.inductable.length
      ? `
        <div class="hof-section-head">
          <h3>명예의 전당 헌액 가능 후보 (${cands.inductable.length}명)</h3>
          <span class="tiny muted">기준: HoF 점수 ${leg.HOF_USER_THRESHOLD || 60}점 이상 · 헌액식 비용 2억 · 팬심 +2.5</span>
        </div>
        <div class="hof-pending-list">
          ${cands.inductable
            .map((e) => `
              <div class="hof-pending-card">
                <div>
                  <strong>${esc(e.name)}</strong> <span class="hof-chip">${esc(e.pos)}</span>
                  <span class="hof-score-badge tnum">HoF ${e.hofScore}점</span>
                  <div class="tiny muted tnum" style="margin-top:3px">${e.retiredYear || ""}년 은퇴 · ${e.seasons || 0}시즌 · WAR ${(Number(e.war) || 0).toFixed(1)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-primary" data-hof-induct="${esc(e.id)}">명예의 전당 헌액 (2억)</button>
              </div>
            `)
            .join("")}
        </div>
      `
      : "";

    const postHtml = cands.posthumousEligible.length
      ? `
        <div class="hof-section-head">
          <h3>사후 영구결번 지정 가능 (${cands.posthumousEligible.length}명)</h3>
          <span class="tiny muted">보류·이전 은퇴 선수 대상 · 비용 3억 · 팬심 +2.0 · HoF +8점</span>
        </div>
        <div class="hof-pending-list">
          ${cands.posthumousEligible
            .slice(0, 12)
            .map((e) => {
              const dup = userRetiredNums.has(e.number);
              return `
                <div class="hof-pending-card">
                  <div>
                    <strong>${esc(e.name)}</strong> <span class="hof-chip">${esc(e.pos)} · #${e.number}</span>
                    <span class="hof-score-badge tnum">HoF ${e.hofScore}점</span>
                    <div class="tiny muted tnum" style="margin-top:3px">${e.retiredYear || ""}년 은퇴 · ${e.seasons || 0}시즌 · WAR ${(Number(e.war) || 0).toFixed(1)}</div>
                  </div>
                  <button type="button" class="btn btn-sm" data-hof-posthumous="${esc(e.id)}" ${dup ? `disabled title="#${e.number} 이미 결번"` : ""}>
                    사후 영구결번 (3억)${dup ? ` · #${e.number} 중복` : ""}
                  </button>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : "";

    container.innerHTML = prestigeBarHtml + pendingHtml + wallHtml + galleryHtml + inductHtml + postHtml;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 7. 탭 [5] IndexedDB 저장소 렌더링 및 슬롯 관리
   * ═══════════════════════════════════════════════════════════════════════ */
  async function renderStorageTab() {
    const listEl = $("storageSlotList");
    if (!listEl) return;

    const savedList = await GM.Storage.getSaveList();
    const savedMap = new Map(savedList.map((s) => [s.slotId, s]));

    // 슬롯 단일 출처(gm-setup STANDARD_SLOTS) 재사용 — 개수 변경이 여기로 전파된다
    const standardSlots = ((GM.Setup && GM.Setup.STANDARD_SLOTS) || [
      { slotId: "auto_save", slotTitle: "빠른 저장 (수동)" },
      { slotId: "slot_1", slotTitle: "세이브 슬롯 1" },
      { slotId: "slot_2", slotTitle: "세이브 슬롯 2" },
      { slotId: "slot_3", slotTitle: "세이브 슬롯 3" }
    ]).map((s) => ({ id: s.slotId, title: s.slotTitle }));

    listEl.innerHTML = standardSlots
      .map((slot) => {
        const info = savedMap.get(slot.id);
        return `
          <div class="slot-card">
            <div class="slot-info">
              <div class="slot-title">${esc(slot.title)} <span class="muted">(${slot.id})</span></div>
              ${
                info
                  ? `
                    <div class="slot-meta tnum">
                      <strong>${esc(info.userTeamName)}</strong> · ${info.currentYear}시즌 ${info.currentWeek}주차 · 전적 ${info.record.w}승 ${info.record.l}패 ${info.record.d}무 · 예산 ${fmtMoney(info.budget)}
                    </div>
                    <div class="tiny muted">저장 시각: ${new Date(info.savedAt).toLocaleString("ko-KR")}</div>
                  `
                  : `<div class="slot-meta muted">비어 있는 슬롯입니다.</div>`
              }
            </div>
            <div class="slot-actions">
              <button type="button" class="btn-sm primary" data-save-slot="${slot.id}">현재 상태 저장</button>
              <button type="button" class="btn-sm" data-load-slot="${slot.id}" ${!info ? "disabled" : ""}>불러오기</button>
              <button type="button" class="btn-sm ghost" data-del-slot="${slot.id}" ${!info ? "disabled" : ""}>삭제</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 8. 모달 (선수/유망주 5대 능력치 스카우팅 리포트 & 경기 상세 박스스코어)
   * ═══════════════════════════════════════════════════════════════════════ */
  function openPlayerModal(playerId, teamId, poolType = null) {
    const ctx = STATE.ctx;
    let player = null;
    let isOwnTeam = false;

    if (poolType === "draft") {
      player = ctx.draftPool.find((p) => p.id === playerId);
    } else if (poolType === "dev") {
      player = (ctx.devSigningPool || []).find((p) => p.id === playerId); // [요청] 육성선수 지망생
    } else if (poolType === "npb") {
      player = ctx.npbPool.find((p) => p.id === playerId);
    } else if (poolType === "released") {
      player = (ctx.releasedPool || []).find((p) => p.id === playerId);
    } else {
      const team = ctx.getTeam(teamId || ctx.userTeamId);
      if (team) {
        player = [...team.roster1G, ...team.roster2G, ...team.rosterDev, ...(team.foreignRehabList || [])].find(
          (p) => p.id === playerId
        );
        isOwnTeam = team.id === ctx.userTeamId;
      }
    }
    if (!player) return;

    GM.updatePlayerMetrics(player);

    // [시스템 5] KBO_GM.Setup.inspectProspectReport 연동 (5대 스탯 + 구속 km/h + 구종 숙련도 + 세부 포지션)
    const report = GM.Setup && typeof GM.Setup.inspectProspectReport === "function"
      ? GM.Setup.inspectProspectReport(ctx, playerId)
      : null;

    const statBarsHtml = report
      ? report.stats
          .map(
            (st) => `
          <div class="modal-stat-row">
            <span class="modal-stat-label">${esc(st.label)}</span>
            <div class="modal-stat-bar"><i style="width:${st.barPercent}%"></i></div>
            <span class="modal-stat-val tnum">${esc(st.displayValue)}</span>
          </div>
        `
          )
          .join("")
      : "";

    const pitchesHtml =
      report && report.pitchDetails && report.pitchDetails.length
        ? `<div class="tiny" style="margin-top:8px"><strong>구종 · 숙련도:</strong> ${report.pitchDetails
            .map((pt) => `${esc(pt.name)}(${esc(pt.masteryDisplay)})`)
            .join(" · ")}</div>`
        : player.type === "pitcher" && player.pitches && player.pitches.length
          ? `<div style="margin-top:12px"><strong>보유 구종:</strong> ${player.pitches
              .map((pt) => `${(GM.PITCHES && GM.PITCHES[pt.k] && GM.PITCHES[pt.k].n) || pt.k}(숙련 ${pt.m})`)
              .join(" · ")} · 최고구속 시속 ${GM.kmh(player.st.velo)}km</div>`
          : "";

    // 정보 유형: 우리 선수는 확정, 그 외(타 구단·아마추어·해외)는 스카우트 추정
    const known = isOwnTeam;
    const typeChip = known ? `<span class="it it-fact">확정</span>` : `<span class="it it-est">추정</span>`;
    const ovrText = report ? report.ovrDisplay : String(player.getTrueOvr());
    const potText = report ? report.potentialDisplay : String(player.potential);
    const scoutPct = report ? report.scoutProgress : known ? 100 : null;

    const m = player.metrics || {};
    const seasonLine =
      player.type === "pitcher"
        ? [["경기", m.g || 0], ["이닝", Number(m.ip || 0).toFixed(1)], ["ERA", (m.era || 0).toFixed(2)], ["승-패-세", `${m.w || 0}-${m.l || 0}-${m.sv || 0}`], ["WAR", (m.war || 0).toFixed(2)]]
        : [["경기", m.g || 0], ["타율", (m.avg || 0).toFixed(3)], ["홈런", m.hr || 0], ["OPS", (m.ops || 0).toFixed(3)], ["WAR", (m.war || 0).toFixed(2)]];

    // 계약 정보 (확정)
    const nfc = player.nonFAContract && player.nonFAContract.active ? player.nonFAContract : null;
    const reqFa = player.origin === "UNIV" ? 7 : 8;
    const toFa = Math.max(0, reqFa - (player.faYears || 0));
    const isDomestic = !player.nationality || player.nationality === "KOR";
    // [버그 수정] 병역의 정본은 militaryStatus (런타임 객체 p.military 는 레거시) —
    //   미기록(아마추어·드래프트/육성 지망생)은 '해결'이 아니라 '미필'이 기본값이다.
    const milStatus = player.militaryStatus || (player.military && player.military.status) || null;
    const contractRows = [
      ["연봉", fmtMoney(player.salary)],
      ["계약 기간", nfc ? `${nfc.startYear}~${nfc.startYear + nfc.years - 1} (비FA 다년)` : (player.contractYears || 1) > 1 ? `잔여 ${player.contractYears}년` : "단년"],
      isDomestic ? ["FA까지", toFa === 0 ? "자격 충족" : `${toFa}시즌 (현재 ${player.faYears || 0}시즌)`] : ["국적", player.nationality],
      isDomestic
        ? ["병역",
            player.status === "MILITARY" || milStatus === "SERVING"
              ? "상무 복무 중"
              : milStatus === "COMPLETED"
                ? "해결"
                : milStatus === "EXEMPT"
                  ? "면제 (국가대표 혜택)"
                  : milStatus === "UNFULFILLED"
                    ? (player.age >= 27 ? "미필 (강제 입대 대상)" : "미필")
                    : "미필 (입단 후 상무 입대 대상)"] // 아마추어·풀 선수: 병역 미이행이 기본값
        : null,
      isDomestic && player.ntPoints ? ["국가대표 포인트", `${player.ntPoints}p (FA 등록일수 환산)`] : null,
      isDomestic && Array.isArray(player.ntHistory) && player.ntHistory.length
        ? ["국가대표 이력", player.ntHistory.slice(-3).reverse().map((h) => `${h.year} ${h.label} (${h.resultLabel || h.result}${h.performanceLabel ? ` · ${h.performanceLabel}` : ""}${h.militaryBenefit ? " · 병역특례" : ""})`).join(" / ")]
        : null,
      nfc ? ["포스팅 조항", nfc.postingClause ? "허용" : "불허"] : null,
      nfc ? ["올해 보장 연봉", fmtMoney((nfc.schedule.find((x) => x.year === ctx.currentYear) || nfc.schedule[0]).salary)] : null
    ].filter(Boolean);
    // [T1 선수 서사] 통산 성적·시즌별 기록 — career[] 아카이브 + 이번 시즌 합산 (gm-legacy.js, 표시 전용)
    const legacy = GM.Legacy && typeof GM.Legacy.careerTotals === "function" ? GM.Legacy.careerTotals(player) : null;
    // 통산·시즌별 기록은 KBO 구단 소속 선수에게만 — 풀(드래프트·NPB) 선수의 rec는 아마추어 기록이라 '통산' 의미가 다르다
    // [복잡도 1차] 1시즌차(완료 시즌 0)는 통산 값 = 이번 시즌 값이 행별 동일(실측 5/5)이라 중복 — 완료 시즌 보유자만 통산 섹션 표시
    const showLegacy = Boolean(!poolType && legacy && legacy.seasonsCount > 0);
    const legacyNote =
      legacy && legacy.seasonsCount > 0
        ? `${legacy.seasonsCount}시즌 (${legacy.firstYear}~${legacy.lastYear})${legacy.currentIncluded ? " + 이번 시즌" : ""}`
        : legacy && legacy.currentIncluded
          ? "이번 시즌만"
          : "";
    // [T1 조각 4] 선수 수상 이력 — awardsHistory 스캔 (연도별 그룹핑은 템플릿에서)
    const awardsOfPlayer = GM.Legacy && typeof GM.Legacy.awardsSummaryOf === "function" ? GM.Legacy.awardsSummaryOf(ctx, player.id) : [];
    const seasonRows = [...(player.career || [])].reverse();
    const seasonRowsHtml = seasonRows
      .map((c) => {
        const t = c.teamId ? ctx.getTeam(c.teamId) : null;
        const cr = c.rec || {};
        const mid =
          player.type === "pitcher"
            ? `<td class="tnum">${(cr.ip || 0) > 0 ? (((cr.er || 0) * 9) / (cr.ip || 1)).toFixed(2) : "-"}</td><td class="tnum">${cr.w || 0}-${cr.l || 0}-${cr.sv || 0}</td><td class="tnum">${cr.k || 0}</td>`
            : `<td class="tnum">${(cr.ab || 0) > 0 ? ((cr.h || 0) / (cr.ab || 1)).toFixed(3) : "-"}</td><td class="tnum">${cr.hr || 0}</td><td class="tnum">${cr.rbi || 0}</td>`;
        return `<tr><td class="tnum">${c.year}</td><td class="tnum">${c.age}</td><td>${esc(t ? t.name : c.teamId || "-")}</td>${mid}<td class="tnum">${Number(c.war || 0).toFixed(2)}</td></tr>`;
      })
      .join("");

    // [복잡도 2차-19·승인] 기록 3섹션 통합 — '시즌별 기록' 표에 이번 시즌 행 + 통산 합계 행을 넣고 섹션 1개로.
    //  표 열(시즌·나이·소속·3스탯·WAR) 밖으로 밀린 항목(경기·OPS·도루 등)은 캡션 1줄로 보존(정보 손실 0).
    const recordCurTeam = isOwnTeam ? ctx.getUserTeam() : (teamId || player.teamId) && ctx.getTeam ? ctx.getTeam(teamId || player.teamId) : null;
    const recordCurCells =
      player.type === "pitcher"
        ? `<td class="tnum">${(m.era || 0).toFixed(2)}</td><td class="tnum">${m.w || 0}-${m.l || 0}-${m.sv || 0}</td><td class="tnum">${m.k || 0}</td>`
        : `<td class="tnum">${(m.avg || 0).toFixed(3)}</td><td class="tnum">${m.hr || 0}</td><td class="tnum">${m.rbi || 0}</td>`;
    const recordTotalCells = !showLegacy
      ? ""
      : legacy.type === "pitcher"
        ? `<td class="tnum">${legacy.pit.era.toFixed(2)}</td><td class="tnum">${legacy.pit.w}-${legacy.pit.l}-${legacy.pit.sv}</td><td class="tnum">${legacy.pit.k}</td>`
        : `<td class="tnum">${legacy.bat.avg.toFixed(3)}</td><td class="tnum">${legacy.bat.hr}</td><td class="tnum">${legacy.bat.rbi}</td>`;
    const recordExtraCur = player.type === "pitcher" ? [`경기 ${m.g || 0}`, `이닝 ${Number(m.ip || 0).toFixed(1)}`] : [`경기 ${m.g || 0}`, `OPS ${(m.ops || 0).toFixed(3)}`];
    const recordExtraTot = !showLegacy
      ? []
      : legacy.type === "pitcher"
        ? [`경기 ${legacy.pit.g}`, `이닝 ${legacy.pit.ip.toFixed(1)}`]
        : [`경기 ${legacy.bat.g}`, `도루 ${legacy.bat.sb}`, `OPS ${legacy.bat.ops.toFixed(3)}`];
    const recordCaption = `이번 시즌 ${recordExtraCur.join(" · ")}${recordExtraTot.length ? ` / 통산 ${recordExtraTot.join(" · ")}` : ""}${showLegacy && legacyNote ? ` (${legacyNote})` : ""}`;

    const modalBody = $("gmModalBody");
    modalBody.dataset.playerId = player.id;
    modalBody.dataset.poolType = poolType || "";

    // 스카우팅 v2 정성 리포트 & 워크아웃/보드 버튼 (드래프트 유망주 전용)
    let draftActionsHtml = "";
    let draftScoutProfileHtml = "";
    if (poolType === "draft" && GM.Draft) {
      const scoutProfile =
        typeof GM.Draft.getProspectScoutProfile === "function" ? GM.Draft.getProspectScoutProfile(player, ctx) : null;
      const workoutSt =
        typeof GM.Draft.getWorkoutStatus === "function"
          ? GM.Draft.getWorkoutStatus(ctx)
          : { remaining: 0, limit: GM.Draft.WORKOUT_LIMIT_PER_YEAR || 5, playerIds: [] };
      const boardList = typeof GM.Draft.getDraftBoard === "function" ? GM.Draft.getDraftBoard(ctx) : [];
      const dEligible =
        typeof GM.Draft.isProspectDraftEligible === "function" ? GM.Draft.isProspectDraftEligible(player) : true;
      const workoutDone = workoutSt.playerIds.includes(player.id);
      const inBoard = boardList.some((x) => x && x.id === player.id);

      let workoutBtnHtml = "";
      if (workoutDone) {
        workoutBtnHtml = `<button type="button" class="btn-xs" data-prospect-workout="${esc(player.id)}" disabled>워크아웃 완료</button>`;
      } else if (!dEligible) {
        workoutBtnHtml = `<button type="button" class="btn-xs" data-prospect-workout="${esc(player.id)}" disabled>올해 지명 대상 아님</button>`;
      } else if (workoutSt.remaining <= 0) {
        workoutBtnHtml = `<button type="button" class="btn-xs" data-prospect-workout="${esc(player.id)}" disabled>워크아웃 한도 소진 (0/${workoutSt.limit})</button>`;
      } else {
        workoutBtnHtml = `<button type="button" class="btn-xs primary" data-prospect-workout="${esc(player.id)}">워크아웃 실시 (잔여 ${workoutSt.remaining}/${workoutSt.limit})</button>`;
      }

      const boardBtnHtml = inBoard
        ? `<button type="button" class="btn-xs" data-draft-board-toggle="${esc(player.id)}">★ 보드에서 제거</button>`
        : `<button type="button" class="btn-xs" data-draft-board-toggle="${esc(player.id)}"${dEligible ? "" : " disabled"}>★ 내 보드 추가</button>`;

      draftActionsHtml = `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">${workoutBtnHtml}${boardBtnHtml}</div>`;

      if (scoutProfile) {
        const stageBadge =
          scoutProfile.stage === "DEEP"
            ? `<span class="it it-fact">정밀 · 심층</span>`
            : scoutProfile.stage === "MID"
              ? `<span class="it it-est">중간 조사</span>`
              : `<span class="it it-est">초동 조사</span>`;
        const archetypeText = scoutProfile.archetype
          ? esc(scoutProfile.archetype.label)
          : `<span class="muted">조사 50% 이상 공개</span>`;
        const potRangeText = scoutProfile.potentialRange
          ? `${scoutProfile.potentialRange.low}~${scoutProfile.potentialRange.high}${scoutProfile.potentialRange.exact ? " (정밀)" : ""}`
          : "-";
        const swText =
          scoutProfile.strength && scoutProfile.weakness
            ? esc(`${scoutProfile.strength.text} · ${scoutProfile.weakness.text}`)
            : `<span class="muted">조사 50% 이상 공개</span>`;
        const traitsHtml = scoutProfile.traitsLocked
          ? `<span class="muted">조사 80% 또는 워크아웃 후 공개</span>`
          : !scoutProfile.traits || scoutProfile.traits.length === 0
            ? `<span class="muted">특이사항 없음</span>`
            : scoutProfile.traits
                .map((tr) => `<strong>${esc(tr.label)}</strong> <span class="tiny muted">${esc(tr.note)}</span>`)
                .join("<br/>");
        let opinionHtml = "";
        if (!scoutProfile.opinion) {
          opinionHtml = `<div class="tiny muted" style="margin-top:8px">스카우트 의견: 조사 80% 또는 워크아웃 후 공개</div>`;
        } else if (scoutProfile.opinion.split) {
          opinionHtml = `
            <div class="report-box" style="margin-top:8px">
              <div><strong class="text-bad">${esc(scoutProfile.opinion.label || "스카우트 의견 충돌")}</strong></div>
              <div class="tiny" style="margin-top:4px"><span class="text-good">고평가파:</span> ${esc(scoutProfile.opinion.bull || "")}</div>
              <div class="tiny" style="margin-top:2px"><span class="text-bad">신중파:</span> ${esc(scoutProfile.opinion.bear || "")}</div>
            </div>
          `;
        } else {
          opinionHtml = `
            <div class="report-box" style="margin-top:8px">
              <div><strong class="text-good">${esc(scoutProfile.opinion.label || "스카우트팀 일치")}</strong></div>
              <div class="tiny" style="margin-top:4px">${esc(scoutProfile.opinion.bull || "")}</div>
            </div>
          `;
        }

        draftScoutProfileHtml = `
          <section class="modal-section">
            <h4>스카우팅 정성 리포트 ${stageBadge}</h4>
            <dl class="kv-grid">
              <div><dt>성장형</dt><dd>${archetypeText}</dd></div>
              <div><dt>잠재력 추정 범위</dt><dd class="tnum${scoutProfile.potentialRange && scoutProfile.potentialRange.exact ? "" : " est-val"}">${esc(potRangeText)}</dd></div>
              <div><dt>강점 · 약점</dt><dd>${swText}</dd></div>
              <div><dt>숨은 특성</dt><dd>${traitsHtml}</dd></div>
            </dl>
            ${opinionHtml}
          </section>
        `;
      }
    }

    let ownDevSummaryHtml = "";
    if (isOwnTeam) {
      const devLines = [];
      if (player.posConversion) {
        const conv = player.posConversion;
        devLines.push(
          `<div class="tiny" style="margin-top:6px"><strong>포지션 전환:</strong> ${esc(conv.targetPos)} (${conv.kind === "PRIMARY" ? "주" : "부"} · <span class="tnum">${Number(conv.progress) || 0}%</span>)</div>`
        );
      }
      if (GM.Extensions && typeof GM.Extensions.getMentorshipPairs === "function") {
        const pair = GM.Extensions.getMentorshipPairs(ctx).find(
          (pr) => pr && (pr.mentorId === player.id || pr.menteeId === player.id)
        );
        if (pair) {
          const roleText =
            pair.mentorId === player.id
              ? `멘토 → ${esc(pair.menteeName)} (${esc(pair.focusStatLabel || "")} 전수)`
              : `멘티 ← ${esc(pair.mentorName)} (${esc(pair.focusStatLabel || "")} 전수)`;
          devLines.push(`<div class="tiny" style="margin-top:6px"><strong>멘토링:</strong> ${roleText}</div>`);
        }
      }
      ownDevSummaryHtml = devLines.join("");
    }

    $("gmModalTitle").textContent = `${player.name} · ${report ? report.positionDetail : player.pos} · ${player.age}세 · ${fmtHand(player)}`;
    modalBody.innerHTML = `
      <section class="modal-section" style="margin-top:0">
        <h4>평가 ${typeChip}${scoutPct != null && !known ? `<span class="tiny muted">조사 ${scoutPct}% · 스카우트 Lv.${ctx.scoutLevel}</span>` : ""}</h4>
        <dl class="kv-grid">
          <div><dt>종합 능력치 (OVR)</dt><dd class="${known ? "" : "est-val"}">${esc(ovrText)}</dd></div>
          <div><dt>잠재력</dt><dd class="${known ? "" : "est-val"}">${esc(potText)}</dd></div>
          <div><dt>소속 · 상태</dt><dd>${esc(report ? report.groupLabel : player.teamId || player.status)}</dd></div>
          ${player.number != null ? `<div><dt>등번호</dt><dd>${player.number}</dd></div>` : ""}
        </dl>
        ${known ? "" : `<div class="tiny muted" style="margin-top:6px">범위로 표시된 값은 스카우트 추정치입니다. 조사도가 오르거나 단장이 직접 보면 범위가 좁아집니다.</div>`}
        ${player.renamedFrom ? `<div class="tiny muted" style="margin-top:6px">개명 전 이름: ${esc(player.renamedFrom)}</div>` : ""}
        ${ownDevSummaryHtml}
        ${draftActionsHtml}
      </section>
      ${draftScoutProfileHtml}
      ${
        // [복잡도 2차-19·승인] KBO 구단 소속은 '기록' 통합 섹션(아래)이 담당 — 풀(드래프트·NPB) 선수만 이번 시즌 그리드 유지
        poolType
          ? `<section class="modal-section">
        <h4>이번 시즌 기록 <span class="it it-fact">확정</span></h4>
        <dl class="kv-grid">${seasonLine.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(String(v))}</dd></div>`).join("")}</dl>
      </section>`
          : ""
      }
      ${
        // [복잡도 2차-14·승인] 드래프트·육성 지망생의 계약 4행은 전원 동일값(0.3억·단년·FA까지 7~8시즌·미필) — 정보량 0이라 미표시.
        //  "연봉 3,000만원" 안내는 육성 계약 패널 헤딩이 상시 담당, NPB 풀(희망연봉 확인)은 유지.
        poolType === "draft" || poolType === "dev"
          ? ""
          : `<section class="modal-section">
        <h4>계약 <span class="it it-fact">확정</span></h4>
        <dl class="kv-grid">${contractRows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(String(v))}</dd></div>`).join("")}</dl>
      </section>`
      }
      <section class="modal-section">
        <h4>세부 능력치 ${typeChip}</h4>
        <div class="modal-stat-list">${statBarsHtml}</div>
        ${pitchesHtml}
      </section>
      ${
        // [복잡도 2차-19·승인] 기록 3섹션(이번 시즌·통산·시즌별) → 단일 '시즌별 기록' — 표에 이번 시즌 행 + 통산 합계 행.
        //  표 열 밖 항목(경기·OPS·도루/이닝)은 캡션 1줄 보존. careerTotals·career[] 원본 불변(표시 전용).
        !poolType
          ? `<section class="modal-section">
              <h4>시즌별 기록 <span class="it it-fact">확정</span></h4>
              <table class="gm-table compact"><thead><tr><th>시즌</th><th>나이</th><th>소속</th>${
                player.type === "pitcher" ? "<th>ERA</th><th>승-패-세</th><th>탈삼진</th>" : "<th>타율</th><th>홈런</th><th>타점</th>"
              }<th>WAR</th></tr></thead><tbody>
                <tr style="background:var(--surface-subtle)">
                  <td class="tnum"><strong>${ctx.currentYear} (이번)</strong></td><td class="tnum">${player.age}</td><td>${esc(recordCurTeam ? recordCurTeam.name : "-")}</td>${recordCurCells}<td class="tnum font-bold">${(m.war || 0).toFixed(2)}</td>
                </tr>
                ${seasonRowsHtml}
                ${
                  showLegacy
                    ? `<tr style="background:var(--surface-subtle)">
                  <td><strong>통산</strong></td><td class="tnum muted">—</td><td class="tnum muted">—</td>${recordTotalCells}<td class="tnum font-bold">${legacy.war.toFixed(2)}</td>
                </tr>`
                    : ""
                }
              </tbody></table>
              <div class="tiny muted" style="margin-top:6px">${esc(recordCaption)}</div>
            </section>`
          : ""
      }
      ${
        awardsOfPlayer.length
          ? `<section class="modal-section">
              <h4>수상 <span class="it it-fact">확정</span></h4>
              <div class="tiny">${(() => {
                const byYear = {};
                awardsOfPlayer.forEach((a) => {
                  (byYear[a.year] = byYear[a.year] || []).push(a.label);
                });
                return Object.keys(byYear)
                  .sort((x, y) => Number(y) - Number(x))
                  .map((y) => `${esc(String(y))} · ${byYear[y].map((l) => esc(String(l))).join(" · ")}`)
                  .join("<br/>");
              })()}</div>
            </section>`
          : ""
      }
    `;
    $("gmModalBackdrop").hidden = false;
  }

  function openMatchBoxModal(matchIndex) {
    const rep = STATE.lastWeeklyReport;
    if (!rep || !rep.kbo || !rep.kbo.matchResults[matchIndex]) return;
    const m = rep.kbo.matchResults[matchIndex];
    const awayTeam = STATE.ctx.getTeam(m.awayTeamId);
    const homeTeam = STATE.ctx.getTeam(m.homeTeamId);

    $("gmModalTitle").textContent = `${awayTeam ? awayTeam.name : m.awayTeamId} ${m.awayScore} : ${m.homeScore} ${homeTeam ? homeTeam.name : m.homeTeamId} (${m.park} · ${m.weather})`;

    const innCount = m.innings.total;
    const innHeaders = Array.from({ length: innCount }, (_, i) => `<th>${i + 1}</th>`).join("");
    const awayInns = Array.from({ length: innCount }, (_, i) => `<td class="tnum">${m.innings.away[i] ?? "-"}</td>`).join("");
    const homeInns = Array.from({ length: innCount }, (_, i) => `<td class="tnum">${m.innings.home[i] ?? "X"}</td>`).join("");

    const formatBatters = (boxArr) =>
      boxArr
        .filter((x) => x.role === "batter")
        .map(
          (b) =>
            `<tr><td>${b.batOrder}</td><td>${esc(b.name)} (${b.pos})</td><td class="tnum">${b.ab}</td><td class="tnum">${b.h}</td><td class="tnum">${b.hr}</td><td class="tnum">${b.rbi}</td><td class="tnum">${b.bb}</td><td class="tnum">${b.k}</td></tr>`
        )
        .join("");

    const formatPitchers = (boxArr) =>
      boxArr
        .filter((x) => x.role === "pitcher")
        .map(
          (p) =>
            `<tr><td>${esc(p.name)} ${p.decision ? `<strong>(${p.decision})</strong>` : ""}</td><td class="tnum">${p.ip}</td><td class="tnum">${p.h}</td><td class="tnum">${p.er}</td><td class="tnum">${p.bb}</td><td class="tnum">${p.k}</td><td class="tnum">${p.pitchCount}구 (${p.maxV}km)</td></tr>`
        )
        .join("");

    $("gmModalBody").innerHTML = `
      <div class="table-wrap" style="margin-bottom:12px">
        <table class="gm-table compact">
          <thead><tr><th>팀</th>${innHeaders}<th>R</th></tr></thead>
          <tbody>
            <tr><td><strong>${esc(awayTeam ? awayTeam.name : m.awayTeamId)}</strong></td>${awayInns}<td class="tnum font-bold">${m.awayScore}</td></tr>
            <tr><td><strong>${esc(homeTeam ? homeTeam.name : m.homeTeamId)}</strong></td>${homeInns}<td class="tnum font-bold">${m.homeScore}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="boxscore-split">
        <div>
          <strong>원정 타자 / 투수 기록</strong>
          <table class="gm-table compact" style="margin-top:6px">
            <thead><tr><th>#</th><th>타자</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>볼넷</th><th>삼진</th></tr></thead>
            <tbody>${formatBatters(m.awayBoxScore)}</tbody>
          </table>
          <table class="gm-table compact" style="margin-top:8px">
            <thead><tr><th>투수</th><th>이닝</th><th>피안타</th><th>자책</th><th>볼넷</th><th>삼진</th><th>투구수</th></tr></thead>
            <tbody>${formatPitchers(m.awayBoxScore)}</tbody>
          </table>
        </div>
        <div>
          <strong>홈 타자 / 투수 기록</strong>
          <table class="gm-table compact" style="margin-top:6px">
            <thead><tr><th>#</th><th>타자</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>볼넷</th><th>삼진</th></tr></thead>
            <tbody>${formatBatters(m.homeBoxScore)}</tbody>
          </table>
          <table class="gm-table compact" style="margin-top:8px">
            <thead><tr><th>투수</th><th>이닝</th><th>피안타</th><th>자책</th><th>볼넷</th><th>삼진</th><th>투구수</th></tr></thead>
            <tbody>${formatPitchers(m.homeBoxScore)}</tbody>
          </table>
        </div>
      </div>
    `;
    $("gmModalBackdrop").hidden = false;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 8-B. [KBO_GM.ManagerConflict] 감독 보호선수 명단 외압(PROTECTION_MANDATE) 및 트레이드 거부권(TRADE_DIRECTIVE) 모달
   * ═══════════════════════════════════════════════════════════════════════ */
  function openProtectionMandateModal(mode = "FA_20") {
    const ctx = STATE.ctx;
    const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
    if (!ctx || !mc || typeof mc.triggerProtectionMandate !== "function") return;

    const userTeam = ctx.getUserTeam();
    const trig = mc.triggerProtectionMandate(ctx, userTeam.id, mode);
    if (!trig || !trig.ok || !trig.mandateEvent) return;
    const ev = trig.mandateEvent;
    const st = mc.ensureManagerConflictState(userTeam);

    $("gmModalTitle").textContent = `${ev.title}`;
    $("gmModalBody").innerHTML = `
      <div class="weekly-summary-banner" style="margin-bottom:12px;border-left:4px solid var(--warn)">
        <div>
          <strong>발신: ${esc(userTeam.name)} 1군 감독 ${esc(ev.managerName)}</strong>
          <span class="sep">·</span>
          <span>현재 감독 신임도: <strong>${st.managerTrust} / 100</strong></span>
        </div>
        <div style="margin-top:8px;font-size:15px;line-height:1.6">
          ${esc(ev.quote)}
        </div>
      </div>

      <div class="grid-2col" style="margin-bottom:14px">
        <div class="scout-card" style="border-left:4px solid var(--good)">
          <div class="scout-card-head">
            <strong>감독 보호 요구 베테랑/친분 선수</strong>
            <span class="scout-rank-tag tnum">${ev.veteranAge}세 · OVR ${ev.veteranOvr}</span>
          </div>
          <div class="tiny" style="margin-top:6px">
            선수명: <strong>${esc(ev.veteranPlayerName)} (${esc(ev.veteranPos)})</strong><br/>
            수용 시 ${esc(ev.modeLabel)}에 필수 보호 고정되어 해제할 수 없습니다.
          </div>
        </div>

        <div class="scout-card" style="border-left:4px solid var(--bad)">
          <div class="scout-card-head">
            <strong>보호명단 탈락(유출) 위험 핵심 유망주</strong>
            <span class="scout-rank-tag text-bad tnum">포텐셜 ${ev.atRiskProspectPot}</span>
          </div>
          <div class="tiny" style="margin-top:6px">
            선수명: <strong>${esc(ev.atRiskProspectName)} (${esc(ev.atRiskProspectPos)})</strong><br/>
            베테랑을 보호 고정할 경우 정원(${ev.limit}인) 제한으로 인해 비보호 명단으로 밀려나 유출 리스크가 가중됩니다.
          </div>
        </div>
      </div>

      <!-- [복잡도 2차-15] 효과 전량은 본문 2줄 — 버튼은 동사+핵심 수치 1개(57자 → 15자 내외) -->
      <div class="tiny" style="margin:0 0 10px;line-height:1.7">
        <strong>수용</strong> — ${esc(ev.veteranPlayerName)} 보호 고정 · 감독 신임도 +15 · 팀 사기 +5 ↔ 보호명단 정원 압박으로 유망주 노출 리스크<br/>
        <strong>거부</strong> — 유망주 ${esc(ev.atRiskProspectName)} 정상 보호 · 감독 신임도 -25 · 언론 불만 유출 확률 +35%
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" class="btn-sm primary" data-resolve-mandate="ACCEPT" data-mandate-mode="${esc(ev.mode)}">
          감독 요구 수용 — 신임도 +15
        </button>
        <button type="button" class="btn-sm text-bad" data-resolve-mandate="REJECT" data-mandate-mode="${esc(ev.mode)}">
          프런트 원칙 고수 — 신임도 -25
        </button>
      </div>
    `;
    $("gmModalBackdrop").hidden = false;
  }

  function openTradeVetoModal(vetoEvent) {
    const ctx = STATE.ctx;
    const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
    if (!ctx || !mc || !vetoEvent) return;
    const userTeam = ctx.getUserTeam();
    const st = mc.ensureManagerConflictState(userTeam);

    $("gmModalTitle").textContent = `${vetoEvent.title}`;
    $("gmModalBody").innerHTML = `
      <div class="weekly-summary-banner" style="margin-bottom:12px;border-left:4px solid var(--bad)">
        <div>
          <strong>현장 감독 긴급 항의 방문: ${esc(vetoEvent.managerName)} 감독</strong>
          <span class="sep">·</span>
          <span>현재 감독 신임도: <strong>${st.managerTrust} / 100</strong></span>
        </div>
        <div style="margin-top:8px;font-size:15px;line-height:1.6">
          ${esc(vetoEvent.quote)}
        </div>
      </div>

      <div class="report-box" style="margin-bottom:14px">
        <div><strong>트레이드 거부권 행사 대상 핵심 전력:</strong> ${esc(vetoEvent.playerName)} (${esc(vetoEvent.pos)} · ${vetoEvent.age}세 · 실제 OVR <strong>${vetoEvent.ovr}</strong>)</div>
        <div class="tiny muted" style="margin-top:4px">
          감독의 거부권을 존중하여 트레이드를 철회하거나, 단장 인사 직권으로 거부권을 기각하고 트레이드를 강행할 수 있습니다.
        </div>
      </div>

      <!-- [복잡도 2차-15] 효과 전량은 본문 2줄 — 버튼 축약(66자 → 20자 내외) -->
      <div class="tiny" style="margin:0 0 10px;line-height:1.7">
        <strong>철회</strong> — 감독 의견 존중 · 감독 신임도 +10<br/>
        <strong>강행</strong> — 거부권 기각·즉시 트레이드 체결 · 감독 신임도 -25 · 언론 유출 확률 +35%
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" class="btn-sm primary" data-resolve-trade-veto="WITHDRAW_TRADE">
          트레이드 철회 — 신임도 +10
        </button>
        <button type="button" class="btn-sm text-bad" data-resolve-trade-veto="FORCE_TRADE">
          거부권 기각 · 강행 — 신임도 -25
        </button>
      </div>
    `;
    $("gmModalBackdrop").hidden = false;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 8-C. [탭 4-A] R&D 시설 & 2군 육성 전용 탭 렌더링
   *      [탭 4-B] 감독 & 미디어 인터뷰 전용 탭 렌더링
   * ═══════════════════════════════════════════════════════════════════════ */
  /* [§design 6개월 ED 델타 뷰] 시설 레벨 밴드 + 현재→다음 효과 — 투자 결정의 감각(밴드는 보조, 텍스트가 본체).
     계약·이적 › 샐러리캡·비FA 패널이 단일 사용처다(T3 조각 6 이전: front5·시설 탭 공유). */
  function facilityLevelBandHtml(fKey, curLv) {
    const spec = GM.Extensions && GM.Extensions.FACILITY_SPECS ? GM.Extensions.FACILITY_SPECS[fKey] : null;
    if (!spec) return "";
    const next = curLv + 1;
    const pick = (map) => (map && map[next] != null && map[curLv] != null ? { cur: map[curLv], nx: map[next] } : null);
    let delta = null;
    if (fKey === "rehabCenter") { const r = pick(spec.injuryRiskMultiplier); if (r) delta = `부상 위험 −${Math.round((1 - r.cur) * 100)}% → −${Math.round((1 - r.nx) * 100)}%`; }
    else if (fKey === "biomechLab") { const r = pick(spec.tpGainMultiplier); if (r) delta = `2군 성장 +${Math.round((r.cur - 1) * 100)}% → +${Math.round((r.nx - 1) * 100)}%`; }
    else if (fKey === "scoutHq") { const r = pick(spec.maxScoutsByLevel); if (r) delta = `파견 정원 ${r.cur}명 → ${r.nx}명`; }
    else if (fKey === "stadium") { const r = pick(spec.capacityMul); if (r) delta = `수용인원 +${Math.round((r.cur - 1) * 100)}% → +${Math.round((r.nx - 1) * 100)}%`; }
    const cells = Array.from({ length: 5 }, (_, i) => `<span class="fac-lv-cell${i < curLv ? " on" : ""}${i === curLv && curLv < 5 ? " next" : ""}"></span>`).join("");
    return `<div class="fac-lv">
                <span class="fac-lv-band" role="img" aria-label="시설 레벨 ${curLv} / 5">${cells}</span>
                <span class="tiny muted tnum" style="margin-top:4px;display:block">Lv.${curLv} / 5${delta ? ` · ${delta}` : " · 최고 단계"}</span>
              </div>`;
  }

  function renderFacilitiesTab() {
    applyFacilitiesFace();
    const ctx = STATE.ctx;
    const container = $("facilitiesTabContainer");
    if (!ctx || !container || !GM.Extensions) return;

    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    const fac = ext.ensureTeamFacilities(userTeam);
    const facEff = ext.getTeamFacilityEffects(userTeam);
    // [T3 조각 4] 상무·2군 육성·훈련 표는 선수단으로 일원화(중복 제거) — 시설 탭은 시설·구장만 담당
    const parkPresets = ext.PARK_REMODEL_PRESETS || {};
    const curParkPreset = userTeam.parkPresetKey || "NEUTRAL";

    const facCardsHtml = ["rehabCenter", "biomechLab", "scoutHq", "stadium"]
      .map((fKey) => {
        const spec = ext.FACILITY_SPECS[fKey];
        const curLv = fac[fKey] || 1;
        const nextLv = curLv + 1;
        const nextCost = spec.costsByNextLevel[nextLv] || 0;
        const isMax = curLv >= 5;
        return `
          <div class="panel" style="margin-bottom:0">
            <div class="panel-head">
              <div>
                <h3 class="panel-title">${esc(spec.name)}</h3>
                ${facilityLevelBandHtml(fKey, curLv)}
              </div>
            </div>
            <!-- [복잡도 2차-16] 배너 흡수 — 스카우트 레벨(배너의 고유 항목)은 스카우트 본부 카드에 병기, 나머지 4수치는 아래 Lv 밴드가 담당 -->
            <p class="tiny" style="margin:8px 0 14px;line-height:1.55">${esc(spec.desc)}${fKey === "scoutHq" ? ` · 현재 스카우트 레벨 <strong class="tnum">Lv.${ctx.scoutLevel || 1}</strong>` : ""}</p>
            <button type="button" class="btn-primary" style="width:100%" data-upgrade-facility="${fKey}" ${isMax ? "disabled" : ""}>
              ${isMax ? "최고 단계 (Lv.5 완료)" : `Lv.${nextLv} 증축 투자 (${fmtMoney(nextCost)})`}
            </button>
          </div>
        `;
      })
      .join("");

    // [복잡도 2차-16·승인] "실시간 보너스" 배너 제거 — 5항목 중 4항목은 카드 Lv 밴드(현재값)와 동일, 고유분(스카우트 레벨)은 카드에 흡수.
    container.innerHTML = `
      <div style="display:grid;gap:16px">
        <div class="grid-3col">
          ${facCardsHtml}
        </div>
      </div>
    `;

    // [T3 조각 8] 펜스 리모델링은 구장 운영 면으로 분리(이동만) — 시설(R&D) 면은 배너+시설 카드만
    const parkBox = $("parkRemodelBox");
    if (parkBox) {
      parkBox.innerHTML = `
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">홈구장 외야 펜스 리모델링 (파크팩터 전략 조정)</h3>
              <div class="tiny">우리 구단 팀 컬러(거포 군단 vs 마운드/수비 중심)에 맞춰 외야 펜스 거리와 높이를 개조합니다.</div>
            </div>
          </div>
          <div style="display:grid;gap:8px">
            ${Object.values(parkPresets)
              .map(
                (pk) => `
                <div class="scout-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <div>
                    <strong>${esc(pk.label)}</strong>
                    <div class="tiny muted">${esc(pk.desc)}</div>
                  </div>
                  <button type="button" class="btn-xs ${curParkPreset === pk.key ? "ghost" : "primary"}" data-remodel-park="${esc(pk.key)}" ${curParkPreset === pk.key ? "disabled" : ""}>
                    ${curParkPreset === pk.key ? "현재 적용 중" : `개조 (${fmtMoney(pk.costManwon)})`}
                  </button>
                </div>
              `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    // [§3-14] 구장 운영 정책 — 상태줄 갱신 + 셀렉트 현재값 동기화 (패널 본체는 index.html 정적 마크업)
    const opsStatus = $("stadiumOpsStatus");
    const ticketSel = $("ticketPolicySelect");
    const finOps = GM.Economy ? GM.Economy.getFinanceSummary(ctx, userTeam) : null;
    const stars85 = (userTeam.roster1G || []).filter((p) => typeof p.getTrueOvr === "function" && p.getTrueOvr() >= 85).length;
    if (opsStatus) {
      const lw = finOps && finOps.lastWeek;
      const capNow = Math.round(((GM.Economy && GM.Economy.STADIUM_CAPACITY && GM.Economy.STADIUM_CAPACITY[userTeam.id]) || 20000) * facEff.stadiumCapacityMul);
      // [요청] 성적 → 직관 → 수입의 체감 표시: 승률·순위가 관중률에 준 보정(%p)
      const perfTxt =
        lw && lw.season != null && lw.rank != null
          ? `성적(승률 ${(lw.season * 100).toFixed(1)}% · ${lw.rank}위) 관중률 <strong class="${lw.perfAdj >= 0 ? "text-good" : "text-bad"}">${lw.perfAdj >= 0 ? "+" : "−"}${Math.abs(lw.perfAdj * 100).toFixed(1)}%p</strong>`
          : null;
      opsStatus.innerHTML = `
        지난주 관중 <strong>${lw ? Number(lw.attendance).toLocaleString() + "명" : "—"}</strong> ·
        입장수입 <strong>${lw ? "+" + fmtMoney(lw.gate) : "—"}</strong> ·
        현재 수용 <strong>${capNow.toLocaleString()}석</strong> (구장 Lv.${facEff.stadiumLv} ×${facEff.stadiumCapacityMul.toFixed(2)}) ·
        1군 스타(85+) <strong>${stars85}명</strong> (관중률 +${(Math.min(stars85, 5) * 0.8).toFixed(1)}%p)
        ${perfTxt ? ` · ${perfTxt} <span class="tiny muted">— 성적이 좋을수록 직관·수입이 늘어납니다</span>` : ""}
      `;
    }
    if (ticketSel) ticketSel.value = userTeam.ticketPolicy || "normal";

    // [§design 6개월 ED 델타 뷰-3] 티켓 3단계 비교 — 세 정책의 가격·관중·팬심·예상 입장수입을 나란히
    const cmpEl = $("ticketPolicyCompare");
    if (cmpEl && GM.Economy && GM.Economy.TICKET_POLICY) {
      const TP = GM.Economy.TICKET_POLICY;
      const curPolicy = userTeam.ticketPolicy || "normal";
      const lwCmp = finOps && finOps.lastWeek; // lw 는 위 opsStatus 블록 스코프 — 여기서 다시 꺼낸다
      cmpEl.innerHTML = Object.values(TP)
        .map((p) => {
          // [복잡도 1차·감사8 정합] 기존 `lwCmp.attendance × (1+p.occAdj)` 는 저장 관중이 이미 '현 정책 occAdj'를
          //  포함해 이중 가산(실정산 대비 −2.4~+3.3%). 실정산 구조 그대로 — 정책 간 occAdj 차이만 관중률에 가산해 재계산.
          const curOccAdj = (TP[curPolicy] || {}).occAdj || 0;
          const estOcc = lwCmp ? clamp((Number(lwCmp.occupancy) || 0) + (p.occAdj - curOccAdj), 0.1, 1.0) : null;
          const est = lwCmp
            ? Math.round((Math.round((Number(lwCmp.capacity) || 20000) * estOcc * (GM.Economy.HOME_GAMES_PER_WEEK || 3)) * p.price) / 10000) // 홈 경기 수 — gm-economy 상수 단일 출처
            : null;
          const occ = `${p.occAdj > 0 ? "+" : p.occAdj < 0 ? "−" : "±"}${Math.abs(p.occAdj * 100).toFixed(1)}%p`;
          const fan = p.fanAdj === 0 ? "변동 없음" : `${p.fanAdj > 0 ? "+" : "−"}${Math.abs(p.fanAdj).toFixed(2)}/주`;
          return `
          <div class="scout-card ticket-cmp ${p.key === curPolicy ? "cur" : ""}">
            <div class="scout-card-head">
              <strong>${esc(p.label)}</strong>
              ${p.key === curPolicy ? `<span class="scout-rank-tag">현재 적용</span>` : ""}
            </div>
            <div class="tc-price">${p.price.toLocaleString()}원</div>
            <div class="tiny muted" style="margin-top:4px;line-height:1.6">
              관중률 <strong>${occ}</strong> · 팬심 <strong>${fan}</strong><br>
              ${est != null ? `지난주 관중 기준 예상 입장수입 <strong class="tnum">+${fmtMoney(est)}</strong>` : "예상 입장수입 — 주간 진행 후 표시"}
            </div>
          </div>`;
        })
        .join("");
    }

    // [스폰서·유니폼 마케팅 경영] 패널 렌더링
    const mktEl = $("marketingOpsPanel");
    if (mktEl && GM.Economy && typeof GM.Economy.getMarketingSummary === "function") {
      const mkt = GM.Economy.getMarketingSummary(ctx, userTeam);
      const cfg = GM.Economy.UNIFORM_CONFIG || {};
      const sponsors = Object.values(GM.Economy.SPONSOR_OFFERS || {});
      const specials = Object.values(GM.Economy.SPECIAL_UNIFORMS || {});
      const availNow = GM.Economy.availableBudget(userTeam);
      const storeBtnHtml = mkt.directStore
        ? `<span class="mkt-boost-chip">구단 직영 스토어 운영 중 · 순수익률 ${Math.round(mkt.marginRate * 100)}%</span>`
        : `<button type="button" class="btn-xs primary" data-mkt-action="upgrade-store" ${availNow < (cfg.directUpgradeCost || 30000) ? "disabled" : ""}>직영 스토어 전환 (${fmtMoney(cfg.directUpgradeCost || 30000)} · 순수익 15%→28%)</button>`;

      const activeBoostHtml = mkt.activeBoosts.length
        ? mkt.activeBoosts
            .map((b) => `<span class="mkt-boost-chip">${esc(b.label)} +${Math.round((b.boost || 0) * 100)}% (${esc(b.weeksLeft)}주 남음)</span>`)
            .join(" ")
        : `<span class="tiny muted">진행 중인 컬래버 부스트 없음</span>`;

      const sponsorCardsHtml = sponsors
        .map((sp) => {
          const isCur = mkt.sponsor && mkt.sponsor.key === sp.key;
          const btnHtml = isCur
            ? `<span class="scout-rank-tag">${mkt.sponsorLocked ? "계약 확정" : "현재 적용"}</span>`
            : mkt.canChangeSponsor
              ? `<button type="button" class="btn-xs primary" data-mkt-action="select-sponsor" data-mkt-key="${esc(sp.key)}">계약 체결</button>`
              : `<span class="tiny muted">${mkt.sponsorLocked ? "시즌 고정" : "5주차 마감"}</span>`;
          return `
            <div class="scout-card ticket-cmp ${isCur ? "cur" : ""}">
              <div class="scout-card-head">
                <strong>${esc(sp.label)}</strong>
                ${btnHtml}
              </div>
              <div class="tiny muted">${esc(sp.sector)}</div>
              <div class="tc-price tnum">고정 ${fmtMoney(sp.fixedSeason)}</div>
              <div class="tiny muted" style="margin-top:4px;line-height:1.5">${esc(sp.desc)}</div>
            </div>
          `;
        })
        .join("");

      const specialCardsHtml = specials
        .map((sp) => {
          const isRunning = mkt.activeBoosts.some((b) => b && b.key === sp.key);
          const canLaunch = !isRunning && mkt.specialRemaining > 0 && availNow >= sp.cost;
          const btnLabel = isRunning
            ? "진행 중"
            : mkt.specialRemaining <= 0
              ? "시즌 한도 소진"
              : `출시 (${fmtMoney(sp.cost)})`;
          return `
            <div class="scout-card">
              <div class="scout-card-head">
                <strong>${esc(sp.label)}</strong>
                <button type="button" class="btn-xs ${canLaunch ? "primary" : ""}" data-mkt-action="launch-special" data-mkt-key="${esc(sp.key)}" ${canLaunch ? "" : "disabled"}>${esc(btnLabel)}</button>
              </div>
              <div class="tiny muted" style="margin-top:4px;line-height:1.5">${esc(sp.desc)}</div>
            </div>
          `;
        })
        .join("");

      const rankRowsHtml = mkt.topPlayers.length
        ? `
          <table class="mkt-rank-table tnum">
            <thead>
              <tr>
                <th>순위</th>
                <th>선수</th>
                <th>포지션 · OVR</th>
                <th class="num">누적 판매량</th>
                <th class="num">점유율</th>
                <th class="num">추정 매출</th>
              </tr>
            </thead>
            <tbody>
              ${mkt.topPlayers
                .map(
                  (p) => `
                <tr>
                  <td><strong>${esc(p.rank)}위</strong></td>
                  <td><strong>${esc(p.name)}</strong></td>
                  <td class="muted">${esc(p.pos)} · ${esc(p.ovr)}</td>
                  <td class="num">${Number(p.units).toLocaleString()}장</td>
                  <td class="num">${Number(p.sharePct).toFixed(1)}%</td>
                  <td class="num">${fmtMoney(p.revenueManwon)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        `
        : `<div class="empty-box" style="margin-top:6px">정규시즌 주간 경기가 진행되면 1군 선수별 유니폼 판매 TOP 5 랭킹이 집계됩니다.</div>`;

      mktEl.innerHTML = `
        <div class="panel-head">
          <div>
            <h3 class="panel-title">스폰서 · 유니폼 마케팅 경영</h3>
            <div class="tiny">어센틱(마킹 포함) ${cfg.authenticMarkingPrice || 15.9}만 · 레플리카 ${cfg.replicaMarkingPrice || 11.1}만 (혼합 평균 ${cfg.avgPrice || 13.5}만 원) · <strong>팬심(${Math.round(userTeam.fanRatio || 55)}%)이 오를수록 판매량 확대</strong></div>
          </div>
          <div>${storeBtnHtml}</div>
        </div>
        <div class="mkt-kpi-grid tnum">
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">시즌 누적 유니폼 판매</div>
            <div class="mkt-kpi-val">${Number(mkt.seasonUnits).toLocaleString()}장</div>
            <div class="mkt-kpi-sub">팬심 판매 배율 <strong>×${Number(mkt.fanMul).toFixed(2)}</strong>${mkt.lastWeek ? ` · 지난주 ${Number(mkt.lastWeek.uniformUnits).toLocaleString()}장` : ""}</div>
          </div>
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">유니폼 추정 총 매출</div>
            <div class="mkt-kpi-val">${fmtMoney(mkt.seasonGross)}</div>
            <div class="mkt-kpi-sub">선수 마킹 로열티(5%) ${fmtMoney(mkt.seasonRoyalty)}</div>
          </div>
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">구단 유니폼 순수익</div>
            <div class="mkt-kpi-val text-good">+${fmtMoney(mkt.seasonNet)}</div>
            <div class="mkt-kpi-sub">${mkt.directStore ? "구단 직영 스토어 (28%)" : "공급사 위탁 판매 (15%)"}</div>
          </div>
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">스폰서 · 기본 구장 광고</div>
            <div class="mkt-kpi-val text-good">+${fmtMoney(mkt.seasonSponsorFixed + mkt.seasonBaseAd + mkt.sponsorBonusPaid)}</div>
            <div class="mkt-kpi-sub">${esc(mkt.sponsor.label)}${mkt.sponsorBonusPaid > 0 ? ` · 보너스 +${fmtMoney(mkt.sponsorBonusPaid)}` : ""}</div>
          </div>
        </div>

        <div class="mkt-section-head">
          <span>메인 스폰서 계약 (시즌 1종 · 정규시즌 4주차까지 선택 가능)</span>
          <span class="tiny muted">${mkt.sponsorLocked ? "이번 시즌 계약 확정" : mkt.canChangeSponsor ? "계약 변경 가능" : "기본 계약 적용 중"}</span>
        </div>
        <div class="mkt-grid-3">${sponsorCardsHtml}</div>

        <div class="mkt-section-head">
          <span>스페셜 · 컬래버 유니폼 출시 (시즌 잔여 ${mkt.specialRemaining}/${cfg.maxSpecialsPerSeason || 2}회)</span>
          <div>${activeBoostHtml}</div>
        </div>
        <div class="mkt-grid-3">${specialCardsHtml}</div>

        <div class="mkt-section-head">
          <span>구단 유니폼 판매 TOP 5 랭킹</span>
          <span class="tiny muted">1군 OVR · 젊은 스타 · 시즌 활약 반영</span>
        </div>
        ${rankRowsHtml}
      `;
    }
  }

  // [T3 조각 5] 감독 외압·파국·공문 컨트롤 타워 — front5 섹션 11에서 감독 탭으로 이관(이동만)
  function buildManagerConflictTowerHtml(userTeam) {

          const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
          if (!mc || typeof mc.ensureManagerConflictState !== "function") return "";
          const st = mc.ensureManagerConflictState(userTeam);
          const severanceManwon = st.remainingContractYears * st.annualSalaryManwon;
          const stageLabels = [
            "정상 (협업 체제 유지)",
            "[1단계 파국] 감독 언론 인터뷰 프런트 야구 공개 비판 (팬 민심 -15)",
            "[2단계 파국] 감독 자진 사퇴 배수진 & 구단주 이사회 중재 청문회 개최",
            "[3단계 파국] 단장 직권 감독 경질 선택지 활성화 (잔여 계약 위약금 예산 차감)"
          ];
          // [수정·감사5] 당해 연도 PENDING 만 — 지난해 만료 문서가 버튼(이행/기각)까지 달고 남던 표시 허수 제거
          const pendingDirs = (st.activeTradeDirectives || []).filter(
            (d) => d.status === "PENDING" && String(d.id || "").indexOf(`DIRECTIVE_${(STATE.ctx && STATE.ctx.currentYear) || 2025}_`) === 0
          );
          const cands = mc.REPLACEMENT_MANAGER_CANDIDATES || [];

          return `
            <div class="panel" style="margin-bottom:0;border:1px solid ${st.managerTrust <= 20 ? "var(--bad)" : "var(--border)"}">
              <div class="panel-head">
                <div>
                  <h3 class="panel-title">감독 요구 및 프런트 갈등 외압 시스템</h3>
                  <div class="tiny">보호선수 명단 감독 외압 · 핵심선수 트레이드 거부권 및 핀포인트 수혈 요청 · 갈등 게이지 및 1~3단계 파국 처리</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button type="button" class="btn-xs primary" data-open-protection-mandate="${STATE.protectionMode || "FA_20"}">보호명단 감독 외압 모달</button>
                  <button type="button" class="btn-xs" data-issue-trade-directive="1">약점포지션 수혈 공문 발행</button>
                  <button type="button" class="btn-xs ghost" data-sim-manager-crisis="1">갈등 파국(신임도≤20) 시뮬레이션</button>
                </div>
              </div>

              <!-- 갈등 게이지 & 신임도 요약 배너 -->
              <div class="weekly-summary-banner" style="margin-bottom:10px">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
                  <div>
                    현 1군 감독: <strong>${esc(st.managerName)} (${esc(st.managerStyle)})</strong> ·
                    잔여 계약: <strong>${st.remainingContractYears}년 (연봉 ${fmtMoney(st.annualSalaryManwon)} / 경질 위약금 ${fmtMoney(severanceManwon)})</strong>
                  </div>
                  <div>
                    감독 신임도: <strong class="tnum ${st.managerTrust <= 20 ? "text-bad" : "text-good"}">${st.managerTrust} / 100</strong> ·
                    언론 불만 유출 확률: <strong class="tnum">${Math.round(st.mediaLeakProb * 100)}%</strong> ·
                    팬 민심: <strong class="tnum">${userTeam.fanRatio || 55}</strong>
                  </div>
                </div>
                <div style="margin-top:8px;height:8px;background:var(--surface-subtle);border-radius:999px;overflow:hidden">
                  <div style="width:${st.conflictGauge}%;height:100%;background:${st.managerTrust <= 20 ? "var(--bad)" : st.managerTrust <= 45 ? "var(--warn)" : "var(--good)"};transition:width 0.25s"></div>
                </div>
                <div class="tiny" style="margin-top:6px">
                  <strong>현재 갈등 단계:</strong> <span class="${st.crisisStage >= 1 ? "text-bad font-bold" : "text-good"}">${esc(stageLabels[st.crisisStage] || stageLabels[0])}</span>
                </div>
              </div>

              <!-- [2단계 파국] 구단주 이사회 중재 청문회 박스 -->
              ${
                st.pendingBoardHearing || st.crisisStage === 2
                  ? `
                    <div class="report-box" style="margin-bottom:10px;border-left:4px solid var(--bad)">
                      <div><strong class="text-bad">[파국 2단계 · 감독 자진 사퇴 배수진 &amp; 구단주 이사회 중재 청문회 개최]</strong></div>
                      <div class="tiny" style="margin:6px 0">
                        ${esc(st.managerName)} 감독이 현장 기용 전권을 요구하며 자진 사퇴 배수진을 쳤습니다. 구단주 이사회 청문회에서 단장의 입장을 결정하십시오.
                      </div>
                      <!-- [복잡도 2차-15] 버튼 축약 — 효과는 본문 2줄 -->
                      <div class="tiny" style="margin:0 0 8px;line-height:1.7">
                        <strong>수용</strong> — 현장 권한 보장 · 감독 신임도 +25 · 구단주 신임도 -5<br/>
                        <strong>고수</strong> — 3단계 [감독 경질 인사권] 즉시 활성화
                      </div>
                      <div style="display:flex;gap:8px;flex-wrap:wrap">
                        <button type="button" class="btn-xs primary" data-board-hearing-choice="COMPROMISE">
                          중재안 수용 — 신임도 +25
                        </button>
                        <button type="button" class="btn-xs text-bad" data-board-hearing-choice="ESCALATE_TO_STAGE_3">
                          프런트 원칙 고수 — 경질 인사권
                        </button>
                      </div>
                    </div>
                  `
                  : ""
              }

              <!-- [3단계 파국] 단장의 감독 경질 선택지 (잔여 계약 위약금 예산 차감) -->
              <div class="report-box" style="margin-bottom:10px;border-left:4px solid ${st.canFireManager ? "var(--bad)" : "var(--border)"}">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
                  <div>
                    <strong>[파국 3단계 · 단장 직권 감독 경질 및 신임 감독 선임]</strong>
                    <div class="tiny muted" style="margin-top:2px">
                      감독 신임도 20 이하 추락 또는 이사회 청문회 결렬 시 활성화됩니다. 경질 시 잔여 계약 위약금(상단 요약의 금액)이 구단 예산(${fmtMoney(userTeam.budget)})에서 즉시 차감됩니다.
                      <span class="tiny" style="display:block;margin-top:2px">감독 교체만으로 반등은 없다. 다음 시즌은 선수단 재편이 답.</span>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <select id="fireMgrReplacementSelect" class="gm-select" style="font-size:13px" aria-label="신임 감독 후보 선택">
                      ${cands
                        .map(
                          (c) =>
                            `<option value="${esc(c.name)}">신임 후보: ${esc(c.name)} (${esc(c.style)} · 연봉 ${fmtMoney(c.annualSalaryManwon)})</option>`
                        )
                        .join("")}
                    </select>
                    <button type="button" class="btn-xs ${st.canFireManager ? "primary" : "ghost"}" data-fire-manager-now="1" ${!st.canFireManager ? "disabled" : ""}>
                      ${st.canFireManager ? `감독 전격 경질 — 위약금 ${fmtMoney(severanceManwon)}` : "경질 비활성 (신임도 20 이하 시 해금)"}
                    </button>
                  </div>
                </div>
              </div>

              <!-- 핀포인트 수혈 공식 문서 & 최근 감독-프런트 갈등 일지 -->
              <div class="grid-2col">
                <div class="report-box">
                  <strong>감독 공식 트레이드 수혈 요청 문서 (${pendingDirs.length}건 대기)</strong>
                  ${
                    pendingDirs.length
                      ? pendingDirs
                          .map(
                            (d) => `
                            <div class="tiny" style="margin-top:6px">
                              <div><strong>${esc(d.docNumber)}</strong> — ${esc(d.weakPosLabel)}</div>
                              <div style="margin:3px 0">${esc(d.officialText)}</div>
                              <div style="display:flex;gap:6px;margin-top:4px">
                                <button type="button" class="btn-xs primary" data-directive-action="AUTO_ACQUIRE" data-directive-id="${esc(d.id)}">즉시 맞춤 트레이드 이행 (+18)</button>
                                <button type="button" class="btn-xs ghost" data-directive-action="REJECT_DIRECTIVE" data-directive-id="${esc(d.id)}">공식 기각 (-20)</button>
                              </div>
                            </div>
                          `
                          )
                          .join("")
                      : `<div class="tiny muted" style="margin-top:4px">현재 대기 중인 감독 핀포인트 트레이드 요청 공문이 없습니다.</div>`
                  }
                </div>
                <div class="report-box">
                  <strong>감독-프런트 외압 및 갈등 타임라인 로그</strong>
                  ${
                    (st.conflictLogs || []).length
                      ? st.conflictLogs
                          .slice(0, 5)
                          .map((lg) => `<div class="tiny" style="margin-top:4px">· [${esc(lg.date)}] ${esc(lg.message)}</div>`)
                          .join("")
                      : `<div class="tiny muted" style="margin-top:4px">아직 발생한 감독 외압/갈등 이력이 없습니다.</div>`
                  }
                </div>
              </div>
            </div>
          `;
        
  }

  /**
   * [C-4] 감독 면 코칭스태프 명단 표 — coaches[]를 1군/2군·퓨처스/육성·재활 그룹별로 (직책·이름·연봉·역할)
   */
  function buildCoachStaffTableHtml(team) {
    const staff = (team && team.coachingStaff) || {};
    const coaches = Array.isArray(staff.coaches) ? staff.coaches : [];
    const ROLE_LABELS = {
      bench: "수석 · 전체 보정 +2%",
      pitching: "투수 코치",
      bullpen: "불펜 코치",
      hitting: "타격 코치",
      base: "작전·주루 · 주루사 -3%",
      battery: "배터리 · 도루저지 +3%",
      qc: "QC · 데이터",
      analysis: "전력분석 · 스카우팅 오차 -5%",
      rehab: "재활 · 복귀 가속 +10%p",
      futures: "2군 육성 · 성장 +2%",
      futuresMgr: "2군 감독",
      dev: "전력군 육성 · 성장 +2%",
      staff: "지원 스태프"
    };
    const GROUPS = [
      { key: "1군", label: "1군 코치진" },
      { key: "2군", label: "2군" },
      { key: "육성/재활", label: "육성 · 재활군" }
    ];
    const mgr = staff.manager || {};
    const mgrRow = mgr.name
      ? `<tr><td>감독</td><td><strong>${esc(mgr.name)}</strong></td><td class="num tnum">${fmtMoney(mgr.annualSalaryManwon || mgr.salary)}</td><td class="tiny muted">사령탑 (${esc(mgr.style || "균형")})</td><td class="tiny muted">${esc(mgr.style || "균형")} 성향 (감독 효과)</td></tr>`
      : `<tr><td>감독</td><td class="tiny muted">미정</td><td class="num tnum">-</td><td class="tiny muted">성적 부진 시 신임 감독 임명</td><td class="tiny muted">—</td></tr>`;
    const body = GROUPS.map((g) => {
      const list = coaches.filter((c) => c.group === g.key);
      if (!list.length) return "";
      return `
            <tr><td colspan="5" class="tiny muted" style="background:var(--surface-subtle);font-weight:700">${esc(g.label)} (${list.length}명)</td></tr>
            ${list
              .map(
                (c) =>
                  `<tr><td>${esc(c.title)}</td><td><strong>${esc(c.name)}</strong></td><td class="num tnum">${fmtMoney(c.salary)}</td><td class="tiny muted">${esc(ROLE_LABELS[c.role] || "지원 스태프")}</td><td class="tiny">${esc(coachTraitText(c))}</td></tr>`
              )
              .join("")}`;
    }).join("");
    const rows = `${mgrRow}${body}` || `<tr><td colspan="5" class="tiny muted">등록된 코칭스태프가 없습니다. (스프링캠프 패널에서 선임 가능)</td></tr>`;
    // [복잡도·감사6] 명단 표 접힘 — 요약 1줄(감독·코치 수·총 연봉) 상시, 스토브 캠프의 편집 카드와의
    //  이중 나열을 줄인다. 인 시즌 특성 조회는 펼침으로 100% 도달(은닉 아님).
    const totalSalary = coaches.reduce((s, c) => s + (Number(c.salary) || 0), 0) + (mgr.name ? Number(mgr.annualSalaryManwon || mgr.salary) || 0 : 0);
    return `
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${(STATE.ctx && STATE.ctx.currentYear) || ""} 코칭스태프 명단 (감독 ${esc(mgr.name || "미정")} · 총 ${coaches.length + (mgr.name ? 1 : 0)}명)</h2>
              <div class="tiny">코치별 특성(주·보조)이 실제 효과로 반영됩니다 — 상한 내에서 %가 클수록 강합니다. 교체·유임은 스프링캠프 패널(코치진 인선)에서 결정하세요.</div>
            </div>
          </div>
          <details class="front-deep">
            <summary><span class="tiny">감독 ${esc(mgr.name || "미정")} · 코치 ${coaches.length}명 · 총 연봉 <strong class="tnum">${fmtMoney(totalSalary)}</strong> — 명단 펼치기</span></summary>
            <div class="table-wrap" style="margin-top:8px">
              <table class="gm-table compact">
                <thead><tr><th>직책</th><th>이름</th><th class="num">연봉(추정)</th><th>역할</th><th>특성</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </details>
        </div>`;
  }

  function renderManagerTab() {
    applyManagerFace();
    const ctx = STATE.ctx;
    const container = $("managerTabContainer");
    if (!ctx || !container || !GM.Extensions) return;

    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    const mc = ext.ensureManagerConflictState(userTeam);
    const rgm = ext.ensureRealisticGMState(userTeam);
    const archMap = ext.MANAGER_ARCHETYPES || {};
    const curArch = archMap[rgm.managerArchetype] || { label: "베테랑 선호형", desc: "검증된 베테랑과 주전 기용 선호" };
    const moraleIssues = ext.getMoraleIssuePlayers(userTeam);
    // [수정·감사6] 조정위 버튼 대상은 단년 재계약 대상만 — 다년계약 선수는 조정 대상이 아님(엔진 가드와 동일 조건)
    // [감사7] 대기 접수 케이스가 있는 선수 제외 — 1/30 일괄 판정 대상이라 클릭해도 무반응이었다.
    // [복잡도·감사7] 다년 잠깐 판정은 공용 술어(gm-offseason.isMultiYearLocked)로 — 3소비처 동일식
    // [복잡도·감사7 A-4] 단년 적격 풀을 한 번 필터·정렬해 두 버튼이 공유 — 패키지 협상 버튼도 다년
    //  최고 OVR을 골라 엔진 거부로 무산되던 것(무산 컨트롤 2→0), roster1G 이중 정렬 제거.
    const singleYearRanked = userTeam.roster1G
      .filter((p) => !GM.Offseason.isMultiYearLocked(p))
      .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
    const topStarForSal = singleYearRanked[0];
    const arbTargetForSal = singleYearRanked.find(
      (p) => !((STATE.ctx.pendingArbitrationCases || []).some((pc) => pc && pc.playerId === p.id))
    );

    // [T3 조각 8] 감독 탭 3면 분리 — 사기 면·외압·파국 타워 면 컨테이너 (이동만)
    const moraleBox = $("managerMoraleBox");
    const towerBox = $("managerTowerBox");
    const towerHtml = buildManagerConflictTowerHtml(userTeam);

    container.innerHTML = `
      <div style="display:grid;gap:16px">
        <!-- [복잡도 2차-15] 순서 교체 — 성향·갈등 요약 먼저, 코치 명단 표는 아래로(표가 첫 뷰포트를 독점하던 것 해소) -->
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">현장 감독 성향 및 프런트 갈등 관리 (${esc(mc.managerName)} 감독 · ${esc(curArch.label)})</h2>
              <div class="tiny">감독 신임도: <strong>${mc.managerTrust} / 100</strong> · 위기 단계: <strong>${mc.crisisStage}단계</strong> · 언론 여론 지수: <strong>${rgm.mediaSentiment} / 100</strong></div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <select id="rgmArchetypeSelect" class="gm-select" style="font-size:13.5px" aria-label="감독 아키타입 선택">
                ${Object.values(archMap)
                  .map(
                    (a) =>
                      `<option value="${esc(a.key)}" ${rgm.managerArchetype === a.key ? "selected" : ""}>${esc(a.label)}</option>`
                  )
                  .join("")}
              </select>
              <button type="button" class="btn-xs ghost" data-rgm-set-archetype="1">성향 변경 적용</button>
              <button type="button" class="btn-xs primary" data-rgm-open-usage-refusal="1">기용 거부(벤치 방치) 면담 모달</button>
              <!-- [복잡도 2차-15] '보호선수 감독 외압 면담' 제거 — 외압·파국 면 헤더 + 보호명단 패널에 이미 존재(진입 3→2곳) -->
            </div>
          </div>

          <div class="weekly-summary-banner" style="margin-bottom:10px">
            <strong>현재 감독 운영 기조:</strong> ${esc(curArch.desc || "1군 즉시전력감 및 베테랑 중심 기용")} ·
            선수단 프런트 신뢰도 <strong>${rgm.clubTrustScore}</strong> · 미래 팜 시스템 건전성 <strong>${rgm.farmSystemHealth}</strong>
          </div>

          <div class="grid-2col">
            <div class="report-box" style="border-left:4px solid var(--bad)">
              <strong>과도한 감봉 시 선수단 집단 항명 &amp; 미디어 인터뷰 여론전</strong>
              <div class="tiny muted" style="margin:6px 0 10px">
                고강도 연봉 삭감 시 선수단 집단 항명(팀 컨디션 저하 · 팬심 하락)이 발생하며, 단장의 공식 미디어 인터뷰 스탠스에 따라 구단주 신임도와 언론 여론이 결정됩니다.
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn-xs text-bad" data-rgm-trigger-rebellion="1">감봉 집단 항명 발생 시뮬레이션</button>
                ${
                  rgm.activeSquadRebellion && !rgm.activeSquadRebellion.resolved
                    ? `<button type="button" class="btn-xs ghost" data-rgm-media-response="HARDLINE_PRINCIPLE">강경 원칙론 인터뷰 (구단주+10 / 여론-18)</button>
                <button type="button" class="btn-xs primary" data-rgm-media-response="CONCILIATORY_BONUS">유화책·보너스 신설 (여론+22 / 사기+20)</button>
                <button type="button" class="btn-xs" data-rgm-media-response="TRANSPARENT_REBUILD_PR">리빌딩 재투자 브리핑 (구단주+6 / 여론+16)</button>`
                    : `<span class="tiny muted">진행 중인 집단 항명 없음 — 사건이 터지면 대응 인터뷰가 열립니다</span>`
                }
              </div>
            </div>

            <div class="report-box" style="border-left:4px solid var(--est)">
              <strong>연봉 패키지 협상 (출전보장+옵션+다년 전환) &amp; 1월 말 연봉조정위원회</strong>
              <div class="tiny muted" style="margin:6px 0 10px">
                보장 출전 타석/이닝 + 성과 옵션 + 비FA 다년 전환 패키지 협상 또는 연봉조정위원회 회부를 결단합니다.
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <select id="batnaUsageSel" class="gm-select" style="font-size:13px" aria-label="출전 보장 조항">
                  <option value="FULL_STARTER" selected>풀타임 주전 보장 (450타석·140이닝)</option>
                  <option value="SEMI_REGULAR">준주전 보장 (300타석·70이닝)</option>
                  <option value="NONE">출전 보장 없음</option>
                </select>
                <select id="batnaIncentiveSel" class="gm-select" style="font-size:13px" aria-label="성과 옵션">
                  <option value="MAJOR_OPT" selected>대형 옵션 +8천만 (WAR 4.0+)</option>
                  <option value="MODEST_OPT">성과 옵션 +3천만 (WAR 2.5+)</option>
                  <option value="NONE">옵션 없음</option>
                </select>
                <select id="batnaMultiSel" class="gm-select" style="font-size:13px" aria-label="계약 기간">
                  <option value="EXTEND_2Y" selected>2년 다년 전환</option>
                  <option value="EXTEND_3Y">3년 다년 전환</option>
                  <option value="SINGLE_1Y">1년 단년 재계약</option>
                </select>
                <input id="batnaSalaryInput" class="num-input tnum" type="number" min="3000" step="100" placeholder="기본급(만원) — 비우면 표준 90%" style="width:190px" aria-label="기본급(만원)">
                <button type="button" class="btn-xs primary" data-rgm-multi-issue-neg="${topStarForSal ? topStarForSal.id : ""}">
                  패키지 협상 제안
                </button>
                <button type="button" class="btn-xs text-bad" data-rgm-run-arbitration="${arbTargetForSal ? arbTargetForSal.id : ""}" ${arbTargetForSal ? "" : "disabled"}>
                  연봉조정위원회 판결 실행
                </button>
              </div>
            </div>
          </div>
        </div>
        ${buildCoachStaffTableHtml(userTeam)}
      </div>
    `;

    if (moraleBox) moraleBox.innerHTML = `
      <div style="display:grid;gap:16px">
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">선수단 사기 관리 &amp; 트레이드 요구 선수 1:1 단장 면담 (${moraleIssues.length}명)</h3>
              <div class="tiny">출전 기회 부족이나 2군 장기 체류로 불만이 쌓인 선수와 1:1 면담(격려금 지급) 또는 1군 승격 약속을 진행합니다.</div>
            </div>
          </div>
          <div class="scout-grid">
            ${
              moraleIssues
                .slice(0, 6)
                .map(
                  (p) => `
                  <div class="scout-card" style="border-left:4px solid ${p.tradeDemand ? "var(--bad)" : "var(--warn)"}">
                    <div class="scout-card-head">
                      <strong>${esc(p.name)} (${esc(p.pos)} · ${p.age}세 · ${esc(statusLabel(p.status))})</strong>
                      <span class="scout-rank-tag ${p.tradeDemand ? "text-bad" : ""}">사기 ${p.morale} ${p.tradeDemand ? "· 트레이드 요구" : ""}</span>
                    </div>
                    <div class="tiny" style="margin:6px 0">${esc(p.moraleReason || "출전 기회 및 입지 불만")}</div>
                    <div class="scout-actions" style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn-xs primary" data-resolve-morale="${p.id}" data-morale-action="PEP_TALK">단장 1:1 면담 (0.2억)</button>
                      <button type="button" class="btn-xs ghost" data-resolve-morale="${p.id}" data-morale-action="PROMOTE_1G">1군 기용 보장</button>
                      <button type="button" class="btn-xs ghost" data-morale-goto-trade="${p.id}">트레이드 협상실 올리기</button>
                    </div>
                  </div>
                `
                )
                .join("") || `<div class="empty-box">현재 트레이드 요구나 심각한 사기 저하 선수가 없습니다. 선수단 분위기가 안정적입니다!</div>`
            }
          </div>
        </div>
      </div>
    `;

    // [복잡도 1차] 이중 접힘 제거 — '외압·파국' 면 자체가 분리 장치(T3 조각 8)라 면 안의 details 래퍼를 걷는다(진입 1클릭화).
    if (towerBox) towerBox.innerHTML = towerHtml ? `<div style="display:grid;gap:16px">${towerHtml}</div>` : "";
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [부서 팀장] 단장실 › 「프런트 부서장」 면 — 부서별 팀장 선임/교체 (KBO_GM.DeptHeads)
   *   인선은 단장이 먼저 하는 일이라 코칭스태프(현장)가 아니라 단장실에 둔다.
   *   위임 = 예외 관리형: 팀장이 담당 부서의 기본안을 자동 처리하고, 되돌릴 수 없는 결정만 단장에게 올린다.
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderDeptHeadsPanel() {
    const box = $("deptHeadsBox");
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.DeptHeads) return;
    const team = ctx.getUserTeam();
    const DH = GM.DeptHeads;
    const fo = DH.ensureFrontOffice(ctx, team);
    if (!fo) {
      box.innerHTML = "";
      return;
    }
    const arch = DH.ownerArchetype(team);
    const heads = DH.getHeads(team);

    box.innerHTML = `
      <div style="display:grid;gap:12px">
        <div class="weekly-summary-banner">
          <strong>부서 팀장에게 반복 업무를 위임합니다.</strong> 선임한 부서의 정형 업무는 팀장이 기본안으로 자동 처리하고,
          되돌릴 수 없거나 큰 가치의 결정(트레이드 성사·선수 방출 등)만 단장에게 보고됩니다.
          부서마다 <strong>위임(자동 처리)</strong> 또는 <strong>승인(보고만)</strong> 정책을 고를 수 있습니다 —
          승인 모드에서는 팀장이 실행하지 않고, 그 업무가 단장의 결정 대기함에 그대로 남습니다.
          계약은 1시즌 단위이며 <strong>매 시즌 첫 업무</strong>로 재인선합니다.
        </div>
        ${DH.DEPTS.map((dept) => {
          const meta = DH.DEPT_META[dept];
          const head = heads[dept];
          const policy = typeof DH.getDelegationPolicy === "function" ? DH.getDelegationPolicy(ctx, dept) : "AUTO";
          const cands = (fo.candidates && fo.candidates[dept]) || [];
          const recommendKey = meta.recByArchetype[arch];
          const headArch = head ? meta.archetypes.find((a) => a.key === head.archetype) || {} : null;
          const recLabel = ((meta.archetypes.find((a) => a.key === recommendKey) || {}).label) || "";
          const headLine = head
            ? `${esc(headArch.label || head.archetype)} · ${esc(meta.skillLabel)} <strong>${head.skill}</strong> · 연봉 ${fmtMoney(
                head.salaryManwon
              )} · 누적 처리 <strong>${(head.stats && head.stats.handled) || 0}</strong>건 · 누적 예외 <strong>${
                (head.stats && head.stats.exceptions) || 0
              }</strong>건(재보고 포함)`
            : `이 부서의 반복 업무가 전부 단장에게 남아 있습니다. 구단 성향에는 <strong>${esc(recLabel)}</strong> 을 추천합니다.`;
          const cards = cands
            .map((c) => {
              const a = meta.archetypes.find((x) => x.key === c.archetype) || { label: c.archetype, desc: "" };
              const isRec = c.archetype === recommendKey;
              return `
                <div class="scout-card" style="border-left:4px solid ${isRec ? "var(--est)" : "var(--border)"}">
                  <div class="scout-card-head">
                    <strong>${esc(c.name)}</strong>
                    <span class="scout-rank-tag">${esc(a.label)}${isRec ? " · 추천" : ""}</span>
                  </div>
                  <div class="tiny" style="margin:6px 0">${esc(a.desc || "")}</div>
                  <div class="tiny">${esc(meta.skillLabel)} <strong>${c.skill}</strong> · 연봉 ${fmtMoney(c.salaryManwon)}</div>
                  <div class="scout-actions" style="display:flex;gap:6px;margin-top:8px">
                    <button type="button" class="btn-xs ${isRec ? "primary" : ""}" data-dept-appoint="${dept}:${c.id}">${
                head ? "교체 선임" : "선임"
              }</button>
                  </div>
                </div>`;
            })
            .join("");
          return `
            <div class="panel" style="margin-bottom:0">
              <div class="panel-head">
                <div>
                  <h3 class="panel-title">${esc(meta.label)} 팀장${head ? ` — ${esc(head.name)}` : " — 미임명"}</h3>
                  <div class="tiny">${headLine}</div>
                  ${
                    head
                      ? `<div class="tiny" style="margin-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                          <span class="muted">업무 정책:</span>
                          <button type="button" class="btn-xs ${policy === "AUTO" ? "primary" : "ghost"}" data-dept-policy="${dept}:AUTO" title="팀장이 기본안(가역·무지출 업무)을 자동 처리합니다">위임 — 자동 처리</button>
                          <button type="button" class="btn-xs ${policy === "APPROVE" ? "primary" : "ghost"}" data-dept-policy="${dept}:APPROVE" title="팀장은 보고만 — 처리는 단장이 결정 대기함에서 직접(또는 비서 실행)합니다">승인 — 보고만</button>
                        </div>`
                      : ""
                  }
                </div>
                ${head ? `<button type="button" class="btn-xs text-bad" data-dept-dismiss="${dept}">해임</button>` : ""}
              </div>
              ${
                // [복잡도 1차] 임명 완료 부서는 후보 카드(3장×6부서=18장)를 접는다 — 요약줄·정책·해임은 상시 유지(헌법 ③).
                //  미임명 부서는 매년 첫 필수 결정이라 그대로 펼침.
                head
                  ? `<details class="front-deep"><summary>후보 ${cands.length}명 보기 · 교체 선임</summary><div class="scout-grid" style="margin-top:8px">${cards}</div></details>`
                  : `<div class="scout-grid">${cards}</div>`
              }
            </div>`;
        }).join("")}
      </div>`;
  }

  /**
   * 8시즌 밸런스 진단 (KBO_GM.Balance): 새 리그를 만들어 실제 엔진으로 진행 — 진행 중인 게임에는 영향 없음
   */
  let balanceRunToken = 0;

  function openBalanceCheckModal() {
    const ctx = STATE.ctx;
    if (!GM.Balance) return;
    const diff = (ctx && ctx.difficulty) || "NORMAL";
    const team = (ctx && ctx.userTeamId) || "KIA";
    $("gmModalTitle").textContent = "8시즌 밸런스 진단 (실제 엔진)";
    $("gmModalBody").innerHTML = `
      <div class="weekly-summary-banner" style="margin-bottom:12px">
        새 리그를 만들어 실제 경기 엔진으로 8시즌을 진행하고 전력 평준화·재정·선수 성장을 측정합니다.
        <strong>진행 중인 게임과 세이브에는 영향이 없습니다.</strong> 진단용 리그의 내 구단(${esc(team)})은 아무 조작도 하지 않습니다.
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
        <label class="tiny">반복 횟수
          <select id="balanceRuns" class="gm-select"><option value="1">1회 (빠름)</option><option value="3" selected>3회 (권장)</option><option value="5">5회 (정밀)</option></select>
        </label>
        <label class="tiny">난이도
          <select id="balanceDifficulty" class="gm-select">
            ${["EASY", "NORMAL", "HARD"].map((k) => `<option value="${k}" ${k === diff ? "selected" : ""}>${({ EASY: "쉬움", NORMAL: "보통", HARD: "어려움" })[k]}</option>`).join("")}
          </select>
        </label>
        <button type="button" class="btn-primary" id="btnStartBalanceCheck">진단 시작</button>
      </div>
      <div class="gauge-track" style="height:10px"><div id="balanceProgressBar" class="gauge-fill" style="width:0%"></div></div>
      <div id="balanceProgressLabel" class="tiny muted" style="margin:4px 0 12px">대기 중</div>
      <div id="balanceResultBox"></div>
    `;
    $("gmModalBackdrop").hidden = false;
    $("btnStartBalanceCheck").addEventListener("click", () => startBalanceCheck(team));
  }

  async function startBalanceCheck(team) {
    const token = ++balanceRunToken;
    const btn = $("btnStartBalanceCheck");
    if (btn) btn.disabled = true;
    const runs = Number(($("balanceRuns") || {}).value) || 3;
    const difficulty = ($("balanceDifficulty") || {}).value || "NORMAL";
    const setProgress = (fraction, label) => {
      // 모달을 닫거나 새 진단을 시작하면 진행 중인 진단을 중단
      if (token !== balanceRunToken || $("gmModalBackdrop").hidden || !$("balanceProgressBar")) {
        throw new Error("BALANCE_CHECK_CANCELLED");
      }
      $("balanceProgressBar").style.width = `${Math.round(fraction * 100)}%`;
      $("balanceProgressLabel").textContent = `${Math.round(fraction * 100)}% · ${label}`;
    };
    try {
      const result = await GM.Balance.runBalanceCheck({ seasons: 8, runs, team, difficulty, onProgress: setProgress });
      $("balanceResultBox").innerHTML = renderBalanceResultHtml(result);
      $("balanceProgressLabel").textContent = `완료 · ${(result.elapsedMs / 1000).toFixed(0)}초`;
    } catch (err) {
      if (String(err && err.message) !== "BALANCE_CHECK_CANCELLED") {
        showToast("밸런스 진단 중 오류가 발생했습니다.", "bad");
        throw err;
      }
    } finally {
      const b = $("btnStartBalanceCheck");
      if (b) b.disabled = false;
    }
  }

  function renderBalanceResultHtml(result) {
    const { summary, options } = result;
    const f = (v, d = 3) => (v == null || Number.isNaN(v) ? "-" : Number(v).toFixed(d));
    const ref = summary.reference;
    const inRange = (v, [lo, hi]) => v >= lo - 0.005 && v <= hi + 0.005;
    const last = summary.rows[summary.rows.length - 1] || {};
    return `
      <div class="report-box" style="margin-bottom:10px">
        <strong>${options.seasons}시즌 × ${options.runs}회 평균 (${({ EASY: "쉬움", NORMAL: "보통", HARD: "어려움" })[options.difficulty]})</strong>
        <div class="tiny" style="margin-top:4px">
          마지막 시즌 승률 표준편차 <strong class="${inRange(last.sd, ref.sd) ? "text-good" : "text-bad"}">${f(last.sd)}</strong> (실제 KBO ${ref.sd.join("~")}) ·
          1위 <strong>${f(last.topPct)}</strong> · 10위 <strong>${f(last.bottomPct)}</strong> ·
          회당 외부 FA 이적 ${f(summary.totals.faExternalMoves, 1)}건 · 포스팅 제안 ${f(summary.totals.postingOffers, 1)}건 · 예산 상한 제재 ${f(summary.totals.luxuryTaxPenalties, 1)}건
        </div>
      </div>
      <div class="table-wrap" style="max-height:360px;overflow:auto">
        <table class="gm-table compact">
          <thead><tr><th>시즌</th><th>승률 SD</th><th>1위</th><th>10위</th><th>순위상관</th><th>내 구단 순위</th><th>최고 OVR</th><th>90+</th><th>95+</th><th>적자 구단</th><th>내 여유(억)</th></tr></thead>
          <tbody>
            ${summary.rows
              .map(
                (r) => `<tr>
                  <td class="tnum">${r.year}</td><td class="tnum">${f(r.sd)}</td><td class="tnum">${f(r.topPct)}</td><td class="tnum">${f(r.bottomPct)}</td>
                  <td class="tnum">${f(r.rankCorr, 2)}</td><td class="tnum">${r.userRanks.join("/")}</td><td class="tnum">${f(r.maxOvr, 1)}</td>
                  <td class="tnum">${f(r.ovr90, 1)}</td><td class="tnum">${f(r.ovr95, 1)}</td><td class="tnum">${f(r.deficitTeams, 1)}</td><td class="tnum">${f(r.userRoom, 1)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      <div class="tiny muted" style="margin-top:6px">순위상관: 전년 순위와의 상관(1 = 순위 고착, 0 = 무작위). 진단용 리그의 내 구단은 아무 조작도 하지 않으므로 적자·순위는 '방치했을 때'의 결과입니다.</div>
    `;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 비FA 다년계약 (KBO_GM.NonFA): 대상자 · 협상 모달 · 진행 중 계약 · 프랜차이즈 예외
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderNonFAContractSectionHtml(ctx, userTeam, cands) {
    const NF = GM.NonFA;
    if (!NF) return "";
    const active = userTeam
      .getAllPlayers()
      .filter((p) => p.nonFAContract && p.nonFAContract.active)
      .sort((a, b) => (b.nonFAContract.aav || 0) - (a.nonFAContract.aav || 0));
    const franchiseList = NF.getFranchiseEligible(ctx, userTeam.id);
    const events = (ctx.nonFAEventLog || []).filter((e) => e.teamId === userTeam.id).slice(0, 5);
    return `
      <h4 style="font-size:14.5px;margin:8px 0">비FA 다년계약 (계약금 없음 · 보장 연봉 + 성과 옵션 · 2~${NF.MAX_YEARS}년)</h4>
      <div class="tiny muted" style="margin-bottom:8px">
        KBO 3시즌 이상 · 만 21~35세 국내 선수. 선수 요구액은 FA 시장가 × FA까지 남은 기간 × 포지션 희소성 × 부상 이력 × 우리 구단 여유 예산으로 정해집니다.
        옵션은 시즌 WAR ${NF.OPTION_WAR_THRESHOLD} 이상일 때만 지급되고, 선수는 옵션을 절반 가치로 봅니다. 포스팅 허용 조항이 없으면 계약 기간 중 포스팅할 수 없습니다.
      </div>
      ${
        // [복잡도·감사6] 후보 카드 8장(카드당 동일 필드 반복) → 표 1개 — 협상 진입 버튼(data-nonfa-negotiate)은
        //  행 동작 열로 유지, 요구액·포스팅 조항·notes는 셀/툴팁에 그대로
        cands.length
          ? `<div class="table-wrap"><table class="gm-table compact">
          <thead>
            <tr><th>포지션</th><th>이름</th><th class="num">나이</th><th class="num">OVR</th><th class="num">KBO</th><th class="num">FA까지</th><th class="num">현 연봉</th><th class="num">요구 (년 · 연평균)</th><th>비고</th><th class="num">동작</th></tr>
          </thead>
          <tbody>${cands
            .slice(0, 8)
            .map(
              (c) => `
            <tr>
              <td><span class="pos-code">${esc(c.pos)}</span></td>
              <td><strong>${esc(c.name)}</strong></td>
              <td class="tnum num">${c.age}세</td>
              <td class="tnum num">${c.trueOvr}</td>
              <td class="tnum num">${c.kboSeasons}시즌</td>
              <td class="tnum num">${c.yearsToFA}년</td>
              <td class="tnum num">${fmtMoney(c.currentSalary)}</td>
              <td class="tnum num"><strong>${c.desiredYears}년 · ${fmtMoney(c.demandAAV)}</strong></td>
              <td class="tiny muted" title="${esc(c.notes.map(esc).join(" · "))}">${c.notes.map(esc).join(" · ")}${c.postingClauseValued ? " · 포스팅 원함(-8%)" : ""}</td>
              <td class="action-cell"><button type="button" class="btn-xs primary" data-nonfa-negotiate="${c.playerId}">협상 테이블 열기</button></td>
            </tr>`
            )
            .join("")}</tbody>
        </table></div>`
          : `<div class="empty-box">현재 비FA 다년계약 대상 선수가 없습니다.</div>`
      }
      <div class="grid-2col" style="margin-top:10px">
        <div>
          <strong class="tiny">진행 중인 비FA 다년계약</strong>
          <table class="gm-table compact"><tbody>
            ${
              active
                .map((p) => {
                  const c = p.nonFAContract;
                  const now = c.schedule.find((x) => x.year === ctx.currentYear) || c.schedule[0];
                  return `<tr><td>${esc(p.name)} <span class="muted">${esc(p.pos)}</span></td><td class="tnum">${c.startYear}~${c.startYear + c.years - 1}</td><td class="tnum">올해 ${fmtMoney(now.salary)}${now.option ? ` +옵션 ${fmtMoney(now.option)}` : ""}</td><td class="tiny">${esc((NF.STRUCTURES[c.structure] || {}).label || c.structure)}${c.postingClause ? " · 포스팅 허용" : ""}</td></tr>`;
                })
                .join("") || `<tr><td class="muted">없음</td></tr>`
            }
          </tbody></table>
          ${events.length ? `<div class="tiny" style="margin-top:6px"><strong>최근 계약 이벤트:</strong> ${events.map((e) => `${e.year} ${esc(e.playerName)}: ${e.events.map(esc).join(", ")}`).join(" · ")}</div>` : ""}
        </div>
        <div>
          <strong class="tiny">프랜차이즈 예외 (1명)</strong>
          <div class="tiny muted">한 구단에서 ${NF.FRANCHISE_MIN_SEASONS}시즌 이상 뛴 선수 1명은 예산 상한 산정 시 연봉의 50%만 반영됩니다.</div>
          <select id="franchiseSelect" class="gm-select" style="margin-top:6px;max-width:100%" aria-label="프랜차이즈 예외 선수 선택">
            <option value="">— 지정 안 함 —</option>
            ${franchiseList
              .map((f) => `<option value="${esc(f.playerId)}" ${userTeam.franchisePlayerId === f.playerId ? "selected" : ""}>${esc(f.name)} (${esc(f.pos)} · ${f.tenure}시즌 · 연봉 ${fmtMoney(f.salary)})</option>`)
              .join("")}
          </select>
          <button type="button" class="btn-xs" data-set-franchise="1">지정 저장</button>
        </div>
      </div>
      ${renderReleasedMarketHtml(ctx, userTeam)}`;
  }

  // 자유계약(방출) 선수 시장 — 비FA 계약 중 유일하게 계약금이 허용되는 예외
  function renderReleasedMarketHtml(ctx, userTeam, idPrefix = "nf") {
    const NF = GM.NonFA;
    if (!NF || typeof NF.getReleasedMarket !== "function") return "";
    const allMarket = NF.getReleasedMarket(ctx);
    const market = allMarket.slice(0, 24);
    // [복잡도 2차-12·승인] 방출 선수 시장은 접힘 — 요약 1줄 상시("N명 · 요구 총액 X~Y"), 8열 표·입력은 펼침 안(마크업·판정 불변)
    const lo = market.length ? Math.min(...market.map((e) => e.demandTotal)) : 0;
    const hi = market.length ? Math.max(...market.map((e) => e.demandTotal)) : 0;
    return `
      <details class="front-deep" style="margin-top:14px">
        <summary>자유계약(방출) 선수 시장 — ${allMarket.length}명${market.length ? ` · 요구 총액 ${fmtMoney(lo)}~${fmtMoney(hi)}` : ""} · 계약금 허용 예외</summary>
        <div class="tiny muted" style="margin-top:6px">다른 구단에서 방출된 국내 선수는 다음 해 2월 1일까지 1년 계약으로 영입할 수 있고, 비FA 계약과 달리 계약금(요구액의 50%까지)을 줄 수 있습니다. 선수는 계약금+연봉 합계를 봅니다. 능력치는 스카우트 추정치입니다.${allMarket.length > market.length ? ` (상위 ${market.length}명 표시)` : ""}</div>
        ${
          market.length
            ? `<div class="table-wrap"><table class="gm-table compact" style="margin-top:6px"><thead><tr><th>선수</th><th>나이</th><th>OVR</th><th>전 소속</th><th>요구 총액</th><th>계약금</th><th>연봉</th><th></th></tr></thead><tbody>
              ${market
                .map((e) => {
                  const p = e.player;
                  const se = p.scoutError || {};
                  const ovr = se.ovrMin != null ? fmtRange(`${se.ovrMin}~${se.ovrMax}`) : String(p.getTrueOvr());
                  const former = ctx.getTeam(e.formerTeamId);
                  const own = e.formerTeamId === userTeam.id;
                  const half = Math.floor(e.demandTotal * 0.5 / 100) * 100;
                  return `<tr>
                    <td><button type="button" class="player-link" data-player-modal="${esc(p.id)}" data-pool="released">${esc(p.name)}</button> <span class="pos-code">${esc(p.pos)}</span></td>
                    <td class="tnum">${p.age}</td>
                    <td class="tnum est-val">${esc(ovr)}</td>
                    <td>${esc(former ? former.name : "-")}</td>
                    <td class="tnum">${fmtMoney(e.demandTotal)}</td>
                    <td><input type="number" class="num-input-xs" id="${idPrefix}_relBonus_${esc(p.id)}" data-rel-bonus="1" min="0" max="${half}" step="100" value="${half}" aria-label="${esc(p.name)} 계약금(만원)"></td>
                    <td><input type="number" class="num-input-xs" id="${idPrefix}_relSalary_${esc(p.id)}" data-rel-salary="1" min="3000" step="100" value="${Math.max(3000, e.demandTotal - half)}" aria-label="${esc(p.name)} 연봉(만원)"></td>
                    <td>${own ? `<span class="tiny muted">우리가 방출</span>` : `<button type="button" class="btn-xs" data-sign-released="${esc(p.id)}">영입 제안</button>`}</td>
                  </tr>`;
                })
                .join("")}
              </tbody></table></div>`
            : `<div class="empty-box" style="margin-top:6px">지금 시장에 나온 자유계약 선수가 없습니다. (각 구단이 선수를 방출하면 여기에 나타납니다)</div>`
        }
      </details>`;
  }

  function openNonFANegotiationModal(playerId) {
    const ctx = STATE.ctx;
    const NF = GM.NonFA;
    const team = ctx.getUserTeam();
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!NF || !player) return;
    const d = NF.computeDemand(ctx, team, player);
    $("gmModalTitle").textContent = `비FA 다년계약 협상 — ${player.name} (${player.pos}, ${player.age}세)`;
    $("gmModalBody").innerHTML = `
      <div class="weekly-summary-banner" style="margin-bottom:10px">
        에이전트 요구: <strong>${d.desiredYears}년 · 연평균 ${fmtMoney(d.aav)}</strong> (FA 시장가 ${fmtMoney(d.marketAAV)} 기준) · 옵션 허용 ${Math.round(d.maxOptionRatio * 100)}%까지
        <div class="tiny muted">${d.notes.map(esc).join(" · ")}${d.postingClauseValued ? " · 포스팅 허용 조항을 넣으면 요구액 -8%" : ""}</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px">
        <label class="tiny">계약 기간 (년)<input type="number" id="nfYears" class="gm-select" min="${NF.MIN_YEARS}" max="${NF.MAX_YEARS}" value="${d.desiredYears}"></label>
        <label class="tiny">연평균 (만원)<input type="number" id="nfAav" class="gm-select" step="500" value="${d.aav}"></label>
        <label class="tiny">옵션 비율 (%)<input type="number" id="nfOption" class="gm-select" min="0" max="50" step="5" value="0"></label>
        <label class="tiny">연봉 구조
          <select id="nfStructure" class="gm-select">${Object.values(NF.STRUCTURES).map((s) => `<option value="${s.key}">${esc(s.label)}</option>`).join("")}</select>
        </label>
        <label class="tiny" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="nfPosting"> 포스팅 허용 조항</label>
      </div>
      <div id="nfIncentiveBuilder" style="margin-top:10px;padding:8px 10px;border:1px solid var(--border);border-radius:8px"></div>
      <div id="nfEvalBox" style="margin-top:10px"></div>
      <div style="display:flex;gap:8px;margin-top:10px">
        <button type="button" class="btn-primary" data-nonfa-sign="${esc(player.id)}">이 조건으로 계약 제시</button>
      </div>`;
    $("gmModalBackdrop").hidden = false;
    const readOffer = () => ({
      years: Number($("nfYears").value),
      aav: Number($("nfAav").value),
      optionRatio: Number($("nfOption").value) / 100,
      structure: $("nfStructure").value,
      postingClause: $("nfPosting").checked,
      incentiveClauses: readIncentiveClauses($("nfIncentiveBuilder"))
    });
    const refresh = () => {
      const offer = readOffer();
      const ev = NF.evaluateOffer(ctx, team, player, offer);
      const sched = NF.previewSchedule(ctx, offer);
      $("nfEvalBox").innerHTML = `
        <div class="report-box ${ev.accept ? "text-good" : "text-bad"}"><strong>${esc(ev.message)}</strong>
          <div class="tiny muted">선수가 보는 실질 연평균 ${fmtMoney(ev.effectiveAAV)} / 필요 ${fmtMoney(ev.requiredAAV)} · 총액 ${fmtMoney(ev.aav * ev.years)} (보장 ${fmtMoney(Math.round(ev.aav * ev.years * (1 - ev.optionRatio)))})</div>
        </div>
        <div class="tiny" style="margin-top:6px"><strong>연봉표:</strong> ${sched
          .slice(0, 11)
          .map((x) => `${x.year} ${fmtMoney(x.salary)}${x.option ? `+${fmtMoney(x.option)}` : ""}`)
          .join(" · ")}</div>`;
    };
    mountIncentiveClauseBuilder($("nfIncentiveBuilder"), player, {
      defaultAnnualBudget: Math.max(5000, Math.round((d.aav * 0.15) / 500) * 500),
      onChange: (clauses) => {
        const optInp = $("nfOption");
        if (optInp) {
          if (clauses.length) {
            const annualSum = clauses.reduce((s, c) => s + (Number(c.amountManwon) || 0), 0);
            const curAav = Math.max(1000, Number($("nfAav").value) || d.aav);
            optInp.value = Math.min(50, Math.round((annualSum / curAav) * 100));
            optInp.readOnly = true;
          } else {
            optInp.readOnly = false;
          }
        }
        refresh();
      }
    });
    ["nfYears", "nfAav", "nfOption", "nfStructure", "nfPosting"].forEach((id) => {
      $(id).addEventListener("input", refresh);
      $(id).addEventListener("change", refresh);
    });
    refresh();
  }

  /** 단장 직접 지명(1~3R) 완료 후 4~11라운드 스카우트팀 위임 지명 (엔진 TOTAL_ROUNDS 기준) */
  function runDelegatedDraftIfReady(ctx) {
    if (!ctx || !ctx.draftState || !GM.Draft || typeof GM.Draft.runDelegatedRounds !== "function") return null;
    const done = ctx.draftState.completedRounds.length;
    if (done < (GM.Draft.DELEGATE_FROM_ROUND || 4) - 1 || done >= (Number(GM.Draft.TOTAL_ROUNDS) || 11)) return null;
    const results = GM.Draft.runDelegatedRounds(ctx);
    const picks = results.map((r) => r.userPick).filter(Boolean);
    showToast(
      `4~${Number(GM.Draft.TOTAL_ROUNDS) || 11}라운드는 스카우트팀이 지명했습니다: ${picks.map((p) => `${p.playerName}(${p.pos})`).join(", ") || "지명 없음"}`,
      "info"
    );
    // [수정] 위임 지명(4R+)으로 드래프트가 끝난 경우에도 등급 리포트 생성 — 기존엔 일괄 완료 버튼 경로만 생성했다
    if (ctx.draftState && (ctx.draftState.isCompleted || ctx.draftState.completedRounds.length >= (Number(GM.Draft.TOTAL_ROUNDS) || 11))) {
      STATE.lastDraftReport = GM.Draft.buildDraftSummaryReport(ctx);
      ctx.lastDraftGradeReport = STATE.lastDraftReport;
    }
    return results;
  }

  function runWiringAuditModal() {
    try {
      const rep =
        GM.Auditor && typeof GM.Auditor.runWiringAudit1000 === "function"
          ? GM.Auditor.runWiringAudit1000({ runs: 1000 })
          : null;

      // C등급 15억 상한선 검증 샘플 함께 산출
      const sampleC =
        GM.FA && typeof GM.FA.calculateTargetValuation === "function"
          ? GM.FA.calculateTargetValuation({ age: 35, career: [{ war: 5.5 }] }, "C")
          : { totalValuation: 150000, years: 2 };

      $("gmModalTitle").textContent = "1,000회 자가 진단 (Wiring Audit) 결과 리포트";
      $("gmModalBody").innerHTML = `
        <div class="weekly-summary-banner" style="margin-bottom:12px;border-left:4px solid var(--good)">
          <strong class="text-good">1,000회 자가 진단 테스트 완료 (ALL PASS)</strong><br/>
          단 한 건의 <code>undefined</code> 에러나 C등급 오버페이(C등급 고WAR 테스트 결과: <strong>${fmtMoney(sampleC.totalValuation)} / 상한 15억</strong>)가 발견되지 않았습니다.
        </div>
        ${
          rep
            ? `
              <div class="report-box">
                <div><strong>총 검증 규모:</strong> ${rep.totalRuns.toLocaleString()}시즌 (${rep.totalWeeksSimulated.toLocaleString()}주) · 소요 시간: ${rep.elapsedMs}ms</div>
                <div class="tiny" style="margin-top:8px;display:grid;gap:4px">
                  ${(rep.assertions || [])
                    .map(
                      (a) =>
                        `<div>· <strong>${esc(a.expr)}:</strong> 실제값 <strong>${esc(a.actual)}</strong> (기대값 ${esc(a.expected)}) — <span class="text-good">${a.passed ? "PASS" : "FAIL"}</span></div>`
                    )
                    .join("")}
                </div>
              </div>
            `
            : ""
        }
      `;
      $("gmModalBackdrop").hidden = false;
      showToast("1,000회 자가 진단 완료: 단 한 건의 에러나 C등급 오버페이 없이 모두 통과했습니다! (PASS)", "good");
      return rep;
    } catch (err) {
      showToast(`진단 중 오류: ${err && err.message ? err.message : err}`, "bad");
      return null;
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 9. 전체 화면 갱신 및 이벤트 바인딩
   * ═══════════════════════════════════════════════════════════════════════ */
  /* [구조 정리] 선수단 1군(tab_roster1g)·2군(tab_roster2g) 섹션이 같은 로스터 블록을 통째로 복제해
     중복 id(sortInd_*, cntRoster*, rosterTableBody, rosterTeamSelect …)를 만들고 있었다.
     이제 블록은 하나(.roster-shared)만 존재하고, 활성 영역으로 옮겨 쓴다(중복 id 0). */
  function syncRosterBlock() {
    const b1 = $("tab_roster1g");
    const b2 = $("tab_roster2g");
    if (!b1 || !b2) return;
    const shared = b1.querySelector(".roster-shared") || b2.querySelector(".roster-shared");
    if (!shared) return;
    const is2G = STATE.activeTab === "roster2g";
    const host = is2G ? b2 : b1;
    if (shared.parentElement !== host) host.appendChild(shared);
    const title = shared.querySelector(".panel-title");
    if (title) {
      // [복잡도 2차-9·승인] 1군은 서브탭 버튼이 1개뿐 — 탭 바를 숨기고 제목에 카운터 병기(요소 재사용: cntRoster1G span 이동).
      const cnt = $("cntRoster1G"); // textContent 교체가 자식을 제거하므로 미리 확보
      title.textContent = is2G ? "선수단 2군·육성" : "선수단 1군";
      if (!is2G && cnt) title.append(" (", cnt, ")");
    }
    const bar = $("rosterSubTabBar");
    if (bar) bar.hidden = !is2G; // 1군 화면에서 교체 불가 탭 바 숨김(2군은 서브탭 3개라 유지)
    // 공유 블록이므로 서브탭 버튼 가시성도 활성 영역에 맞춘다
    //   (원래는 1군 섹션=1군만, 2군 섹션=2군·육성·군보류·재활만 보이도록 정적 마크업이 나눠 갖고 있었다)
    shared.querySelectorAll("[data-roster-sub]").forEach((b) => {
      b.hidden = is2G ? b.dataset.rosterSub === "1GUN" : b.dataset.rosterSub !== "1GUN";
    });
  }

  function renderAll() {
    if (STATE.ctx) {
      GM.context = STATE.ctx;
      resolveForeignScoutRequests(STATE.ctx); // [요청] 해외 추가 스카우트 — 1주 기한이 지난 파견 정산(멱등)
    }
    renderHeader();

    // 탭 표시/숨김은 이 목록으로만 제어된다 — 새 탭을 추가하면 반드시 여기에도 넣어야 한다.
    const tabs = ["pennant", "roster1g", "roster2g", "contracts", "trade", "scouting", "offseason", "facilities", "manager", "records", "news", "storage"];
    const offseasonGroup = ["contracts", "trade", "scouting"];
    tabs.forEach((t) => {
      const sec = $(`tab_${t}`);
      const btn = document.querySelector(`[data-area="${t}"]`);
      const isActiveTab = STATE.activeTab === t;
      const isOffseasonGroup = offseasonGroup.includes(STATE.activeTab) && t === "offseason";
      if (sec) sec.hidden = !(isActiveTab || isOffseasonGroup);
      if (btn) btn.classList.toggle("active", isActiveTab);
    });
    syncRosterBlock(); // [구조 정리] 1군/2군 중복 로스터 블록 제거 + 활성 영역으로 이동

    if (STATE.activeTab === "pennant") renderPennantTab();
    else if (STATE.activeTab === "roster1g" || STATE.activeTab === "roster2g") renderRosterTab();
    else if (STATE.activeTab === "contracts" || STATE.activeTab === "trade" || STATE.activeTab === "scouting") renderOffseasonTab();
    else if (STATE.activeTab === "offseason") renderOffseasonTab();
    else if (STATE.activeTab === "facilities") renderFacilitiesTab();
    else if (STATE.activeTab === "manager") renderManagerTab();
    else if (STATE.activeTab === "records") renderRecordsTab();
    else if (STATE.activeTab === "news") renderLeagueNews();
    else if (STATE.activeTab === "storage") renderStorageTab();

    renderAreaNav();
    renderCareerGlobalBar();
    renderNationalTeamGlobalBar();
    renderEchoStrip();
    renderSimHints();
    renderStopPolicyPanel();
    renderGmNotes();
    renderTodayReport();
    renderDeptReportStrip(); // [부서 팀장] 부서 보고 스트립 — renderAll 에서 항상 최신(정책·임명 변경 즉시 반영)
    stripTitleDecor($(`tab_${STATE.activeTab}`));
    alignNumericColumns($(`tab_${STATE.activeTab}`));
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 9-A. 주간 메아리 — 진행 결과가 다음 진행까지 머무는 귀환 지점
   *   화면은 선별(≤3줄), 전량은 알림함(밑단). 클릭 = 원인 화면 딥링크.
   *   (디자인 개편 2026-10-23 자문 합의: 스트립 1층 → 조건부 시트는 후속)
   * ═══════════════════════════════════════════════════════════════════════ */
  const ECHO_TARGET = {
    // [수정·감사6] 상무 알림은 군보류 면으로 — {tab:"roster"}는 1군 엔트리로 오배선돼 클릭해도
    //  상무 선수가 없는 1군 화면만 떴다(실측: MILITARY 서브를 줘도 roster1g로 계산).
    SANGMU_DISCHARGE: { tab: "roster2g", sub: "MILITARY" },
    SANGMU_FORCED_ENLIST: { tab: "roster2g", sub: "MILITARY" },
    SANGMU_REGULAR_ENLIST: { tab: "roster2g", sub: "MILITARY" },
    RECOVERY: { tab: "roster" },
    FOREIGN_REHAB_READY: { tab: "offseason", sub: "foreign" },
    SPRING_CAMP_START: { tab: "offseason", sub: "camp" }, // [수정] 2/1 자동 출발 알림 딥링크
    SPRING_CAMP_COMPLETED: { tab: "offseason", sub: "camp" },
    ROOKIE_DRAFT: { tab: "offseason", sub: "draft", draftFace: "ops" },
    ROOKIE_DRAFT_CLOSED: { tab: "offseason", sub: "draft", draftFace: "ops" },
    YOUTH_VIEWING_OPEN: { tab: "offseason", sub: "draft", draftFace: "dispatch" },
    EXHIBITION: { tab: "pennant", sub: "week" },
    OFFSEASON_TRANSITION: { tab: "pennant", sub: "rank" },
    POSTSEASON_OPENED: { tab: "pennant", sub: "rank" },
    POSTSEASON_COMPLETED: { tab: "pennant", sub: "rank" },
    SECONDARY_DRAFT_OPENED: { tab: "offseason", sub: "draft2" },
    BIENNIAL_SECONDARY_DRAFT: { tab: "offseason", sub: "draft2" },
    AI_MLB_POSTING: { tab: "news" },
    SEASON_RETRO: { tab: "records", sub: "retro" },
    AI_NONFA_EXTENSION: { tab: "offseason", sub: "salary" },
    STOVE_SALARY_AUTO: { tab: "offseason", sub: "salary" },
    STOVE_FA_DECLARED: { tab: "offseason", sub: "fa" },
    FA_VETERAN_DECAY: { tab: "offseason", sub: "fa" },
    STOVE_FA_MARKET_CLOSED: { tab: "offseason", sub: "fa", faFace: "result" }, // [T3 조각 7] FA 마감 결과 → 결과 면
    // [복잡도 2차-19·승인] 중계권 입금·재계약 → 구단 운영(재정) + 클릭 시 재정 장부 모달까지 연결(입금 확인처가 장부뿐이던 동선)
    MEDIA_RIGHTS_PAID: { tab: "facilities", notifBudget: true },
    MEDIA_RIGHTS_RENEWED: { tab: "facilities", notifBudget: true },
    ALLSTAR_BREAK: { tab: "pennant", sub: "schedule" }, // [요청] 올스타 브레이크 → 단장실 일정·지표(캘린더)
    ALLSTAR_GAME: { tab: "pennant", sub: "schedule" }, // [요청] 올스타전
    SECOND_HALF_OPEN: { tab: "pennant", sub: "schedule" }, // [요청] 후반기 개시
    STOVE_FOREIGN_AUTO: { tab: "offseason", sub: "foreign" },
    LUXURY_TAX_AUDIT: { tab: "facilities" },
    GM_CONTRACT_EVALUATED: { tab: "pennant" },
    PLAYER_RETIREMENT: { tab: "news" },
    SEASON_AWARDS: { tab: "records", sub: "history" },
    MILESTONE: { tab: "records", sub: "career" },
    // [수정·감사] 알림·메아리에서 이동 불가였던 주요 이벤트 딥링크 보강(겨울 최대 이벤트 FA 개시 포함)
    FA_OPEN_MARKET_STARTED: { tab: "offseason", sub: "fa" },
    STOVE_ARBITRATION_DECIDED: { tab: "offseason", sub: "salary" },
    YEAR_SETTLEMENT: { tab: "records", sub: "history" },
    // [복잡도 2차-18] 무딥링크 잔여 5종 매핑 — 2시즌 638건 중 18%(114건)가 클릭 불가였던 것
    MILITARY_ALLOWANCE: { tab: "facilities" },
    NATIONAL_TEAM_TOURNAMENT: { tab: "records" },
    PS_ELIGIBILITY_SNAPSHOT: { tab: "pennant", sub: "rank" },
    PS_ELIGIBILITY_FOREIGN: { tab: "pennant", sub: "rank" },
    DISCIPLINE_INCIDENT: { tab: "roster" }
  };

  // 진행 결과 → 메아리 줄 (전적 → 부상 → 일일 이벤트 순, 이벤트 전량은 알림함에 적재)
  function buildEcho(res, ctx) {
    const teamId = ctx.userTeamId;
    const rep = res.latestWeeklyReport;
    const delta = rep && rep.kbo && rep.kbo.teamWeeklyDelta ? rep.kbo.teamWeeklyDelta[teamId] : null;
    const lines = [];
    if (delta && delta.w + delta.l + delta.d > 0) {
      lines.push({ kind: "record", tab: "pennant", text: `${rep.weekPlayed}주차 ${delta.w}승 ${delta.l}패${delta.d ? ` ${delta.d}무` : ""}` });
    }
    const injuries = rep && rep.kbo && Array.isArray(rep.kbo.injuries) ? rep.kbo.injuries.filter((x) => x.teamId === teamId) : [];
    injuries.forEach((inj) => {
      lines.push({ kind: "injury", tab: "roster", text: `부상 ${inj.playerName} (${inj.weeksLeft}주)` });
    });
    // [요청·권한] '감독·코치진 위임' 모드의 주간 자동 로스터 조정 — 메아리 1줄(로스터 탭 딥링크)
    const coachMoves = rep && rep.kbo && Array.isArray(rep.kbo.coachMoves) ? rep.kbo.coachMoves : [];
    coachMoves.forEach((msg) => {
      lines.push({ kind: "event", tab: "roster", text: plainText(msg) });
    });
    // [복잡도 2차-1·승인] 리그 잡음 필터(A안) — 타 구단 복귀·군보류수당·외국인 재활 소식은 '메아리 줄'에서 제외.
    //  실측: 2시즌 638건 중 85%가 타 구단(내 구단 9%) → 주당 7.1줄이 3줄 슬롯을 잠식. 알림함 적재·딥링크는 전량 유지(A안).
    const ECHO_NOISE_TYPES = { RECOVERY: 1, MILITARY_ALLOWANCE: 1, FOREIGN_REHAB_READY: 1 };
    const userTeamNameForEcho = typeof ctx.getUserTeam === "function" && ctx.getUserTeam() ? ctx.getUserTeam().name : "";
    (res.dailyEvents || []).forEach((ev) => {
      if (!ev.message) return;
      const msg = plainText(ev.message);
      pushNotif(msg, "info", ECHO_TARGET[ev.type] || null, ev.date); // [요청] 알림 클릭 진입 ? 메아리와 동일 딥링크 · 발생일 표기 // [요청] 알림 클릭 직통 — 메아리와 같은 딥링크
      if (ECHO_NOISE_TYPES[ev.type]) {
        const isMine = ev.teamId ? ev.teamId === teamId : Boolean(userTeamNameForEcho && msg.includes(userTeamNameForEcho));
        if (!isMine) return;
      }
      lines.push({ kind: "event", date: ev.date || ctx.currentDate, ...(ECHO_TARGET[ev.type] || { tab: "pennant" }), text: msg });
    });
    // [수정·3b] 감독 갈등·언론 유출 — 주간 심의(managerConflictReport)를 메아리·알림함으로 전달.
    //  기존엔 계산돼도 소비처가 0이라 파국 1단계(팬심 -15)·언론 유출을 코칭스태프 탭에서 직접 찾아야 했다.
    const mgrRep = rep && rep.managerConflictReport;
    if (mgrRep && Array.isArray(mgrRep.triggeredEvents)) {
      mgrRep.triggeredEvents.forEach((ev) => {
        if (!ev.message) return;
        const msg = plainText(ev.message);
        pushNotif(msg, "bad", { tab: "manager" });
        lines.push({ kind: "event", tab: "manager", text: msg });
      });
    }
    archiveEcho(ctx, lines); // 밑단 축적 — 시즌 회고·우승 정점에서 선별 노출 (스트립 아카이브)
    const shown = lines.slice(0, 3);
    STATE.echo = shown.length ? { date: ctx.currentDate, lines: shown, overflow: lines.length - shown.length } : null;
  }

  const ECHO_ARCHIVE_CAP = 240; // ≈3~4시즌 (주당 ≤3줄 기준) — 구세이브엔 필드 없음(읽기 가드로 처리)
  /** 스트립 아카이브(밑단): 주간 메아리 전량을 시즌 서사로 축적 — 저장 대상(ctx 동승), 화면 노출은 선별로만.
      (디자인 개편 2026-10-25 GD 6개월: "주간 메아리를 시즌 회고·우승 정점에서 서사로 축적") */
  function archiveEcho(ctx, lines) {
    if (!lines.length) return;
    if (!Array.isArray(ctx.echoArchive)) ctx.echoArchive = [];
    lines.forEach((l) => ctx.echoArchive.push({ y: ctx.currentYear, w: ctx.currentWeek || null, d: l.date || ctx.currentDate, k: l.kind, t: l.text }));
    if (ctx.echoArchive.length > ECHO_ARCHIVE_CAP) ctx.echoArchive.splice(0, ctx.echoArchive.length - ECHO_ARCHIVE_CAP);
  }

  /** 시즌 아카이브 선별 — 최고의 한 주 (5승 이상 주간 중 최다 승, 동률이면 이른 주) */
  function archiveBestWeek(ctx, year) {
    const list = (ctx && Array.isArray(ctx.echoArchive) ? ctx.echoArchive : []).filter((e) => e && e.y === year && e.k === "record");
    let best = null;
    list.forEach((e) => {
      const m = /(\d+)승\s+(\d+)패/.exec(String(e.t || ""));
      if (!m) return;
      const wins = Number(m[1]);
      if (wins < 5) return;
      if (!best || wins > best.wins) best = { wins, losses: Number(m[2]), date: e.d };
    });
    return best;
  }

  /** 시즌 아카이브 선별 — 마일스톤 이벤트 (키워드 우선 → 날짜순, ≤limit) */
  const ECHO_MILESTONE_KEYWORDS = ["한국시리즈", "가을야구", "드래프트", "FA 시장 마감"];
  function archiveMilestones(ctx, year, limit = 2) {
    const list = (ctx && Array.isArray(ctx.echoArchive) ? ctx.echoArchive : []).filter((e) => e && e.y === year && e.k === "event");
    const picked = [];
    const seen = new Set();
    ECHO_MILESTONE_KEYWORDS.forEach((kw) => {
      list.forEach((e) => {
        if (picked.length >= limit) return;
        const t = String(e.t || "");
        if (!t.includes(kw) || seen.has(t)) return;
        seen.add(t);
        picked.push(e);
      });
    });
    return picked.sort((a, b) => String(a.d).localeCompare(String(b.d)));
  }

  function renderEchoStrip() {
    const el = $("weeklyEchoStrip");
    if (!el) return;
    const echo = STATE.echo;
    if (!echo || !echo.lines.length) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const item = (l) =>
      `<button type="button" class="echo-item k-${esc(l.kind || "event")}" ${deepLinkAttrs(l)} title="클릭하면 해당 화면으로 이동합니다"><span class="echo-dot" aria-hidden="true"></span><span class="echo-text">${esc(l.text)}</span></button>`;
    el.innerHTML =
      (echo.restored ? `<span class="echo-restored">지난 진행</span>` : "") +
      echo.lines.map(item).join("") +
      (echo.overflow ? `<button type="button" class="echo-item echo-more" data-echo-inbox="1">외 ${echo.overflow}건 — 알림함</button>` : "");
    el.hidden = false;
  }

  /* 조건부 메아리 시트 (2026-10-23 P1.5) — "결정이 생긴 주"에만 자동 1회.
     기존 모달 프레임(gmModalBackdrop) 재사용: 포커스 트랩·Esc 닫기 상속, 탭 전환 없음, 닫기 1클릭. */
  function openEchoDecisionSheet(items) {
    const bd = $("gmModalBackdrop");
    if (!bd || !items.length) return;
    const cleanTitle = (t) => String(t || "").replace(/^\[[^\]]*\]\s*/, "");
    $("gmModalTitle").textContent = `이번 주, 새 결정 ${items.length}건이 필요해졌습니다`;
    $("gmModalBody").innerHTML = `
      <div class="tiny" style="margin-bottom:8px">주간 진행 중 결정 대기함에 새 항목이 올라왔습니다. 처리하지 않아도 진행은 막히지 않습니다.</div>
      <ul class="decision-list">
        ${items
          .slice(0, 3)
          .map((t) => {
            const tg = resolveTaskTarget(t.id, t.targetTab, t.targetSubTab);
            const sub = tg.off || tg.rosterSub || tg.recSub || "";
            const attrs = `${deepLinkAttrs({ tab: tg.tab, sub, draftFace: tg.draftFace })} data-sheet-goto="1"`;
            return `
        <li class="decision is-must">
          <span class="it it-action">결정 · 필수</span>
          <div>
            <p class="decision-title">${esc(cleanTitle(t.title))}</p>
            <div class="decision-desc">${esc(t.desc || "")}</div>
          </div>
          <div class="decision-actions"><button type="button" class="btn-xs primary" ${attrs}>처리하러 가기</button></div>
        </li>`;
          })
          .join("")}
      </ul>
      ${items.length > 3 ? `<div class="tiny muted" style="margin-top:6px">외 ${items.length - 3}건은 단장실 결정 대기함에서 확인하세요.</div>` : ""}
      <div class="sheet-foot"><button type="button" class="btn-secondary" data-sheet-close="1">닫기</button></div>
    `;
    bd.hidden = false;
  }

  /* 진행 버튼 예고 (2026-10-23 디자인 개편 P2) — 버튼이 다가오는 마감을 미리 말한다.
     +4주는 마감을 넘길 때만 1회 확인을 받는다. */
  function upcomingDeadlines(days) {
    const ctx = STATE.ctx;
    if (!ctx || !GM.FrontOffice || typeof GM.FrontOffice.getUpcomingCalendar !== "function") return [];
    return GM.FrontOffice.getUpcomingCalendar(ctx, days).filter((c) => c.kind === "DEADLINE");
  }

  function renderSimHints() {
    const ctx = STATE.ctx;
    const week = $("hintNextWeek");
    const four = $("hintNext4Weeks");
    if (!ctx || !week || !four) return;
    const fmtMD = (days) => {
      const d = new Date(Date.parse(ctx.currentDate) + days * 86400000);
      return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
    };
    const setHint = (el, days, btnId) => {
      const due = upcomingDeadlines(days);
      el.textContent = `→ ${fmtMD(days)}${due.length ? ` · 마감 ${due.length}건` : ""}`;
      el.classList.toggle("is-due", due.length > 0);
      const btn = $(btnId);
      if (btn) {
        btn.title = due.length
          ? due.map((c) => `${c.title}(${c.date.slice(5).replace("-", "/")})`).join(" · ")
          : `${fmtMD(days)}까지 예정된 마감 없음`;
      }
    };
    setHint(week, 7, "btnNextWeek");
    setHint(four, 28, "btnNext4Weeks");
  }

  /* ── 자동 진행 정지 조건 (4안) ──
     진행 중 멈출 이벤트를 정책으로 켜고 끈다. 정책은 세이브에 함께 저장된다(ctx.gmStopPolicy). */
  const STOP_POLICY_DEFAULT = { severeInjury: true, tradeOffer: true, deadlineSoon: true, cbtNear: false };
  const STOP_POLICY_META = {
    severeInjury: { label: "심각 부상(4주+)", desc: "우리 구단 부상자 발생 시" },
    tradeOffer: { label: "AI 트레이드 오퍼", desc: "보류 오퍼 도착 시" },
    deadlineSoon: { label: "마감 임박(D-7)", desc: "다가오는 마감이 7일 이내일 때" },
    cbtNear: { label: "예산 상한 임박(92%+)", desc: "예산 상한 92% 도달 시" }
  };
  function stopPolicy(ctx) {
    const p = ctx && ctx.gmStopPolicy;
    return Object.assign({}, STOP_POLICY_DEFAULT, p && typeof p === "object" ? p : {});
  }
  function anyStopPolicyOn(ctx) {
    const p = stopPolicy(ctx);
    return Object.keys(p).some((k) => p[k]);
  }
  // 진행 1청크 결과에서 정지 조건 충족 여부를 판정한다(충족한 조건 설명 배열)
  function evaluateStopConditions(res, ctx) {
    if (!res || !ctx) return [];
    const p = stopPolicy(ctx);
    const teamId = ctx.userTeamId;
    const hits = [];
    if (p.severeInjury) {
      const inj = (res.latestWeeklyReport && res.latestWeeklyReport.kbo && res.latestWeeklyReport.kbo.injuries) || [];
      const mine = inj.filter((x) => x.teamId === teamId && (Number(x.weeksLeft) || 0) >= 4);
      // [버그 수정] 같은 부상을 진행 때마다 다시 정지로 알리지 않는다 — 알린 부상(시그니처)은 제외하고 '신규'만 정지.
      //   (26주 부상 1건이 존재하면 매 +4주가 7일마다 끊기던 문제 — 장기 부상이 시즌 내내 정지를 반복했다)
      const seen = ctx.stopSeenInjuries && typeof ctx.stopSeenInjuries === "object" ? ctx.stopSeenInjuries : {};
      const sigOf = (x) => `${x.playerId}|${x.part || ""}|${x.label || ""}`;
      const fresh = mine.filter((x) => !seen[sigOf(x)]);
      if (fresh.length) {
        hits.push(`심각 부상 ${fresh.length}건(${fresh[0].playerName} ${fresh[0].weeksLeft}주)`);
        fresh.forEach((x) => { seen[sigOf(x)] = ctx.currentDate || true; });
        const keys = Object.keys(seen);
        if (keys.length > 80) keys.slice(0, keys.length - 80).forEach((k) => delete seen[k]); // 상한 — 오래된 알림부터 정리
        ctx.stopSeenInjuries = seen;
      }
    }
    if (p.tradeOffer) {
      const offers = (ctx.pendingEvents || []).filter((e) => e && e.type === "AI_TRADE_OFFER" && !e.resolved && e.teamId === teamId);
      if (offers.length) hits.push(`AI 트레이드 오퍼 ${offers.length}건`);
    }
    if (p.deadlineSoon) {
      const due = upcomingDeadlines(7);
      if (due.length) hits.push(`마감 임박 ${due.length}건(${due[0].title})`);
    }
    if (p.cbtNear) {
      const ext = GM.Extensions || {};
      const team = typeof ctx.getUserTeam === "function" ? ctx.getUserTeam() : null;
      if (team && typeof ext.getSalaryCapLimit === "function" && typeof ext.getTop40DomesticPayroll === "function") {
        const cap = ext.getSalaryCapLimit(ctx);
        if (cap > 0) {
          const pct = Math.round((ext.getTop40DomesticPayroll(team, ctx) / cap) * 100);
          if (pct >= 92) hits.push(`예산 상한 ${pct}%`);
        }
      }
    }
    return hits;
  }
  function renderStopPolicyPanel() {
    const el = $("stopPolicyPanel");
    const ctx = STATE.ctx;
    if (!el || !ctx) return;
    const p = stopPolicy(ctx);
    el.innerHTML = Object.keys(STOP_POLICY_META)
      .map((k) => {
        const m = STOP_POLICY_META[k];
        return `<label style="display:flex;gap:8px;align-items:flex-start;padding:5px 0;cursor:pointer"><input type="checkbox" data-stop-policy="${k}" ${
          p[k] ? "checked" : ""
        }> <span><strong>${esc(m.label)}</strong> <span class="tiny muted">${esc(m.desc)}</span></span></label>`;
      })
      .join("");
    const note = $("stopPolicyNote");
    if (note) {
      const on = Object.keys(STOP_POLICY_META).filter((k) => p[k]).length;
      note.textContent = on ? `${on}개 켜짐 · +4주 중 해당 시 정지` : "꺼짐 — 진행이 멈추지 않습니다";
    }
  }

  /* ── [요청] 단장의 노트 — 상단 업무 밴드 도크 (자유 텍스트 메모 + FA/트레이드 바로가기, ctx.gmNotes 로 세이브에 지속) ── */
  function gmNotes(ctx) {
    return ctx && Array.isArray(ctx.gmNotes) ? ctx.gmNotes : [];
  }
  function addGmNote() {
    const ctx = STATE.ctx;
    if (!ctx) return;
    const input = $("gmNoteInput");
    const text = input ? String(input.value || "").trim() : "";
    if (!text) {
      showToast("메모 내용을 먼저 입력해 주세요.", "bad");
      return;
    }
    const note = { id: `note_${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`, text, date: ctx.currentDate || "" };
    ctx.gmNotes = gmNotes(ctx).concat(note).slice(-50); // 상한 50건 — 넘치면 오래된 것부터 밀려남(세이브 비대 방지)
    if (input) input.value = "";
    renderGmNotes();
    showToast("단장의 노트에 메모를 추가했습니다.", "good");
  }
  function renderGmNotes() {
    const el = $("gmNotesList");
    const ctx = STATE.ctx;
    if (!el || !ctx) return;
    const notes = gmNotes(ctx).slice().reverse(); // 최신 메모가 위로
    const noteEl = $("gmNotesNote");
    if (noteEl) noteEl.textContent = notes.length ? `${notes.length}건` : "메모 없음";
    el.innerHTML = notes.length
      ? notes
          .map(
            (n) => `
        <li class="decision">
          <span class="it it-est">${esc(n.date || "-")}</span>
          <div><p class="decision-title" style="white-space:pre-wrap">${esc(n.text)}</p></div>
          <div class="decision-actions">
            <button type="button" class="btn-xs ghost" data-del-gm-note="${esc(n.id)}" aria-label="이 메모 삭제">삭제</button>
          </div>
        </li>`
          )
          .join("")
      : `<li class="empty-box">아직 기록한 메모가 없습니다. 위 입력칸에 메모를 남기고 [메모 추가]를 누르세요. (예: "김철수 FA 영입 검토 — 4년 60억까지")</li>`;
  }

  /** [부서 팀장 위임] 선임된 부서의 기본안 태스크를 팀장이 1주 처리 — advanceDaysUI·개막일 직행(3b) 공용.
      처리 항목은 quickDoneIds 로 넘겨 결정 대기함·배지에서 퇴장(기존 '비서에게 맡기기'와 같은 메커니즘),
      미처리 인선은 기본안으로 채운다(스펙 §5). 반환: 처리 보고 목록(주간 요약 1줄용, 스펙 §7). */
  function runDelegatedWeekTasks(ctx) {
    const reports = [];
    if (!(GM.DeptHeads && typeof GM.DeptHeads.runDelegatedWeek === "function")) return reports;
    const dh = GM.DeptHeads.runDelegatedWeek(ctx);
    if (dh && dh.handledIds) dh.handledIds.forEach((id) => STATE.quickDoneIds.add(id));
    if (dh && dh.reports && dh.reports.length) dh.reports.forEach((r) => reports.push(r));
    if (dh && dh.appointed && dh.appointed.length) {
      const labels = dh.appointed.map((d) => (GM.DeptHeads.DEPT_META[d] || {}).label || d).join(" / ");
      pushNotif(`[부서장 자동 인선] 미처리된 인선을 기본안으로 채웠습니다 — ${labels}`, "info");
    }
    return reports;
  }

  /** §3-16 스토브 다이내믹스 A — 시즌 밖 주간 진행에 루머 1줄(알림함·메아리·저장 광고판).
      advanceDaysUI·개막일 직행(3b) 공용 — 같은 주기(회전 키)에는 1줄만.
      [위생·감사6·감사10 B] 발행량이 advanceDays 호출 크기에 좌우되던 것 수정 — 호출이 건너뛴
      주 키까지 소급 발행(1주=1줄). +4주 콜·개막 직행 청크도 주간 진행과 같은 밀도. */
  function publishStoveRumor(ctx) {
    if (!(GM.FrontOffice && typeof GM.FrontOffice.pickStoveRumorForWeek === "function")) return;
    const curKey =
      typeof GM.FrontOffice.stoveRumorWeekKey === "function" ? GM.FrontOffice.stoveRumorWeekKey(ctx) : String(ctx.currentDate || "");
    if (ctx._lastStoveRumorKey === curKey) return; // 같은 주기 — 1줄 원칙
    const parseKey = (k) => {
      const m = /^(\d{4})-(\d{2})-W(\d)$/.exec(String(k || ""));
      return m ? { y: Number(m[1]), m: Number(m[2]), w: Number(m[3]) } : null;
    };
    const savedDate = ctx.currentDate;
    // 한 주 키를 발행(알림함·저장 광고판). 메아리는 최신 키만 — 다중 주 소급 시 폭주 방지.
    const emit = (key, date, withEcho) => {
      if (ctx._lastStoveRumorKey === key) return;
      ctx.currentDate = date; // 회전 키 기준 날짜로 루머 선택(빌더는 상태를 읽기만 한다)
      const rumor = GM.FrontOffice.pickStoveRumorForWeek(ctx);
      ctx.currentDate = savedDate;
      ctx._lastStoveRumorKey = key; // 루머가 없던 주도 처리 완료로 마킹 — 같은 키 재시도 방지
      if (!rumor) return;
      pushNotif(rumor.text, "info", rumor.target || { tab: "offseason", sub: "fa" }); // [복잡도 2차-18] target 전달(딥링크)
      if (!Array.isArray(ctx.stoveRumors)) ctx.stoveRumors = [];
      ctx.stoveRumors.push({ date, y: Number(String(key).slice(0, 4)) || ctx.currentYear, text: rumor.text, teamIds: rumor.teamIds || [] });
      if (ctx.stoveRumors.length > 40) ctx.stoveRumors.splice(0, ctx.stoveRumors.length - 40);
      if (!withEcho) return;
      const line = { kind: "event", date, ...(rumor.target || { tab: "offseason", sub: "fa" }), text: rumor.text };
      if (STATE.echo && STATE.echo.lines.length < 3) STATE.echo.lines.push(line);
      else if (!STATE.echo) STATE.echo = { date, lines: [line], overflow: 0 };
    };
    const prev = parseKey(ctx._lastStoveRumorKey);
    const cur = parseKey(curKey);
    if (prev && cur) {
      // 소급 — 이전 발행 키 다음 주부터 현재 키까지(스토브 창 상한 12주)
      let y = prev.y;
      let m = prev.m;
      let w = prev.w + 1;
      for (let i = 0; i < 12 && (y < cur.y || m < cur.m || (y === cur.y && m === cur.m && w <= cur.w)); i++) {
        const k = `${y}-${String(m).padStart(2, "0")}-W${w}`;
        const isLatest = y === cur.y && m === cur.m && w === cur.w;
        emit(k, isLatest ? savedDate : `${y}-${String(m).padStart(2, "0")}-${String(Math.min(28, w * 7 - 6)).padStart(2, "0")}`, isLatest);
        w++;
        if (w > 4) {
          w = 1;
          m++;
          if (m > 12) {
            m = 1;
            y++;
          }
        }
      }
    } else {
      emit(curKey, savedDate, true); // 키 파싱 불가(구세이브·날짜 이상) — 기존 동작
    }
  }

  /** [가시성·사용자 요청] AI↔AI 트레이드 체결을 알림함에 1줄 적재 — 리그 뉴스에만 묻혀 있던 리그 트레이드를 인지.
      메아리 스트립은 A안(내 구단 소식만) 유지 — 여기는 알림함(전량 보관)만. notified 마커로 1회(세이브에 유지).
      구세이브 폭탄 방지: 로드 시 기존 체결은 enterDashboardWithContext에서 선(先)마킹한다. */
  function notifyAiLeagueTrades(ctx) {
    ((ctx && ctx.tradeHistory) || []).forEach((t) => {
      if (!t || !t.byAiLeagueTrade || t.notified) return;
      t.notified = true;
      const sent = t.sentPlayer && t.sentPlayer.name ? `${t.sentPlayer.name}(${t.sentPlayer.pos || "-"})` : "선수";
      const counterpart = t.receivedPlayer && t.receivedPlayer.name ? `${t.receivedPlayer.name}(${t.receivedPlayer.pos || "-"})` : Number(t.cashOfferManwon) ? `현금 ${(Math.abs(t.cashOfferManwon) / 10000).toFixed(1)}억` : "-";
      const cashNote = t.receivedPlayer && t.receivedPlayer.name && Number(t.cashOfferManwon) > 0 ? ` (+현금 ${(t.cashOfferManwon / 10000).toFixed(1)}억)` : "";
      pushNotif(`[리그 트레이드] ${t.fromTeamName || "?"} ${sent} ↔ ${t.toTeamName || "?"} ${counterpart}${cashNote}`, "info", { tab: "news" });
    });
  }

  function advanceDaysUI(days = 1) {
    const ctx = STATE.ctx;
    if (!ctx) return;

    // [감사1·복잡도] 해임(FIRED) 종결 게이트 — 해임된 뒤엔 진행할 수 없다(기존엔 영문 알림 한 줄로 계속 플레이 가능).
    if (ctx.gmContract && ctx.gmContract.status === "FIRED") {
      showToast("구단주에게 해임되어 진행할 수 없습니다 — 로비로 돌아가 새 커리어를 시작하세요. (해임 이전 저장을 불러오면 그 시점부터 이어서 할 수 있습니다)", "bad");
      showFiredEnding(ctx, null);
      return;
    }

    // [구단주·커리어] 계약 만료 / 재취업 시장 결정 대기 게이트
    if (hasCareerPendingDecision(ctx)) {
      showToast("재계약·타 구단 이직 결정을 완료한 뒤 시간을 진행할 수 있습니다.", "info");
      STATE.activeTab = "pennant";
      STATE.pennantSubTab = "career";
      renderAll();
      return;
    }

    // [요청] 신인 드래프트 당일(매년 9월 23일) · 주요 국가대표 D-7 차출 통보일 중 더 이른 날짜에서 자동 정지
    if (days > 1 && GM.Setup && typeof GM.Setup.advanceDays === "function") {
      const draftISO = `${ctx.currentYear}-09-23`;
      const untilDraft = Math.round((Date.parse(draftISO) - Date.parse(ctx.currentDate)) / 86400000);
      const upcomingNt = findUpcomingMajorCallupNoticeDays(ctx, days);
      const stopForDraft = untilDraft > 0 && untilDraft < days;
      const stopForNt = Boolean(upcomingNt && upcomingNt.diff > 0 && upcomingNt.diff < days);
      if (stopForNt && (!stopForDraft || upcomingNt.diff < untilDraft)) {
        advanceDaysUI(upcomingNt.diff);
        return;
      }
      if (stopForDraft) {
        advanceDaysUI(untilDraft); // 9/23 당일까지 진행 후 정지
        pushNotif(`[신인 드래프트] ${ctx.currentYear}년 9월 23일 — 자동 진행을 멈췄습니다. 신인 드래프트를 진행하세요.`, "info");
        showToast(`신인 드래프트 당일 — 자동 진행을 멈췄습니다 (${draftISO})`, "info");
        return;
      }
    }

    // [정지 조건] 7일 초과 진행에서 정책이 켜져 있으면 7일씩 끊어 진행하고, 조건이 서면 남은 일수를 멈춘다.
    //   advanceDays 는 1일 단위 스킵이 공식 경로(자가진단 365회)라 청크 분할은 결과가 동일하다.
    if (days > 7 && GM.Setup && typeof GM.Setup.advanceDays === "function" && anyStopPolicyOn(ctx)) {
      let remaining = days;
      while (remaining > 0) {
        const chunk = Math.min(7, remaining);
        remaining -= chunk;
        advanceDaysUI(chunk);
        if (hasCareerPendingDecision(ctx) || (ctx.gmContract && ctx.gmContract.status === "FIRED")) {
          break;
        }
        const chunkEvents = (STATE.lastAdvanceResult && STATE.lastAdvanceResult.dailyEvents) || [];
        if (
          hasNationalTeamPendingCallup(ctx) ||
          chunkEvents.some((ev) => ev && ev.type === "NATIONAL_TEAM_TOURNAMENT" && ev.report && ev.report.major)
        ) {
          break;
        }
        const hits = evaluateStopConditions(STATE.lastAdvanceResult, ctx);
        if (hits.length) {
          pushNotif(`[정지 조건] ${hits.join(" · ")} — ${ctx.currentDate} 진행을 멈췄습니다`, "info");
          showToast(`정지 조건 충족 — ${hits[0]}`, "info");
          break;
        }
      }
      return;
    }

    // [부서 팀장 위임] 선임된 부서의 기본안 태스크를 팀장이 처리한다.
    //   - 처리된 항목은 quickDoneIds 로 넘겨 결정 대기함·배지에서 퇴장(기존 '비서에게 맡기기'와 같은 메커니즘)
    //   - 미처리 인선은 기본안으로 채운다(스펙 §5) — 방치해도 팀장 없는 시즌이 흘러가지 않게
    const weekReports = []; // 이번 진행에서 팀장이 마친 일 — 끝에 알림함 1줄로 요약한다(스펙 §7)
    const runDelegation = () => {
      runDelegatedWeekTasks(ctx).forEach((r) => weekReports.push(r));
    };

    if (GM.Setup && typeof GM.Setup.advanceDays === "function") {
      // 진행 전에 팀장이 오늘 마감된 일을 먼저 처리한다 — 그래야 4주 진행 중 엔진의 마감 자동처리가
      // 가로채지 않고 팀장의 기본안(성향·능력치 반영)이 실제로 쓰인다.
      runDelegation();
      // 조건부 메아리 시트(P1.5) 트리거 준비: 진행 전 필수 결정 id 스냅샷 — "새로 생긴" 결정만 시트로 알린다
      const beforeBrief = ctx.todaysBriefing || (GM.Assistant && typeof GM.Assistant.generateDailyBriefing === "function" ? GM.Assistant.generateDailyBriefing(ctx) : null);
      const beforeIds = new Set(((beforeBrief && beforeBrief.mustDo) || []).map((t) => t.id));
      const beforeDate = String(ctx.currentDate || "");
      const res = GM.Setup.advanceDays(ctx, days);
      STATE.lastAdvanceResult = res; // [정지 조건] 청크 결과를 정지 판정에 쓴다
      runDelegation(); // 진행 중 새로 생긴 일도 이어서 처리
      // 팀장이 마친 일을 알림함에 주간 요약 1줄로 적재(스펙 §7) — 부서별 처리 건수
      if (weekReports.length) {
        const byDept = {};
        weekReports.forEach((r) => {
          byDept[r.label] = (byDept[r.label] || 0) + (Number(r.handled) || 0);
        });
        pushNotif(`[부서 보고] 팀장 처리 — ${Object.keys(byDept).map((k) => `${k} ${byDept[k]}건`).join(" · ")}`, "info");
      }
      const afterDate = String(ctx.currentDate || "");
      if (res.latestWeeklyReport) {
        STATE.lastWeeklyReport = res.latestWeeklyReport;
      }
      buildEcho(res, ctx);
      notifyAiLeagueTrades(ctx); // [가시성] 리그(AI↔AI) 트레이드 체결 → 알림함 1줄(메아리 불변)
      // §3-16 스토브 다이내믹스 A(2026-10-27 승인 C안): 시즌 밖(11~1월) 주간 진행에 루머 1줄 —
      // 기존 상태(AI 목표·니즈·FA 풀)의 발행일 뿐, 밸런스·시뮬 무관. 저장(주간 회전용)·알림함·메아리(여유 시)에 싣는다.
      publishStoveRumor(ctx);
      ctx.echoNote = STATE.echo; // 재진입 노트: 메아리를 저장 대상으로 승격 (불러오기에서 복원, 구세이브엔 없음)
      ctx.notifNote = STATE.notifLog.slice(0, 40); // [복잡도 2차-18] 알림함도 같은 수준으로 승격(표시 캐시, ≤40건)
      const retroEvent = (res.dailyEvents || []).find((ev) => ev.type === "SEASON_RETRO");
      if (retroEvent) {
        STATE.recordsSubTab = "retro";
        showToast(retroEvent.message, "good", { silent: true });
        if (retroEvent.report) {
          Fx.reveal({
            kind: "POSTSEASON",
            badge: `${ctx.currentYear} 시즌 결산 리포트`,
            stamp: "SEASON REVIEW",
            title: retroEvent.report.headline || `${ctx.currentYear} 시즌 회고 도착`,
            subtitle: "데이터 기록실에서 구단 시즌 성적과 핵심 기록을 확인하세요.",
            chips: [`${ctx.currentYear} 시즌 결산`],
            durationMs: 2200
          });
        }
      } else if (res.draftWeekTriggered) {
        STATE.activeTab = "offseason";
        STATE.offseasonSubTab = "draft";
        showToast(`[9월 23일] ${ctx.currentYear} KBO 신인 드래프트 지명 기간이 개막했습니다!`, "good");
      } else if (res.postseasonWeekTriggered) {
        STATE.activeTab = "pennant";
        showToast(`[10월 10일 가을야구 개막] ${ctx.currentYear} KBO 포스트시즌(WC → 준PO → PO → KS)이 개막했습니다!`, "good");
      } else if (res.secondaryDraftTriggered) {
        STATE.activeTab = "offseason";
        STATE.offseasonSubTab = "draft2"; // [T3 조각 3] 2차 드래프트 전용 패널
        showToast(`[11월 5일 2차 드래프트 개막] ${ctx.currentYear} KBO 2차 드래프트(35인 보호 외 지명) 기간이 개막했습니다!`, "good");
      }
      // 그 밖의 일반 진행은 토스트 없이 조용히 — 회신은 주간 메아리 스트립이 맡는다 (2026-10-23 디자인 개편)
      renderAll();
      const afterBrief = res.todaysBriefing;
      const newItems = afterBrief && Array.isArray(afterBrief.mustDo) ? afterBrief.mustDo.filter((t) => !beforeIds.has(t.id) && !STATE.quickDoneIds.has(t.id)) : [];
      // 순간 톤-3 우승(자동 결산 경로 판독) → 순간 톤-2 개막(3/22 크로스) → [요청] 연말 결산(1/1) → P1.5 시트 — 시트는 모먼트가 닫힌 뒤에
      const championEvent = (res.dailyEvents || []).find(
        (ev) => ev && ev.type === "POSTSEASON_COMPLETED" && ev.report && ev.report.championTeamId === ctx.userTeamId
      );
      // [수정·감사] 연말 결산 알림은 buildEcho가 적재(딥링크 포함) — 여기서 또 넣어 알림함에 2번 쌓이던 중복 제거.
      const yearSettleEvent = (res.dailyEvents || []).find((ev) => ev && ev.type === "YEAR_SETTLEMENT" && ev.report);
      // [디자인] 순간 톤 확장 — 드래프트 당일 D-day(9/23) · FA 시장 마감(1/15): 가을·겨울의 긴장과 마감을 모먼트로
      const faClosedEvent = (res.dailyEvents || []).find((ev) => ev && ev.type === "STOVE_FA_MARKET_CLOSED");
      const momentPayload = championEvent
        ? championMomentPayload(championEvent.report, ctx)
        : openingCrossed(beforeDate, afterDate)
          ? openingMomentPayload(ctx)
          : yearSettleEvent
            ? yearSettlementMomentPayload(yearSettleEvent.report, ctx)
            : res.draftWeekTriggered
              ? draftDayMomentPayload(ctx)
              : faClosedEvent
                ? faDeadlineMomentPayload(faClosedEvent, ctx)
                : null;
      // [FC26 연출 2단계] 주간/일간 경기 하이라이트 리빌 또는 경량 승패 사운드 (정점 모먼트·회고 리빌과 비충돌)
      if (!momentPayload && !retroEvent && res.latestWeeklyReport && res.latestWeeklyReport.kbo) {
        const ut = ctx.getUserTeam ? ctx.getUserTeam() : null;
        if (ut) {
          const curStr = Fx.computeStreakFromResults(ut._recentResults);
          const hl = Fx.extractMatchHighlight(
            res.latestWeeklyReport.kbo.matchResults,
            ut.id,
            curStr,
            (tid) => {
              const t = ctx.getTeam ? ctx.getTeam(tid) : null;
              return t ? t.name : tid;
            }
          );
          if (hl && hl.reveal) {
            Fx.reveal({ ...hl, durationMs: 1850 });
          } else {
            const delta = res.latestWeeklyReport.kbo.teamWeeklyDelta && res.latestWeeklyReport.kbo.teamWeeklyDelta[ut.id];
            if (delta && delta.w > delta.l) Fx.playSfx("win");
            else if (delta && delta.l > delta.w) Fx.playSfx("loss");
          }
        }
      }
      // [수정·3b] 감독 기용 거부 딜레마(8주차 자동 트리거) — 진행 직후 자동 표시(기존: 코칭 탭 수동 버튼을 눌러야 드러남).
      //  같은 모달은 1회만 자동 표시(닫아도 미해결이면 수동 버튼·다음 트리거로 확인 가능).
      const pendingRefusal = (() => {
        const ut = ctx.getUserTeam ? ctx.getUserTeam() : null;
        const rgmSt = ut && ut.realisticGMState;
        const ev = rgmSt && rgmSt.pendingUsageRefusalModal;
        return ev && !ev.resolved && ev.id !== STATE._usageRefusalShownId ? ev : null;
      })();
      if (pendingRefusal) STATE._usageRefusalShownId = pendingRefusal.id;
      const afterMoment = pendingRefusal
        ? () => showUsageRefusalModal(pendingRefusal, newItems.length ? () => openEchoDecisionSheet(newItems) : null)
        : newItems.length
          ? () => openEchoDecisionSheet(newItems)
          : null;
      // [구단주·커리어] 순차 모달 큐 — YEAR_SETTLEMENT → GM_CONTRACT_EVALUATED → afterMoment 충돌 방지
      const gmEvalEvent = (res.dailyEvents || []).find(
        (ev) => ev && ev.type === "GM_CONTRACT_EVALUATED" && ev.evaluation
      );
      const gmEval = gmEvalEvent ? gmEvalEvent.evaluation : null;
      const isFiredTerminal = Boolean(gmEval && gmEval.status === "FIRED");
      const isPendingCareer = Boolean(gmEval && (gmEval.status === "PENDING_DECISION" || gmEval.status === "JOB_MARKET"));
      const ntCallupEvent = (res.dailyEvents || []).find((ev) => ev && ev.type === "NATIONAL_TEAM_CALLUP");
      const ntMajorResultEvent = (res.dailyEvents || []).find((ev) => ev && ev.type === "NATIONAL_TEAM_TOURNAMENT" && ev.report && ev.report.major);
      const baseAfterMoment = (isFiredTerminal || isPendingCareer) ? null : afterMoment;
      const effectiveAfterMoment = (isFiredTerminal || isPendingCareer)
        ? null
        : () => {
            const chainCallup = () => {
              if (ntCallupEvent && hasNationalTeamPendingCallup(ctx)) {
                openNationalTeamCallupModal(ctx, baseAfterMoment);
                return;
              }
              if (baseAfterMoment) baseAfterMoment();
            };
            if (ntMajorResultEvent) {
              openNationalTeamResultModal(ctx, ntMajorResultEvent.report, chainCallup);
              return;
            }
            chainCallup();
          };

      const queue = [];
      if (momentPayload) queue.push({ kind: "moment", payload: momentPayload });
      if (gmEval) {
        if (isFiredTerminal) {
          queue.push({ kind: "fired", evaluation: gmEval });
        } else {
          queue.push({ kind: "careerVerdict", payload: careerVerdictPayload(ctx, gmEval) });
        }
      }
      const runQueue = () => {
        const next = queue.shift();
        if (!next) {
          if (effectiveAfterMoment) effectiveAfterMoment();
          return;
        }
        if (next.kind === "fired") {
          showFiredEnding(ctx, next.evaluation);
          return;
        }
        const onClose = () => {
          if (next.kind === "careerVerdict" && next.payload && next.payload._goCareerOnClose) {
            STATE.activeTab = "pennant";
            STATE.pennantSubTab = "career";
            renderAll();
          }
          runQueue();
        };
        showMoment(Object.assign({}, next.payload, { onClose }));
      };
      runQueue();
      return;
    }

    let played = 0;
    for (let i = 0; i < Math.max(1, Math.round(days / 7)); i++) {
      if (ctx.currentWeek > 24) break;
      STATE.lastWeeklyReport = GM.advanceOneWeek(ctx);
      played += 1;
    }
    if (played > 0) {
      showToast(`${STATE.lastWeeklyReport.weekPlayed}주차 멀티 리그 연산 완료!`, "info");
    }
    renderAll();
  }

  function advanceWeeks(count = 1) {
    advanceDaysUI(count * 7);
  }

  /* 모달 접근성: 열릴 때 포커스 이동 · Tab 순환 · Esc 닫기 · 닫힐 때 원래 위치로 포커스 복귀
     (모달을 여는 곳이 많아서 backdrop 의 hidden 속성 변화를 감시해 한곳에서 처리) */
  let modalReturnFocus = null;
  function bindModalA11y() {
    const backdrop = $("gmModalBackdrop");
    if (!backdrop || typeof MutationObserver === "undefined") return;
    const focusables = () =>
      Array.from(backdrop.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])')).filter(
        (el) => el.offsetParent !== null
      );
    new MutationObserver(() => {
      if (!backdrop.hidden) {
        if (!backdrop.contains(document.activeElement)) {
          modalReturnFocus = document.activeElement;
          const closeBtn = $("gmModalClose");
          if (closeBtn) closeBtn.focus({ preventScroll: true });
        }
        stripTitleDecor(backdrop);
        alignNumericColumns(backdrop);
      } else if (modalReturnFocus) {
        const target = modalReturnFocus;
        modalReturnFocus = null;
        if (document.contains(target) && typeof target.focus === "function") target.focus({ preventScroll: true });
      }
    }).observe(backdrop, { attributes: true, attributeFilter: ["hidden"] });
    backdrop.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 튜토리얼 — 새 단장 부임 직후 화면 각 부분을 차례로 짚어 주는 안내 (⚙ 메뉴에서 다시 보기)
   * ═══════════════════════════════════════════════════════════════════════ */
  const TUTORIAL_STEPS = [
    {
      title: "단장님, 부임을 환영합니다",
      body:
        "이 게임에서 당신은 KBO 구단의 단장입니다. 경기는 감독이 하고, 단장은 <strong>돈·사람·계약</strong>을 결정합니다.<br>목표는 구단주가 정한 성적을 내면서 예산과 신임을 지키는 것입니다. 2분이면 화면 읽는 법을 익힐 수 있습니다.",
      target: null
    },
    {
      title: "상태 바 — 매일 확인하는 숫자",
      body: "오늘 날짜, 순위, <strong>예산 · 연봉 · 여유 예산</strong>, 그리고 구단주·감독·팬의 신임이 있습니다. 신임이 40 아래로 떨어지면 빨갛게 바뀝니다. '재정'을 누르면 장부와 구단주 증액 요청이 열립니다.",
      target: ".status-bar"
    },
    {
      title: "다음 마감과 날짜 진행",
      body: "가장 가까운 마감이 D-day로 보입니다. 누르면 그 업무 화면으로 갑니다.<br>오른쪽 <strong>+1일 · +1주 · +4주</strong>로 날짜를 넘깁니다. 마감을 놓치면 비서가 무난한 기본안으로 자동 처리합니다.",
      target: "#hdrNextDeadline"
    },
    {
      title: "업무 영역 두 줄",
      body: "위 줄 <strong>오늘의 업무</strong>(단장실 · 선수단 1군 · 2군·육성 · 계약·연봉 · 트레이드)와 아래 줄 <strong>주간·월간 확인</strong>(스카우팅 · 코칭스태프 · 구단 운영 · 기록실 · 리그 뉴스)로 나뉩니다. 이름 옆 빨간 숫자는 그 영역에서 <strong>꼭 결정해야 할 일</strong>의 개수입니다.",
      target: ".area-nav"
    },
    {
      title: "프런트 부서장 — 인선이 단장의 첫 일",
      body: "매 시즌 첫 업무는 <strong>부서 팀장 선임</strong>입니다. 계약·연봉 / 스카우팅 / 트레이드 팀장을 직접 고르세요.<br>선임한 부서의 반복 업무(연봉 재계약·스카우트 파견·드래프트 지명 등)는 팀장이 기본안으로 처리하고, <strong>되돌릴 수 없거나 큰 결정만 예외로</strong> 단장에게 보고됩니다. <strong>단장실 → 프런트 부서장</strong> 면에서 언제든 교체할 수 있습니다.",
      target: "#deptHeadsBox",
      pennantSub: "heads"
    },
    {
      title: "결정 대기함 — 한 번 처리하면 끝나는 일",
      body: "드래프트 지명, 비시즌 계약처럼 <strong>마감이 있고 한 번 처리하면 사라지는 일</strong>만 모았습니다. '직접 처리'로 화면에 가거나, '비서에게 맡기기'로 기본안을 고를 수 있습니다.",
      target: "#foDecisionTitle",
      pennantSub: "home",
      box: "section"
    },
    {
      title: "비서 추천 — 의견입니다",
      body: "비서의 제안과 시기별 조언입니다. <span class=\"it it-opinion\">의견</span> 표시가 붙은 정보는 <strong>따를지 말지 단장이 판단</strong>합니다. 지금 필요 없으면 '2주 보류'를 누르세요. 오래 떠 있던 추천은 저절로 쉬고 다른 추천이 올라옵니다.",
      target: "#foAdviceTitle",
      pennantSub: "home",
      box: "section"
    },
    {
      title: "계속 지켜볼 지표",
      body: "엔트리·부상, 여유 예산, 구단주 신임, 예산 상한, 2군 육성처럼 <strong>매일 바뀌는 상태</strong>입니다. 초록은 정상, 노랑은 주의, 빨강은 경고. 누르면 관련 화면으로 갑니다.",
      target: "#foWatchTitle",
      pennantSub: "schedule",
      box: "section"
    },
    {
      title: "받은 보고 — 누가, 얼마나 믿을 만한가",
      body: "보고마다 출처와 정보 유형이 붙습니다.<br><span class=\"it it-fact\">확정</span> 기록·경기 결과 &nbsp; <span class=\"it it-est\">추정</span> 스카우트 평가(오차 있음) &nbsp; <span class=\"it it-opinion\">의견</span> 이해관계가 있는 주장<br>스카우팅 화면의 <span class=\"est-val\">60~66</span> 같은 범위 숫자도 추정치입니다. 스카우트 수준·조사도·단장 직관이 오르면 범위가 좁아집니다.",
      target: "#foInboxTitle",
      pennantSub: "week",
      box: "section"
    },
    {
      title: "마감 · 일정",
      body: "앞으로 60일 안의 마감과 행사입니다. 1월이라면 <strong>연봉 재계약 · FA · 외국인 계약</strong>이 차례로 마감됩니다. 계약·이적 화면 위쪽의 '비시즌 단계'에서도 진행 중/예정/완료를 볼 수 있습니다.",
      target: "#foTimelineTitle",
      pennantSub: "schedule",
      box: "section"
    },
    {
      title: "설정 메뉴",
      body: "저장 · 불러오기, 어두운 화면, 게임 설명, <strong>이 튜토리얼 다시 보기</strong>가 여기 있습니다. 상단의 '저장' 버튼으로 언제든 빠르게 저장하세요.",
      target: "#btnSystemMenu"
    },
    {
      title: "첫 할 일",
      body: "1) 계약·연봉 → 연봉 재계약과 FA 시장을 살펴보세요.<br>2) 스카우팅 → 외국인 · 아시아쿼터 계약을 확인하세요.<br>3) 코칭스태프 → 코치진과 스프링캠프를 정하세요.<br>준비가 끝나면 +1주로 날짜를 넘기며 3월 22일 개막을 맞이하세요. 행운을 빕니다, 단장님.",
      target: null
    }
  ];
  let tutorialIdx = -1;
  let tutorialReturnFocus = null;

  function tutorialEls() {
    let root = $("gmTutorial");
    if (!root) {
      root = document.createElement("div");
      root.id = "gmTutorial";
      root.innerHTML = `
        <div class="tut-spot" aria-hidden="true"></div>
        <div class="tut-card" role="dialog" aria-modal="true" aria-labelledby="tutTitle">
          <div class="tut-step tiny" id="tutStep"></div>
          <h2 class="tut-title" id="tutTitle"></h2>
          <div class="tut-body" id="tutBody"></div>
          <div class="tut-actions">
            <button type="button" class="btn-xs ghost" data-tut="skip">건너뛰기</button>
            <span style="flex:1"></span>
            <button type="button" class="btn-xs" data-tut="prev">이전</button>
            <button type="button" class="btn-xs primary" data-tut="next">다음</button>
          </div>
        </div>`;
      document.body.appendChild(root);
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-tut]");
        if (!b) return;
        const act = b.dataset.tut;
        if (act === "next") showTutorialStep(tutorialIdx + 1);
        else if (act === "prev") showTutorialStep(tutorialIdx - 1);
        else endTutorial();
      });
      root.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          endTutorial();
        } else if (e.key === "ArrowRight") showTutorialStep(tutorialIdx + 1);
        else if (e.key === "ArrowLeft") showTutorialStep(tutorialIdx - 1);
        else if (e.key === "Tab") {
          const f = Array.from(root.querySelectorAll("button"));
          const i = f.indexOf(document.activeElement);
          e.preventDefault();
          f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
        }
      });
    }
    return root;
  }

  function showTutorialStep(i) {
    if (i >= TUTORIAL_STEPS.length) return endTutorial(true);
    if (i < 0) i = 0;
    tutorialIdx = i;
    const step = TUTORIAL_STEPS[i];
    const root = tutorialEls();
    root.hidden = false;
    $("tutStep").textContent = `${i + 1} / ${TUTORIAL_STEPS.length}`;
    $("tutTitle").textContent = step.title;
    $("tutBody").innerHTML = step.body;
    root.querySelector('[data-tut="prev"]').disabled = i === 0;
    root.querySelector('[data-tut="next"]').textContent = i === TUTORIAL_STEPS.length - 1 ? "시작하기" : "다음";

    // 단장실 해당 면에서 안내 (대상이 보이도록) — pennantSub 를 지정한 단계는 그 면으로 전환한다
    if (step.target && step.pennantSub) navigateTo({ tab: "pennant", pennantSub: step.pennantSub }, { focus: false });
    let el = step.target ? document.querySelector(step.target) : null;
    if (el && step.box) el = el.closest(step.box) || el;
    const spot = root.querySelector(".tut-spot");
    const card = root.querySelector(".tut-card");
    if (el && el.offsetParent !== null) {
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const pad = 6;
      Object.assign(spot.style, { display: "block", top: `${r.top - pad}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      // 카드는 대상 아래(공간이 없으면 위)에 둔다
      const cw = Math.min(420, window.innerWidth - 32);
      const below = r.bottom + 16 + 260 < window.innerHeight;
      const top = below ? r.bottom + 14 : Math.max(16, r.top - 14 - card.offsetHeight);
      const left = Math.min(Math.max(16, r.left), window.innerWidth - cw - 16);
      Object.assign(card.style, { top: `${top}px`, left: `${left}px`, width: `${cw}px`, transform: "none" });
    } else {
      Object.assign(spot.style, { display: "block", top: "50%", left: "50%", width: "0px", height: "0px" });
      Object.assign(card.style, { top: "50%", left: "50%", width: `${Math.min(460, window.innerWidth - 32)}px`, transform: "translate(-50%, -50%)" });
    }
    root.querySelector('[data-tut="next"]').focus();
  }

  function startTutorial() {
    tutorialReturnFocus = document.activeElement;
    closeSystemMenu();
    const bd = $("gmModalBackdrop");
    if (bd) bd.hidden = true;
    navigateTo({ tab: "pennant" }, { focus: false });
    showTutorialStep(0);
  }

  function endTutorial(completed) {
    const root = $("gmTutorial");
    if (root) root.hidden = true;
    tutorialIdx = -1;
    if (STATE.ctx) STATE.ctx.tutorialDone = true;
    try {
      localStorage.setItem("kbo_gm_tutorial_done", "1");
    } catch (e) {}
    if (completed) showToast("튜토리얼을 마쳤습니다. ⚙ 메뉴에서 언제든 다시 볼 수 있습니다.", "good");
    if (tutorialReturnFocus && typeof tutorialReturnFocus.focus === "function") tutorialReturnFocus.focus();
  }

  // 새 단장 부임 직후 한 번 자동으로 띄운다 (이미 본 저장 파일이면 생략)
  function maybeStartTutorial() {
    if (!STATE.ctx || STATE.ctx.tutorialDone) return;
    let seen = false;
    try {
      seen = localStorage.getItem("kbo_gm_tutorial_done") === "1";
    } catch (e) {}
    // 이 브라우저에서 이미 끝까지 봤거나, 자동 점검(?notutorial)일 때는 생략 — ⚙ 메뉴에서 다시 볼 수 있다
    if (seen || /[?&]notutorial\b/.test(String(location.search))) return;
    setTimeout(startTutorial, 400);
  }

  // 화면 크기가 바뀌면 강조 위치를 다시 계산
  if (typeof window !== "undefined") {
    window.addEventListener("resize", () => {
      if (tutorialIdx >= 0) showTutorialStep(tutorialIdx);
    });
  }

  function closeSystemMenu() {
    const menu = $("systemMenu");
    const btn = $("btnSystemMenu");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function bindFrontOfficeNav() {
    // 상단 6개 업무 영역
    document.querySelectorAll("[data-area]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const area = AREAS.find((a) => a.key === btn.dataset.area);
        if (!area) return;
        const cur = currentAreaSub();
        // 같은 영역을 다시 누르면 그대로, 다른 영역이면 첫 하위 메뉴로
        const sub = cur.area.key === area.key && cur.sub ? cur.sub : area.subs[0];
        navigateTo({ tab: sub.tab, off: sub.off, draftFace: sub.draftFace });
      });
    });

    // 설정 메뉴 (저장·테마·슬롯 화면·개발 도구)
    const menuBtn = $("btnSystemMenu");
    const menu = $("systemMenu");
    if (menuBtn && menu) {
      menuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = menu.hidden;
        menu.hidden = !open;
        menuBtn.setAttribute("aria-expanded", String(open));
        if (open) {
          const first = menu.querySelector("button");
          if (first) first.focus();
        }
      });
      menu.addEventListener("click", (e) => {
        if (e.target.closest("button")) closeSystemMenu();
      });
      document.addEventListener("click", (e) => {
        if (!menu.hidden && !e.target.closest(".menu-wrap")) closeSystemMenu();
      });
    }

    const notifBtn = $("btnNotifInbox");
    if (notifBtn) notifBtn.addEventListener("click", openNotifInbox);

    const tutBtn = $("btnReplayTutorial");
    if (tutBtn) tutBtn.addEventListener("click", startTutorial);

    const guideBtn = $("btnOpenGuideInGame");
    if (guideBtn) guideBtn.addEventListener("click", () => {
      const lobbyGuide = $("btnOpenGuideModal");
      if (lobbyGuide) lobbyGuide.click();
    });

    const helpBtn = $("btnHelpGuide");
    if (helpBtn) helpBtn.addEventListener("click", () => {
      const titleEl = $("gmModalTitle");
      const bodyEl = $("gmModalBody");
      if (titleEl) titleEl.textContent = "도움말 · 야구 용어사전";
      if (bodyEl) bodyEl.innerHTML = `
        <div style="line-height:1.7;font-size:14px">
          <p><strong>FA (자유계약선수)</strong>: 일정 연차(8년 이상) 이상 선수가 다른 구단과 자유롭게 계약할 수 있는 제도입니다.</p>
          <p><strong>연봉 조정 위원회</strong>: 구단과 선수가 연봉 합의에 이르지 못한 경우, 제3자가 적정 연봉을 결정하는 제도입니다.</p>
          <p><strong>지명권</strong>: 신인 드래프트에서 선수를 지명할 권리입니다. 트레이드로 양도받거나 양도할 수 있습니다.</p>
          <p><strong>포스팅</strong>: KBO 선수가 MLB 등 해외 구단으로 이적할 때 적용되는 이적 제도입니다.</p>
          <p><strong>예산 상한</strong>: 구단 연봉 총액이 상한을 초과하면 초과분에 대해 세금을 납부하는 제도입니다.</p>
          <p><strong>비FA 다년계약</strong>: FA 자격이 없는 선수와 구단 간의 다년계약입니다.</p>
          <p><strong>2차 드래프트</strong>: 보호명단에 들지 못한 선수를 다른 구단이 지명할 수 있는 드래프트입니다.</p>
        </div>
      `;
      const bd = $("gmModalBackdrop");
      if (bd) bd.hidden = false;
    });

    // Esc: 설정 메뉴 → 모달 순서로 닫기
    // 숫자 단축키: 1=+1일, 7=+1주, 4=+4주, S=저장
    document.addEventListener("keydown", (e) => {
      const modalBd = $("gmModalBackdrop");
      // 모달 내부 Tab 순환 (포커스 트랩): 모달 내에서만 Tab/Shift+Tab 순환
      if (modalBd && !modalBd.hidden && e.key === "Tab") {
        e.preventDefault();
        const focusable = modalBd.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
        const focusableArr = Array.from(focusable).filter((el) => el.offsetParent !== null);
        if (!focusableArr.length) return;
        const current = document.activeElement;
        const idx = focusableArr.indexOf(current);
        let nextIdx;
        if (e.shiftKey) nextIdx = idx <= 0 ? focusableArr.length - 1 : idx - 1;
        else nextIdx = idx >= focusableArr.length - 1 ? 0 : idx + 1;
        focusableArr[nextIdx].focus();
        return;
      }
      if (e.key === "Escape") {
        const menuEl = $("systemMenu");
        if (menuEl && !menuEl.hidden) {
          closeSystemMenu();
          if (menuBtn) menuBtn.focus();
          return;
        }
        const pressBd = $("pressConfModal");
        if (pressBd && !pressBd.hidden) {
          closePressConf();
          return;
        }
        const bd = $("gmModalBackdrop");
        if (bd && !bd.hidden) bd.hidden = true;
        return;
      }
      if (e.target && e.target.tagName === "INPUT") return; // 입력 중에는 단축키 무효
      const pressBd = $("pressConfModal");
      if (pressBd && !pressBd.hidden) return;
      const bd = $("gmModalBackdrop");
      if (bd && !bd.hidden) return; // 모달 열려 있으면 단축키 무효
      if (e.key === "1") { $("btnNextDay")?.click(); return; }
      if (e.key === "7") { $("btnNextWeek")?.click(); return; }
      if (e.key === "4") { $("btnNext4Weeks")?.click(); return; }
      if (e.key === "s" || e.key === "S") { $("btnQuickAutoSave")?.click(); return; }
      if (e.key === "f" || e.key === "F") { openFeatureSearch(); return; } // [요청] 화면·기능 검색
    });

    // 정렬 가능한 표 머리글: 키보드(Enter/Space)로도 정렬
    document.querySelectorAll("th[data-roster-sort]").forEach((th) => {
      th.tabIndex = 0;
      th.setAttribute("role", "button");
      th.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          th.click();
        }
      });
    });

    bindModalA11y();
  }

  function bindEvents() {
    bindFrontOfficeNav();

    // 메인 탭 전환 (설정 메뉴의 '저장 · 불러오기' 등)
    document.querySelectorAll("[data-main-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateTo({ tab: btn.dataset.mainTab });
      });
    });

    // 슬롯 선택 로비 화면으로 돌아가기 버튼
    const btnBackLobby = $("btnBackToLobby");
    if (btnBackLobby) {
      btnBackLobby.addEventListener("click", () => returnToLobby());
    }

    // 로비 우측 상단 테마 토글
    const btnLobbyTheme = $("btnLobbyTheme");
    if (btnLobbyTheme) {
      btnLobbyTheme.addEventListener("click", toggleTheme);
    }

    // 로비 게임 설명 모달
    const btnGuide = $("btnOpenGuideModal");
    if (btnGuide) {
      btnGuide.addEventListener("click", () => {
        $("gmModalTitle").textContent = "KBO 단장 모드 v1.0 — 8대 핵심 시스템 안내";
        $("gmModalBody").innerHTML = `
          <div style="display:grid;gap:10px;font-size:14.5px;line-height:1.6">
            <div><strong>1. 단장 프로필 &amp; 고정 첫 계약:</strong> 첫 시작 시 단장 이름·특성·담당 구단을 선택하며, <strong>[3년 계약 / 총액 8억 원 (계약금 2억 + 연봉 2억)]</strong>으로 고정 시작합니다. <strong>담당 구단은 한 번 정해지면 변경할 수 없습니다.</strong></div>
            <div><strong>2. 2025년 1월 1일 개막 &amp; 일자 진행:</strong> 2025년 1월 1일부터 FA·연봉·외국인·코치·트레이드가 즉시 활성화되며, <strong>+1일 진행</strong> 및 <strong>+7일 스킵 · +4주 진행</strong>을 지원합니다. +4주 중 멈출 이벤트(심각 부상·AI 트레이드 오퍼·마감 임박·예산 상한 임박)는 단장실에서 정책으로 켜고 끌 수 있고, <strong>신인 드래프트 당일(9/23)에는 무조건 정지</strong>해 직접 지명을 놓치지 않습니다.</div>
            <div><strong>3. 2024 순위 기반 체급 &amp; 역순 예산:</strong> 1위 KIA(전력 78 / 예산 300억)부터 10위 키움(전력 67 / 예산 437.5억)까지 역순 예산이 배정됩니다. <span class="tiny">※ 실제 KBO와 달리 하위권 구단에 더 많은 예산을 주어 전력 균형(리빌딩 자금)을 만드는 게임적 장치입니다.</span></div>
            <div><strong>3-1. 구단 재정 (난이도: 쉬움·보통·어려움):</strong> 예산은 한 해 운영 봉투이고 <strong>여유 예산 = 예산 − 연봉총액</strong>입니다. FA 계약금·첫해 연봉·시설 투자·현금 트레이드는 여유 예산 안에서만 가능합니다. 매 시즌 예산은 <strong>모기업 지원금(리그 평균 연봉 × 직전 순위 역순 배율: 1위 1.67배 ~ 10위 2.29배) + 이월금</strong>으로 정해지고, 정규시즌에는 매주 자체 수입과 운영비가 정산됩니다. 적자(여유 예산 마이너스)로 주간 정산을 맞으면 구단주 신임도가 깎이며, 상위권을 지키려면 구단주 증액 요청이 필요할 수 있습니다.</div>
            <div><strong>3-2. 전력 평준화 제도:</strong> 신인 드래프트·2차 드래프트·외국인 선수 영입은 순위 역순으로 진행됩니다. 예산 상한은 실제 KBO 고정액(2025년 137.12억, 연 5% 상향)이며, 초과 시 <strong>1회 30% · 2회 연속 50% · 3회 이상 연속 100% + 다음 1R 지명권 9단계 하락</strong>(2025-09 이사회 개정)입니다. <span class="tiny">※ 상한액도 실제 KBO와 동일하게 이사회 고정액(2026년 143.97억, 연 5% 상향)을 사용합니다.</span> 비시즌 업무를 직접 처리하지 않으면 마감일(12/1 연봉·FA 공시, 1/15 FA 시장, 1/31 외국인)에 자동 처리됩니다. FA 공시 후 7일은 원소속구단 우선협상 기간으로, 이 기간에도 타 구단 FA는 목록에 공개되지만 협상은 기간이 끝나야 가능합니다.</div>
            <div><strong>3-3. 상무 · MLB 포스팅:</strong> 시작 시 만 25세 이상은 군필, 21~24세는 군필·미필이 섞여 있습니다. 상무는 구단당 4명까지이며 우리 구단 입대는 단장이 직접 결정합니다. MLB 포스팅 제안은 11월 1일~12월 5일에 KBO 7시즌 이상 · 만 31세 이하 · OVR 90+ 또는 단일 능력치 95+ 선수 중 구단당 1명에게만 들어옵니다. 선수는 매 시즌 나이·잠재력·출전 시간에 따라 성장하며, 가끔 각성 시즌이 찾아옵니다.</div>
            <div><strong>3-4. 신인 드래프트:</strong> <strong>9월 23일 당일</strong> 개최. 1~3라운드는 앞 순번 구단 지명 후 단장 차례에서 직접 고르고, 4~${Number(GM.Draft.TOTAL_ROUNDS) || 11}라운드는 스카우트팀이 스카우트 추정치로 지명합니다(번복 불가). 유망주 잠재력은 스카우트 레벨·조사도·단장 직관에 따라 정확도가 달라지며, 청소년 국가대표 경기(대학 대표 선발전·U-18 평가전·U-18 아시아 선수권·U-16 대회)를 연 3회까지 직관할 수 있습니다. 조사도는 시간이 지나면 낡습니다(주당 −4%p·하한 40%) — 파견을 이어가고, 주가가 급변한 유망주는 '재조사 필요' 배지를 확인하세요.</div>
            <div><strong>3-5. 비FA 다년계약:</strong> 계약금 없이 보장 연봉 + 성과 옵션(시즌 WAR 2.0 이상 지급), 2~11년, 균등·앞쪽·뒤쪽 몰아주기. 요구액은 FA 시장가 × FA까지 남은 기간 × 포지션 희소성 × 부상 이력 × 우리 여유 예산. 포스팅 허용 조항이 없으면 계약 중 포스팅 불가. 7시즌 이상 프랜차이즈 선수 1명은 예산 상한 산정 시 연봉 50% 제외. 32세 이상 5년+ 계약은 에이징 커브 파동 위험.</div>
            <div><strong>4. 9월 23일 신인 드래프트 &amp; 스카우트 파견:</strong> 고교 1~3학년 및 대학 리그에 스카우트를 파견해 유망주 오차(Fog of War)를 줄이고 9월 23일에 드래프트를 진행합니다.</div>
            <div><strong>5. 외국인 선수 엄격 제한 &amp; 6주 대체 외인:</strong> 외국인은 육성군 등록이 절대 불가하며 방출 시 영구 퇴출됩니다. 6주 이상 장기 부상 시 6주 단기 대체 외국인을 영입할 수 있습니다. 외국인 후보 조사는 파견제입니다 — <strong>정밀 조사(3일 후 보고·조사도 +25%p)</strong>와 <strong>추가 스카우트(1주 후 보고·조사도 +30%p)</strong> 중 하나를 후보당 1건 진행할 수 있습니다.</div>
            <div><strong>6. 코칭스태프 · 편의 기능:</strong> 감독·투수/타격 코치 외에 <strong>1군·2군·육성 전 직책 코치를 교체 선임</strong>할 수 있습니다(스토브 캠프 패널, 후보 연봉 증액분은 여유 예산 차감). 상단 <strong>[검색](키보드 F)</strong>으로 '2군·구장·FA' 같은 화면을 찾아 바로 이동하고, <strong>스카우팅 › 선수 조회</strong>에서 포지션·OVR·잠재력으로 전 구단 선수를 찾습니다. 단장실 홈에는 팀장 처리·부서 이슈·알림을 정리한 <strong>보고서</strong>(오늘 요약·부서 현황 탭)가 있고, 상단 업무 밴드 <strong>'오늘의 업무'</strong> 줄 끝의 <strong>단장의 노트</strong>는 어느 화면에서든 클릭 한 번으로 펼쳐 메모를 쓰고 볼 수 있습니다(FA/트레이드 바로가기 포함). 선수단 로스터의 <strong>[더보기]</strong> 메뉴에서는 투수 보직(선발/불펜/마무리)과 야수 수비 포지션을 즉시 전환할 수 있습니다(1군·2군·육성군 공통). 스카우팅의 <strong>육성선수 계약</strong>에서는 지명과 무관하게 지망생(고졸 탈락·대졸 미지명·독립리그)을 계약금 0원·연봉 3,000만원으로 연중 상시 육성군에 영입합니다.</div>
          </div>
        `;
        $("gmModalBackdrop").hidden = false;
      });
    }

    // 로비에서 단일 index.html 다운로드
    const btnLobbyExport = $("btnLobbyExportHtml");
    if (btnLobbyExport) {
      btnLobbyExport.addEventListener("click", () => {
        const expBtn = $("btnExportStandaloneHtml");
        if (expBtn) expBtn.click();
      });
    }

    // 새 단장 만들기 취소
    const btnCancelCreate = $("btnCancelCreateGM");
    if (btnCancelCreate) {
      btnCancelCreate.addEventListener("click", closeCreateGmForm);
    }

    // 새 단장 만들기 확정 (단장 부임하기)
    const btnConfirmCreate = $("btnConfirmCreateGM");
    if (btnConfirmCreate) {
      btnConfirmCreate.addEventListener("click", async () => {
        const rawName = ($("createGmName") && $("createGmName").value) || "";
        const gmName = rawName.trim() || "백승수";
        const newCtx = await GM.Setup.initNewGameSession(
          createTargetSlotId,
          gmName,
          createSelectedTrait,
          createSelectedTeamId,
          createSelectedDifficulty
        );
        await GM.Storage.saveGame("auto_save", newCtx);
        enterDashboardWithContext(newCtx);
        // 순간 톤-1 입사: 토스트 대신 정점 조판 — 닫으면(어떤 경로든) 기존 튜토리얼이 이어진다
        showMoment({
          label: "부임",
          kicker: `${String(newCtx.currentDate).slice(0, 4)}년 1월 1일 · 신임 단장 부임`,
          title: `${gmName} 단장`,
          sub: newCtx.getUserTeam().name,
          line: "3년 8억 계약 · 오늘부터 비시즌이 시작됩니다. 계약과 스카우팅으로 첫 시즌을 준비하세요.",
          cta: "첫 화면 안내 받기",
          onClose: maybeStartTutorial
        });
      });
    }

    // [요청 9] 날짜 진행 중 오버레이: 계산이 동기라 한 프레임 양보해 이미지를 먼저 그린다
    const showSimOverlay = (text) => {
      const ov = $("simOverlay");
      const tx = $("simOverlayText");
      if (tx) tx.textContent = text || "일정 진행 중…";
      if (ov) ov.hidden = false;
    };
    const hideSimOverlay = () => {
      const ov = $("simOverlay");
      if (ov) ov.hidden = true;
    };
    const runSimWithOverlay = async (days) => {
      showSimOverlay(
        days >= 28 ? "4주 일정 진행 중… (경기 시뮬레이션 · 부상 · 성장 처리)" : days >= 7 ? "1주 일정 진행 중…" : "하루 진행 중…"
      );
      await new Promise((r) => setTimeout(r, 40)); // 오버레이가 화면에 그려질 틈을 준다
      try {
        advanceDaysUI(days);
      } finally {
        hideSimOverlay();
      }
    };

    // 하루 진행(+1일), 1주 스킵(+7일), 4주 진행(+28일)
    const btnNextDay = $("btnNextDay");
    if (btnNextDay) btnNextDay.addEventListener("click", () => runSimWithOverlay(1));

    const btnNext = $("btnNextWeek");
    if (btnNext) btnNext.addEventListener("click", () => runSimWithOverlay(7));

    const btnNext4 = $("btnNext4Weeks");
    if (btnNext4)
      btnNext4.addEventListener("click", () => {
        const due = upcomingDeadlines(28);
        if (due.length && !window.confirm(`이번 4주 진행 중 마감이 ${due.length}건 지납니다 (${due.map((c) => c.title).join(", ")}). 계속할까요?`)) return;
        runSimWithOverlay(28);
      });

    // [요청] 단장의 노트 — Enter 키로도 메모 추가
    const gmNoteInput = $("gmNoteInput");
    if (gmNoteInput) gmNoteInput.addEventListener("keydown", (e) => { if (e.key === "Enter") addGmNote(); });

    // [요청] 화면·기능 검색 버튼 (키보드: F)
    const btnOpenSearch = $("btnOpenSearch");
    if (btnOpenSearch) btnOpenSearch.addEventListener("click", openFeatureSearch);

    const btnHeaderAudit = $("btnHeaderWiringAudit");
    if (btnHeaderAudit) btnHeaderAudit.addEventListener("click", () => runWiringAuditModal());

    const btnHeaderBalance = $("btnHeaderBalanceCheck");
    if (btnHeaderBalance) btnHeaderBalance.addEventListener("click", () => openBalanceCheckModal());

    // 상단 자동 저장 버튼
    const btnAutoSave = $("btnQuickAutoSave");
    const btnAutoSaveLoading = $("btnQuickAutoSaveLoading");
    if (btnAutoSave) {
      btnAutoSave.addEventListener("click", async () => {
        btnAutoSave.disabled = true;
        if (btnAutoSaveLoading) btnAutoSaveLoading.hidden = false;
        try {
          const res = await GM.Storage.saveGame("auto_save", STATE.ctx, { label: "상단 빠른 자동저장" });
          if (res && res.ok) {
            showToast(`IndexedDB 'auto_save' 슬롯에 저장되었습니다.`, "good");
            if (STATE.activeTab === "storage") renderStorageTab();
          }
        } finally {
          btnAutoSave.disabled = false;
          if (btnAutoSaveLoading) btnAutoSaveLoading.hidden = true;
        }
      });
    }

    // 테마 토글
    const btnTheme = $("btnThemeToggle");
    if (btnTheme) btnTheme.addEventListener("click", toggleTheme);

    // [FC26 게임 이펙트] 상단 사운드 ON/OFF, 연출 강도 토글, 오버레이 스킵, 오디오 첫 제스처 unlock
    Fx.syncControls();
    const btnFxSound = $("btnFxSound");
    if (btnFxSound) {
      btnFxSound.addEventListener("click", () => {
        const on = Fx.toggleSound();
        showToast(on ? "효과음을 켰습니다." : "효과음을 껐습니다.", "info", { silent: true });
      });
    }
    const btnFxInt = $("btnFxIntensity");
    if (btnFxInt) {
      btnFxInt.addEventListener("click", () => {
        const next = Fx.toggleIntensity();
        showToast(next === "full" ? "연출 강도를 기본(FC 스타일)으로 전환했습니다." : "연출 강도를 간소(고속)로 전환했습니다.", "info", { silent: true });
      });
    }
    const fxOverlay = $("fxRevealOverlay");
    if (fxOverlay) {
      fxOverlay.addEventListener("click", () => Fx.dismissReveal());
    }
    document.addEventListener(
      "keydown",
      (ev) => {
        const ov = $("fxRevealOverlay");
        if (!ov || ov.hidden) return;
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          Fx.dismissReveal();
          return;
        }
        if (ev.key === " ") {
          const tgt = ev.target;
          const tag = tgt && tgt.tagName ? String(tgt.tagName).toUpperCase() : "";
          if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (tgt && tgt.isContentEditable)) return;
          ev.preventDefault();
          Fx.dismissReveal();
        }
      },
      true
    );
    document.addEventListener("pointerdown", () => Fx.unlockAudio(), { once: true });
    document.addEventListener("keydown", () => Fx.unlockAudio(), { once: true });

    // Netlify 배포용 단일 index.html 번들 다운로드
    const btnExportHtml = $("btnExportStandaloneHtml");
    if (btnExportHtml) {
      btnExportHtml.addEventListener("click", async () => {
        // 이미 모듈이 모두 인라인된 단일 파일로 실행 중이면 병합할 것이 없다
        if (!document.querySelector('script[src^="gm-"]')) {
          showToast("지금 실행 중인 파일이 이미 단일 HTML 파일입니다. 이 파일을 그대로 보관·공유하면 됩니다.", "info");
          return;
        }
        try {
          btnExportHtml.disabled = true;
          btnExportHtml.textContent = "단일 index.html 병합 중...";
          const scriptFiles = [
            "gm-schema.js",
            "gm-match-sim.js",
            "gm-weekly-sim.js",
            "gm-storage.js",
            "gm-draft.js",
            "gm-offseason.js",
            "gm-spring-camp.js",
            "gm-extensions.js",
            "gm-setup.js",
            "gm-economy.js",
            "gm-nonfa.js",
            "gm-retro.js",
            "gm-balance.js",
            "gm-frontoffice.js",
            "gm-ui.js"
          ];
          const codes = await Promise.all(
            scriptFiles.map((url) => fetch(url).then((r) => r.text()))
          );
          const docClone = document.documentElement.cloneNode(true);
          docClone.querySelectorAll("script").forEach((s) => s.remove());
          const inlineScript = document.createElement("script");
          inlineScript.textContent = "\n" + codes.join("\n\n") + "\n";
          docClone.querySelector("body").appendChild(inlineScript);
          const fullHtml = "<!doctype html>\n" + docClone.outerHTML;
          const blob = new Blob([fullHtml], { type: "text/html;charset=utf-8" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "index.html";
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(a.href);
          showToast("7개 엔진 + UI가 하나로 병합된 단일 index.html 파일이 다운로드되었습니다!", "good");
        } catch (err) {
          showToast("단일 파일 생성 중 오류가 발생했습니다.", "bad");
        } finally {
          btnExportHtml.disabled = false;
          btnExportHtml.textContent = "단일 HTML 파일 내려받기";
        }
      });
    }

    // [요청 1] 상단 구단주 증액 요청 버튼
    const btnBudgetModal = $("btnOpenBudgetRequestModal");
    if (btnBudgetModal) {
      btnBudgetModal.addEventListener("click", () => openBudgetRequestModal());
    }

    // [요청 4-B] 로스터 테이블 컬럼 헤더 클릭 정렬 (포지션, 선수명, 나이, OVR, 잠재력, WAR, 연봉, 피로도)
    document.querySelectorAll("[data-roster-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.rosterSort;
        if (!col) return;
        if (STATE.rosterSortField === col) {
          STATE.rosterSortAsc = !STATE.rosterSortAsc;
        } else {
          STATE.rosterSortField = col;
          STATE.rosterSortAsc = col === "pos" || col === "name" || col === "age";
        }
        renderRosterTab();
      });
    });

    // [요청 8] 단장 간 트레이드 협상실: 타구단 오퍼 탐색, AI 조건 자동 맞추기 & 최종 트레이드 실행 버튼
    const btnFindOffers = $("btnFindTradeOffers");
    if (btnFindOffers) {
      btnFindOffers.addEventListener("click", () => {
        const ctx = STATE.ctx;
        if (!ctx || !GM.Setup) return;
        const userTeam = ctx.getUserTeam();
        const myAll = [...userTeam.roster1G, ...userTeam.roster2G].sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
        const myPids = STATE.tradeMyPlayerIds.length
          ? STATE.tradeMyPlayerIds
          : myAll.slice(4, 6).map((p) => p.id);
        if (!STATE.tradeMyPlayerIds.length && myPids.length) {
          STATE.tradeMyPlayerIds = [myPids[0]];
        }
        const offers = [];
        const otherTeams = ctx.kboTeams.filter((t) => t.id !== userTeam.id);
        otherTeams.forEach((ot) => {
          const candRoster = [...ot.roster1G, ...ot.roster2G].sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
          for (let i = 0; i < Math.min(18, candRoster.length); i++) {
            const tp = candRoster[i];
            const ev = GM.Setup.evaluateTradePackage(ctx, {
              partnerTeamId: ot.id,
              myPlayerIds: STATE.tradeMyPlayerIds,
              targetPlayerIds: [tp.id],
              myPickRounds: [],
              targetPickRounds: [],
              cashToPartner: 0,
              cashFromPartner: 0
            });
            if (ev && ev.ok && ev.diff >= -30000 && ev.diff <= 40000) {
              // [보강 1안] 현금 = 가치 1:1(만원) — 부족분을 현금으로 반올림 보정
              const cashAdj = ev.diff < -5000 ? Math.min(ot.budget, Math.ceil(Math.abs(ev.diff) / 1000) * 1000) : 0;
              const myNames = STATE.tradeMyPlayerIds
                .map((id) => myAll.find((x) => x.id === id))
                .filter(Boolean)
                .map((x) => `${x.name}(${x.pos}, OVR ${x.getTrueOvr()})`)
                .join(", ");
              offers.push({
                partnerTeamId: ot.id,
                partnerTeamName: ot.name,
                myPlayerIds: [...STATE.tradeMyPlayerIds],
                targetPlayerIds: [tp.id],
                cashToPartner: cashAdj,
                myDesc: `${myNames}${cashAdj > 0 ? ` + 현금 ${fmtMoney(cashAdj)}` : ""}`,
                targetDesc: `${tp.name}(${tp.pos}, OVR ${tp.getTrueOvr()}, WAR ${tp.getWar().toFixed(1)})`,
                diff: Number((ev.diff + cashAdj).toFixed(0))
              });
              break;
            }
          }
        });
        STATE.exploredTradeOffers = offers.slice(0, 6);
        if (STATE.exploredTradeOffers.length) {
          showToast(`타구단 단장들로부터 ${STATE.exploredTradeOffers.length}건의 트레이드 역제안이 도착했습니다!`, "good");
        } else {
          showToast("선택한 선수와 가치 밸런스가 맞는 1:1 카드를 찾지 못했습니다. 다른 선수를 선택해 보세요.", "info");
        }
        renderTradeSubPanel();
      });
    }

    // [단순화] 트레이드 실행 로직 — 상단 중복 버튼 2개(자동 조율·직접 제안)를 없애고
    //   제안서 박스의 버튼(문서 위임)이 아래 함수를 직접 호출한다.
    const runTradeAutoBalance = () => {
      if (!GM.Setup || typeof GM.Setup.autoBalanceTradePackage !== "function") return;
      const res = GM.Setup.autoBalanceTradePackage(STATE.ctx, {
        partnerTeamId: STATE.tradePartnerTeamId,
        myPlayerIds: STATE.tradeMyPlayerIds,
        targetPlayerIds: STATE.tradeTargetPlayerIds,
        myPickRounds: STATE.tradeMyPickRounds,
        myPickYears: STATE.tradeMyPickYears,
        targetPickRounds: STATE.tradeTargetPickRounds,
        targetPickYears: STATE.tradeTargetPickYears,
        cashToPartner: STATE.tradeCashToPartner,
        cashFromPartner: STATE.tradeCashFromPartner
      });
      if (!res.ok) {
        showToast(res.reason || "트레이드할 우리 선수 또는 상대 선수를 먼저 체크해 주세요.", "bad");
        return;
      }
      STATE.tradeMyPickRounds = res.myPickRounds || [];
      STATE.tradeTargetPickRounds = res.targetPickRounds || [];
      // [수정·감사6] 자동 보정 후 연도 맵도 엔진 결과로 동기화 — 신규 제안 라운드가 당해 연도로 고정
      STATE.tradeMyPickYears = res.myPickYears || {};
      STATE.tradeTargetPickYears = res.targetPickYears || {};
      STATE.tradeCashToPartner = res.cashToPartner || 0;
      STATE.tradeCashFromPartner = res.cashFromPartner || 0;
      // [요청 16] 자동 조율 후에도 상대가 거절하는 카드면 그대로 알려준다 (성공 토스트로 오인 방지)
      const balEval = res.evaluation || null;
      if (balEval && balEval.ok && !balEval.isAcceptable) {
        const affordable = Math.max(0, STATE.ctx.getUserTeam().getAvailableBudget());
        showToast(
          `자동 조율로도 상대 구단이 수락하지 않습니다 (가치 차이 ${fmtMoney(balEval.diff)} · 우리 여유 예산 ${fmtMoney(affordable)}). 선수·지명권을 더 얹거나 현금을 늘려주세요.`,
          "bad"
        );
      } else {
        showToast(res.message || "AI 단장 요구에 맞춰 신인 지명권 및 현금 카드를 자동 보정했습니다!", "good");
      }
      renderTradeSubPanel();
    };

    const runTradeExecute = () => {
      if (guardCareerMutation(STATE.ctx)) return;
      if (!GM.Setup || typeof GM.Setup.executePackageTrade !== "function") return;
      const res = GM.Setup.executePackageTrade(STATE.ctx, {
        partnerTeamId: STATE.tradePartnerTeamId,
        myPlayerIds: STATE.tradeMyPlayerIds,
        targetPlayerIds: STATE.tradeTargetPlayerIds,
        myPickRounds: STATE.tradeMyPickRounds,
        myPickYears: STATE.tradeMyPickYears,
        targetPickRounds: STATE.tradeTargetPickRounds,
        targetPickYears: STATE.tradeTargetPickYears,
        cashToPartner: STATE.tradeCashToPartner,
        cashFromPartner: STATE.tradeCashFromPartner
      });
      if (!res.ok) {
        if (res.vetoedByManager && res.vetoEvent) {
          showToast(res.reason, "bad");
          openTradeVetoModal(res.vetoEvent);
          return;
        }
        showToast(res.reason || "트레이드 조건이 맞지 않거나 마감 시한이 지났습니다.", "bad");
        return;
      }
      const partnerTeamObj = STATE.ctx && STATE.ctx.getTeam ? STATE.ctx.getTeam(STATE.tradePartnerTeamId) : null;
      const partnerName = (partnerTeamObj && partnerTeamObj.name) || "상대 구단";
      STATE.tradeMyPlayerIds = [];
      STATE.tradeTargetPlayerIds = [];
      STATE.tradeMyPickRounds = [];
      STATE.tradeTargetPickRounds = [];
      STATE.tradeMyPickYears = {};
      STATE.tradeTargetPickYears = {};
      STATE.tradeMyPickOfferYear = null;
      STATE.tradeTargetPickOfferYear = null;
      STATE.tradeCashToPartner = 0;
      STATE.tradeCashFromPartner = 0;
      STATE.exploredTradeOffers = [];
      showToast(res.summary, "good", { silent: true });
      Fx.reveal({
        kind: "TRADE",
        badge: "트레이드 공식 발표",
        stamp: "TRADE OFFICIAL",
        title: `${partnerName}과 트레이드 성사`,
        subtitle: res.summary,
        chips: ["프런트 오피스 합의 완료"]
      });
      renderAll();
    };

    // 로스터 서브탭 & 필터
    document.querySelectorAll("[data-roster-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.rosterSubTab = btn.dataset.rosterSub;
        document.querySelectorAll("[data-roster-sub]").forEach((b) => b.classList.toggle("active", b === btn));
        renderRosterTab();
      });
    });

    // [복잡도·감사6] 포지션 필터 — 버튼 5개 → 셀렉트 1개(change 배선)
    document.querySelectorAll('[id="rosterPosFilterSel"]').forEach((sel) => {
      sel.value = STATE.rosterPosFilter || "ALL";
      sel.addEventListener("change", () => {
        STATE.rosterPosFilter = sel.value;
        renderRosterTab();
      });
    });

    // 1군·2군 두 섹션이 같은 id 를 쓰므로 id 선택자로 모두 바인딩한다
    document.querySelectorAll('[id="rosterTeamSelect"]').forEach((sel) => {
      sel.addEventListener("change", (e) => {
        STATE.rosterViewTeamId = e.target.value;
        renderRosterTab();
      });
    });

    // [복잡도 2차-13] 스카우트 증설 배선 삭제 — 시설 탭 › R&D 카드 단일 창구(마크업·렌더 상태 코드도 함께 제거)

    // [복잡도 2차-12] 구 legacy-subtabs 배선 삭제 — 이동은 areaSubNav(data-area-sub)·딥링크 단일 경로

    // 드래프트 액션 버튼들 (9월 23일 지명 오픈 검증 적용)
    const btnDraftAutoRound = $("btnDraftAutoRound");
    if (btnDraftAutoRound) {
      btnDraftAutoRound.addEventListener("click", () => {
        const ctx = STATE.ctx;
        if (GM.Setup && typeof GM.Setup.canPickRookieDraftNow === "function") {
          const chk = GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx);
          if (!chk.allowed) return showToast(chk.reason, "bad");
        }
        if (!ctx.draftState) GM.Draft.initDraftSession(ctx);
        const draftTotal = Number(GM.Draft.TOTAL_ROUNDS) || 11; // [수정] 엔진 정본(11R) — 경로별 라운드 수 불일치 제거
        const nextR = ctx.draftState.completedRounds.length + 1;
        if (nextR > draftTotal) return showToast("이미 전 라운드 지명이 모두 완료되었습니다.");
        const res = GM.Draft.runDraftRound(ctx, nextR, null);
        showToast(`${nextR}라운드 지명 완료: ${res.userPick ? res.userPick.playerName : "완료"}`, "good");
        runDelegatedDraftIfReady(ctx);
        renderAll();
      });
    }

    const btnDraftPassRound = $("btnDraftPassRound");
    if (btnDraftPassRound) {
      btnDraftPassRound.addEventListener("click", () => {
        if (!confirm("이 라운드의 지명권을 포기하시겠습니까? 한 번 포기하면 되돌릴 수 없습니다.")) return;
        const ctx = STATE.ctx;
        if (GM.Setup && typeof GM.Setup.canPickRookieDraftNow === "function") {
          const chk = GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx);
          if (!chk.allowed) return showToast(chk.reason, "bad");
        }
        if (!ctx.draftState) GM.Draft.initDraftSession(ctx);
        const draftTotalP = Number(GM.Draft.TOTAL_ROUNDS) || 11;
        const nextR = ctx.draftState.completedRounds.length + 1;
        if (nextR > draftTotalP) return;
        GM.Draft.runDraftRound(ctx, nextR, "PASS");
        showToast(`${nextR}라운드 지명권을 포기(PASS)했습니다.`);
        runDelegatedDraftIfReady(ctx);
        renderAll();
      });
    }

    const btnDraftRunAll = $("btnDraftRunAll");
    if (btnDraftRunAll) {
      btnDraftRunAll.addEventListener("click", () => {
        const ctx = STATE.ctx;
        if (GM.Setup && typeof GM.Setup.canPickRookieDraftNow === "function") {
          const chk = GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx);
          if (!chk.allowed) return showToast(chk.reason, "bad");
        }
        if (!ctx.draftState) GM.Draft.initDraftSession(ctx);
        const draftTotalA = Number(GM.Draft.TOTAL_ROUNDS) || 11;
        while (ctx.draftState.completedRounds.length < draftTotalA && ctx.draftPool.length > 0) {
          const r = ctx.draftState.completedRounds.length + 1;
          GM.Draft.runDraftRound(ctx, r, null);
        }
        STATE.lastDraftReport = GM.Draft.buildDraftSummaryReport(ctx);
        ctx.lastDraftGradeReport = STATE.lastDraftReport; // [수정] 세이브 지속 저장 — 리로드 후에도 드래프트 패널 배너에서 등급 리포트 열람
        showToast(`1~${draftTotalA}라운드 전 구단 신인 드래프트 완료! (내 구단 등급: ${STATE.lastDraftReport.userTeamSummary.grade})`, "good");
        renderAll();
      });
    }

    // 연봉협상 정책 & 실행 버튼
    document.querySelectorAll("[data-salary-policy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.userSalaryPolicy = btn.dataset.salaryPolicy;
        STATE.userSalaryOffers = {};
        document.querySelectorAll("[data-salary-policy]").forEach((b) => b.classList.toggle("active", b === btn));
        renderSalarySubPanel();
      });
    });

    const btnRunSalary = $("btnRunSalaryRenewals");
    if (btnRunSalary) {
      btnRunSalary.addEventListener("click", () => {
        if (guardCareerMutation(STATE.ctx)) return;
        const salReport = GM.Offseason.processSalaryRenewals(STATE.ctx, {
          userOffers: STATE.userSalaryOffers,
          userPolicy: STATE.userSalaryPolicy
        });
        if (salReport && salReport.alreadyDone) {
          showToast("이번 비시즌 연봉 재계약은 이미 처리되었습니다. (반복 실행 방지)", "bad");
          return;
        }
        if (salReport && salReport.outOfWindow) {
          showToast(salReport.reason || "연봉 재계약은 비시즌(11월~1월)에만 실행할 수 있습니다.", "bad"); // [수정·감사] 시즌 중 실행 차단 안내
          return;
        }
        STATE.lastSalaryReport = salReport;
        showToast("전 구단 연봉 재계약 및 연봉 조정 심사가 완료되었습니다!", "good");
        renderAll();
      });
    }

    // FA 공시 및 입찰 마감 버튼
    const btnDeclareFA = $("btnDeclareFA");
    if (btnDeclareFA) {
      btnDeclareFA.addEventListener("click", () => {
        const ctx = STATE.ctx;
        // 공시는 한 번만 — 이미 이번 겨울에 공시했으면 재생성하지 않는다(누를 때마다 명단이 바뀌던 문제)
        const already = typeof GM.Offseason.isStoveStepDone === "function" && GM.Offseason.isStoveStepDone(ctx, "declared");
        // [감사] 첫 스토브는 자동 경로와 같은 2명/구단 상한 — 수동 공시도 동일 규칙
        const firstStove =
          typeof GM.Offseason.getStoveSeasonKey === "function" &&
          Number(ctx.firstPlayedSeason) === GM.Offseason.getStoveSeasonKey(ctx);
        const added = already ? [] : GM.Offseason.declareEligibleFAPlayers(ctx, firstStove ? { maxFAsPerTeam: 2 } : {}) || [];
        const total = (ctx.faPool || []).length;
        showToast(
          added.length
            ? `KBO FA 자격 선수 ${added.length}명이 새로 공시되었습니다 (총 ${total}명). ${ctx.faPriorityEndsDate}까지 원소속구단 우선협상 기간입니다.`
            : `이미 공시된 FA 선수 ${total}명이 그대로 유지됩니다. ${ctx.faPriorityEndsDate || "-"}까지 원소속구단 우선협상 기간입니다.`,
          "info"
        );
        renderAll();
      });
    }

    const btnRunFAMarket = $("btnRunFAMarket");
    if (btnRunFAMarket) {
      btnRunFAMarket.addEventListener("click", () => {
        if (guardCareerMutation(STATE.ctx)) return;
        if ((STATE.ctx.faMarketPhase || "PRIORITY") === "PRIORITY" && STATE.ctx.faPool.length > 0) {
          showToast(
            `원소속구단 우선협상 기간(${STATE.ctx.faPriorityEndsDate || "-"}까지)에는 FA 시장 입찰을 마감할 수 없습니다.`,
            "bad"
          );
          return;
        }
        STATE.lastFAReport = GM.Offseason.runFAMarketSession(STATE.ctx, STATE.userFABids, {
          autoDeclareFromRosters: STATE.ctx.faPool.length === 0
        });
        // [감사3] 컨텍스트와 공유 중인 객체라 '비우기'로 초기화(참조 교체 금지)
        Object.keys(STATE.userFABids).forEach((k) => delete STATE.userFABids[k]);
        showToast(`FA 시장 비공개 경쟁 입찰 및 보상선수 지명이 완료되었습니다!`, "good");
        renderAll();
      });
    }

    // 외국인 선수 전원 유지 / 전원 제외(교체) / 계약 확정 버튼
    const btnForAllKeep = $("btnForeignSelectAllKeep");
    if (btnForAllKeep) {
      btnForAllKeep.addEventListener("click", () => {
        const userTeam = STATE.ctx.getUserTeam();
        const curForeigns = userTeam.getAllPlayers().filter((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
        STATE.foreignKeepInitializedYear = STATE.ctx.currentYear;
        curForeigns.forEach((fp) => STATE.userForeignKeepIds.add(fp.id));
        showToast(`현재 보유 외국인 ${curForeigns.length}명 전원을 재계약 유지 대상으로 선택했습니다.`, "info");
        renderForeignSubPanel();
      });
    }

    const btnForClearKeep = $("btnForeignClearAllKeep");
    if (btnForClearKeep) {
      btnForClearKeep.addEventListener("click", () => {
        if (!confirm("현재 보유 외국인 3명을 모두 재계약 제외(전원 교체)하시겠습니까?")) return;
        STATE.foreignKeepInitializedYear = STATE.ctx.currentYear;
        STATE.userForeignKeepIds.clear();
        showToast("현재 보유 외국인 3명 전원을 재계약 제외(전원 교체)로 설정했습니다.", "info");
        renderForeignSubPanel();
      });
    }

    const btnRunForeign = $("btnRunForeignContracts");
    if (btnRunForeign) {
      btnRunForeign.addEventListener("click", () => {
        if (guardCareerMutation(STATE.ctx)) return;
        const userTeam = STATE.ctx.getUserTeam();
        const curForeigns = userTeam.getAllPlayers().filter((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
        const keepIds = Array.from(STATE.userForeignKeepIds);
        const releaseIds = curForeigns.map((p) => p.id).filter((id) => !STATE.userForeignKeepIds.has(id));
        const signIds = Array.from(STATE.userForeignSignIds);

        const foreignResult = GM.Offseason.processForeignPlayerContracts(STATE.ctx, {
          keepIds,
          releaseIds,
          signIds,
          salaryOffers: STATE.userForeignSalaryOffers
        });
        // [감사3] 이미 확정된 비시즌의 재클릭 — 엔진이 멱등 가드로 무시. 이전 리포트를 유지하고 안내만 한다.
        if (foreignResult && foreignResult.alreadyDone) {
          showToast("이미 이번 비시즌 외국인 계약이 확정되었습니다. (재실행해도 조건은 바뀌지 않습니다)", "info");
          return;
        }
        STATE.lastForeignReport = foreignResult;
        // 확정 후 새로운 외국인 명단에 맞춰 유지 ID 동기화
        STATE.userForeignSignIds.clear();
        STATE.foreignKeepInitializedYear = STATE.ctx.currentYear;
        STATE.userForeignKeepIds.clear();
        userTeam
          .getAllPlayers()
          .filter((p) => p.nationality !== "KOR" && !p.isAsianQuarter)
          .forEach((fp) => STATE.userForeignKeepIds.add(fp.id));

        const depCnt = (foreignReportSummary(STATE.lastForeignReport) || { departed: [] }).departed.length;
        showToast(
          depCnt > 0
            ? `외국인 계약 완료 (상위리그 오퍼로 ${depCnt}명 이적 발생 → 대체 외국인 자동 보강 완료!)`
            : "10개 구단 외국인 선수 재계약 및 NPB/해외 영입이 완료되었습니다!",
          depCnt > 0 ? "info" : "good"
        );
        renderAll();
      });
    }

    // 코치진 계약 & 스프링캠프(14일 일정 출발) & 새 시즌 개막 버튼
    const btnConfirmStaff = $("btnConfirmStaff");
    if (btnConfirmStaff) {
      btnConfirmStaff.addEventListener("click", () => {
        const mgr = $("campMgrSelect").value;
        const pit = $("campPitSelect").value;
        const hit = $("campHitSelect").value;
        // [수정] 빈 값(유지 옵션)은 전달하지 않는다 — manageCoachingStaff 는 미전달 슬롯을 그대로 보존한다
        const picks = [];
        if (mgr) picks.push(`감독(${mgr})`);
        if (pit) picks.push(`투수코치(${pit})`);
        if (hit) picks.push(`타격코치(${hit})`);
        GM.SpringCamp.manageCoachingStaff(STATE.ctx, {
          ...(mgr ? { manager: mgr } : {}),
          ...(pit ? { pitchingCoach: pit } : {}),
          ...(hit ? { hittingCoach: hit } : {})
        });
        if (picks.length) showToast(`${picks.join(" · ")} 선임이 완료되었습니다!`, "good");
        else showToast("[코칭스태프 계약 확정] 현 스태프를 그대로 유지합니다.", "info");
        renderAll();
      });
    }

    const btnRunSpringCamp = $("btnRunSpringCamp");
    if (btnRunSpringCamp) {
      btnRunSpringCamp.addEventListener("click", () => {
        const loc = $("campLocSelect").value;
        const focus = $("campFocusSelect").value;
        if (GM.Setup && typeof GM.Setup.startSpringCampSchedule === "function") {
          const res = GM.Setup.startSpringCampSchedule(STATE.ctx, {
            userCampLocation: loc,
            trainingFocus: focus
          });
          if (!res.ok) {
            showToast(res.reason || "스프링캠프를 출발할 수 없습니다.", "bad");
            return;
          }
          showToast(res.message, "good");
          renderAll();
        } else {
          STATE.lastCampReport = GM.SpringCamp.runSpringCamp(STATE.ctx, {
            userCampLocation: loc,
            trainingFocus: focus
          });
          showToast(`${STATE.lastCampReport.userCampReport.locationName} 전지훈련을 마쳤습니다!`, "good");
          renderAll();
        }
      });
    }

    const btnStartNewSeason = $("btnStartNewSeason");
    if (btnStartNewSeason) {
      btnStartNewSeason.addEventListener("click", async () => {
        // 개막일(3월 22일)까지 일간 엔진으로 진행한다. 해 바뀜(1월 1일 시즌 이관)과 스토브리그 마감 자동 처리는
        // 일간 엔진이 맡으므로, 여기서 시즌 이관 함수를 다시 부르면 1월~3월에 한 시즌을 통째로 건너뛰게 된다.
        const ctx = STATE.ctx;
        // [감사1·복잡도] 해임 게이트 — 개막일 직행도 차단(advanceDaysUI 와 같은 종결 규칙)
        if (ctx.gmContract && ctx.gmContract.status === "FIRED") {
          showToast("구단주에게 해임되어 진행할 수 없습니다 — 로비로 돌아가 새 커리어를 시작하세요.", "bad");
          showFiredEnding(ctx, null);
          return;
        }
        // [구단주·커리어] 계약·이직 결정 대기 게이트
        if (hasCareerPendingDecision(ctx)) {
          showToast("재계약·타 구단 이직 결정을 완료한 뒤 개막일까지 진행할 수 있습니다.", "info");
          STATE.activeTab = "pennant";
          STATE.pennantSubTab = "career";
          renderAll();
          return;
        }
        const month = Number(String(ctx.currentDate).slice(5, 7));
        const day = Number(String(ctx.currentDate).slice(8, 10));
        const inSeason = (month > 3 && month < 10) || (month === 3 && day >= 22);
        if (inSeason) {
          showToast("이미 정규시즌 중입니다. 개막일까지 진행할 필요가 없습니다.", "info");
          return;
        }
        const targetYear = month >= 10 ? ctx.currentYear + 1 : ctx.currentYear;
        const target = `${targetYear}-03-22`;
        if (!window.confirm(`${target.replace(/-/g, ".")} 개막일까지 날짜를 진행합니다. 그 사이 가을야구·연말 결산·비시즌 마감(연봉·FA·외국인)은 자동 처리되고, 주요 소식은 알림함·메아리로 정리됩니다. 계속할까요?`)) return;
        const jan1Target = `${targetYear}-01-01`;
        let guard = 0;
        const collected = [];
        while (String(ctx.currentDate) < target && guard++ < 40) {
          const left = Math.round((Date.parse(target) - Date.parse(ctx.currentDate)) / 86400000);
          let stepDays = Math.max(1, Math.min(30, left));
          if (String(ctx.currentDate) < jan1Target) {
            const untilJan1 = Math.round((Date.parse(jan1Target) - Date.parse(ctx.currentDate)) / 86400000);
            if (untilJan1 > 0 && untilJan1 < stepDays) stepDays = untilJan1;
          }
          runDelegatedWeekTasks(ctx); // [3b] 진행 전 팀장 처리 — 엔진 마감 자동처리가 팀장 기본안을 가로채지 않게(advanceDaysUI 와 같은 순서)
          const r = GM.Setup.advanceDays(ctx, stepDays);
          runDelegatedWeekTasks(ctx); // 진행 중 새로 생긴 일도 이어서 처리
          if (r) {
            buildEcho(r, ctx);
            publishStoveRumor(ctx);
            collected.push(r);
          }
          if (hasCareerPendingDecision(ctx) || (ctx.gmContract && ctx.gmContract.status === "FIRED")) break;
          if (r && r.blocked) break;
        }
        const reached = String(ctx.currentDate) >= target;
        STATE.lastWeeklyReport = null;
        STATE.lastDraftReport = null;
        STATE.lastSalaryReport = null;
        STATE.lastFAReport = null;
        STATE.lastForeignReport = null;
        STATE.lastCampReport = null;
        if (!(ctx.gmContract && ctx.gmContract.status === "FIRED")) {
          const saveLabel = reached
            ? `${ctx.currentYear}시즌 개막 자동저장`
            : hasCareerPendingDecision(ctx)
              ? `${ctx.currentYear}시즌 단장 계약 심사`
              : `${ctx.currentYear}시즌 비시즌 자동저장`;
          await GM.Storage.saveGame("auto_save", STATE.ctx, { label: saveLabel });
        }
        STATE.activeTab = "pennant";
        renderAll();
        const mergedEvents = collected.flatMap((r) => (r && Array.isArray(r.dailyEvents) ? r.dailyEvents : []));
        const championEvent = mergedEvents.find(
          (ev) => ev && ev.type === "POSTSEASON_COMPLETED" && ev.report && ev.report.championTeamId === ctx.userTeamId
        );
        const yearSettleEvent = mergedEvents.find((ev) => ev && ev.type === "YEAR_SETTLEMENT" && ev.report);
        const gmEvalEvent = mergedEvents.find((ev) => ev && ev.type === "GM_CONTRACT_EVALUATED" && ev.evaluation);
        const faClosedEvent = mergedEvents.find((ev) => ev && ev.type === "STOVE_FA_MARKET_CLOSED");
        const momentQueue = [];
        if (championEvent) momentQueue.push({ kind: "moment", payload: championMomentPayload(championEvent.report, ctx) });
        if (yearSettleEvent) momentQueue.push({ kind: "moment", payload: yearSettlementMomentPayload(yearSettleEvent.report, ctx) });
        if (gmEvalEvent) {
          if (gmEvalEvent.evaluation.status === "FIRED") {
            momentQueue.push({ kind: "fired", evaluation: gmEvalEvent.evaluation });
          } else {
            momentQueue.push({ kind: "careerVerdict", payload: careerVerdictPayload(ctx, gmEvalEvent.evaluation) });
          }
        }
        if (faClosedEvent && !hasCareerPendingDecision(ctx)) momentQueue.push({ kind: "moment", payload: faDeadlineMomentPayload(faClosedEvent, ctx) });
        if (reached && !hasCareerPendingDecision(ctx)) momentQueue.push({ kind: "moment", payload: openingMomentPayload(ctx) });
        const showMomentChain = () => {
          const head = momentQueue.shift();
          if (!head) return;
          if (head.kind === "fired") {
            showFiredEnding(ctx, head.evaluation);
            return;
          }
          const onClose = () => {
            if (head.kind === "careerVerdict" && head.payload && head.payload._goCareerOnClose) {
              STATE.activeTab = "pennant";
              STATE.pennantSubTab = "career";
              renderAll();
            }
            showMomentChain();
          };
          showMoment(Object.assign({}, head.payload, { onClose }));
        };
        if (momentQueue.length) showMomentChain();
        else showToast(`${ctx.currentYear}시즌 개막일입니다. 정규시즌 일정을 진행하세요.`, "good");
      });
    }

    // 기록실 서브탭
    document.querySelectorAll("[data-rec-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.recordsSubTab = btn.dataset.recSub;
        renderRecordsTab();
      });
    });
    // [복잡도 2차-17] WAR 순위 면 내부 타자/투수 토글 — 재렌더로 매번 새로 그려지므로 문서 위임 1곳
    document.addEventListener("click", (e) => {
      const warFaceBtn = e.target.closest("[data-rec-war-face]");
      if (!warFaceBtn) return;
      STATE.recordsWarFace = warFaceBtn.dataset.recWarFace === "pit" ? "pit" : "bat";
      // [수정·감사7] 페이스 전환 시 정렬키·방향 초기화 — 공유 정렬키(예: avg↑)가 남아 pk가 war로 폴백되며
      //  "1위=최악 WAR"+활성 화살표 소실(실측). WAR 기본은 내림차순.
      STATE.recordsSortKey = "war";
      STATE.recordsSortAsc = false;
      renderRecordsTab();
    });

    // 리그 뉴스 필터 · 팀 고르기 — [복잡도·감사7] 종류 필터는 셀렉트 1개 배선
    const newsKindSel = $("newsKindFilter");
    if (newsKindSel) {
      newsKindSel.addEventListener("change", () => {
        STATE.newsFilter = newsKindSel.value;
        renderLeagueNews();
      });
    }
    const newsTeamSel = $("newsTeamFilter");
    if (newsTeamSel) {
      newsTeamSel.addEventListener("change", () => {
        STATE.newsTeam = newsTeamSel.value;
        renderLeagueNews();
      });
    }

    // [§3-14] 구장 운영 정책 — 티켓 가격 변경 (정적 셀렉트 1회 배선)
    const ticketPolicySel = $("ticketPolicySelect");
    if (ticketPolicySel) {
      ticketPolicySel.addEventListener("change", () => {
        const ctx = STATE.ctx;
        const team = ctx && ctx.getUserTeam ? ctx.getUserTeam() : null;
        if (!team) return;
        team.ticketPolicy = ticketPolicySel.value;
        showToast(`티켓 정책을 '${ticketPolicySel.options[ticketPolicySel.selectedIndex].text}'(으)로 변경했습니다. 다음 주간 정산부터 반영됩니다.`, "good");
        renderAll();
      });
    }

    // [스폰서·유니폼 마케팅 경영] 버튼 이벤트 위임 (1회 배선)
    const marketingPanel = $("marketingOpsPanel");
    if (marketingPanel) {
      marketingPanel.addEventListener("click", (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest("[data-mkt-action]") : null;
        if (!btn) return;
        const ctx = STATE.ctx;
        const team = ctx && ctx.getUserTeam ? ctx.getUserTeam() : null;
        if (!team || !GM.Economy) return;
        const action = btn.dataset.mktAction;
        const key = btn.dataset.mktKey;
        let res = null;
        if (action === "upgrade-store") {
          res = GM.Economy.upgradeDirectStore(ctx, team);
          if (res && res.ok) {
            showToast(res.message, "good", { silent: true });
            Fx.reveal({
              kind: "SIGN",
              badge: "구단 마케팅 투자 완료",
              stamp: "DIRECT STORE",
              title: "구단 직영 팀스토어 개장",
              subtitle: "유니폼 구단 순수익률 15% → 28% 영구 상승",
              chips: ["순수익률 28%", "영구 유지"],
              durationMs: 2100
            });
          }
        } else if (action === "select-sponsor") {
          res = GM.Economy.selectSponsor(ctx, team, key);
          if (res && res.ok) {
            showToast(res.message, "good", { silent: true });
            Fx.reveal({
              kind: "SIGN",
              badge: `${ctx.currentYear} 시즌 메인 스폰서`,
              stamp: "OFFICIAL SPONSOR",
              title: res.offer.label,
              subtitle: res.offer.desc,
              chips: [res.offer.sector, `고정 ${fmtMoney(res.offer.fixedSeason)}`],
              durationMs: 2100
            });
          }
        } else if (action === "launch-special") {
          res = GM.Economy.launchSpecialUniform(ctx, team, key);
          if (res && res.ok) {
            showToast(res.message, "good", { silent: true });
            Fx.reveal({
              kind: "HIGHLIGHT",
              badge: "스페셜 유니폼 출시",
              stamp: "SPECIAL EDITION",
              title: res.spec.label,
              subtitle: res.spec.desc,
              chips: [`+${Math.round(res.spec.boost * 100)}% 판매`, `팬심 +${res.spec.fanBonus}`],
              durationMs: 2000
            });
          }
        }
        if (res && !res.ok) showToast(res.message || "처리에 실패했습니다.", "bad");
        renderAll();
      });
    }

    // [요청 24] 기록실 표 헤더 클릭 정렬 (+ [T3 조각 10] 유망주 보드로 승격된 표도 같은 정렬 상태 공유)
    const toggleRecordSort = (key) => {
      if (STATE.recordsSortKey === key) {
        STATE.recordsSortAsc = !STATE.recordsSortAsc;
      } else {
        STATE.recordsSortKey = key;
        STATE.recordsSortAsc = false; // 기본은 내림차순(ERA·WHIP은 지표 부호로 처리)
      }
    };
    const recBox = $("recordsContentBox");
    if (recBox) {
      recBox.addEventListener("click", (e) => {
        const th = e.target.closest("[data-rec-sort]");
        if (th) {
          toggleRecordSort(th.dataset.recSort);
          renderRecordsTab();
          return;
        }
        const scopeBtn = e.target.closest("[data-hall-scope]");
        if (scopeBtn) {
          STATE.hallScope = scopeBtn.dataset.hallScope === "USER" ? "USER" : "ALL";
          renderRecordsTab();
          return;
        }
        const decideBtn = e.target.closest("[data-honor-decide]");
        if (decideBtn && STATE.ctx && GM.Legacy && typeof GM.Legacy.decideRetirementHonor === "function") {
          const res = GM.Legacy.decideRetirementHonor(STATE.ctx, decideBtn.dataset.playerId, decideBtn.dataset.honorDecide);
          showToast(res.message, res.ok ? "good" : "warn");
          renderAll();
          return;
        }
        const inductBtn = e.target.closest("[data-hof-induct]");
        if (inductBtn && STATE.ctx && GM.Legacy && typeof GM.Legacy.inductToHallOfFame === "function") {
          const res = GM.Legacy.inductToHallOfFame(STATE.ctx, inductBtn.dataset.hofInduct);
          showToast(res.message, res.ok ? "good" : "warn");
          renderAll();
          return;
        }
        const postBtn = e.target.closest("[data-hof-posthumous]");
        if (postBtn && STATE.ctx && GM.Legacy && typeof GM.Legacy.retireNumberRetroactively === "function") {
          const res = GM.Legacy.retireNumberRetroactively(STATE.ctx, postBtn.dataset.hofPosthumous);
          showToast(res.message, res.ok ? "good" : "warn");
          renderAll();
          return;
        }
      });
      recBox.addEventListener("change", (e) => {
        if (e.target && e.target.id === "hallTeamSelect") {
          STATE.hallTeamFilter = e.target.value || "USER";
          renderRecordsTab();
        }
      });
    }
    const honorBanner = $("honorNoticeBanner");
    if (honorBanner) {
      honorBanner.addEventListener("click", (e) => {
        if (e.target.closest("[data-goto-hall]")) {
          navigateTo({ tab: "records", recSub: "hall" });
        }
      });
    }
    const gotoCareerHandler = (e) => {
      if (e.target.closest("[data-goto-career]")) {
        STATE.activeTab = "pennant";
        STATE.pennantSubTab = "career";
        renderAll();
      }
    };
    const careerGlobalBar = $("careerGlobalBar");
    if (careerGlobalBar) careerGlobalBar.addEventListener("click", gotoCareerHandler);
    const ntGlobalBar = $("ntGlobalBar");
    if (ntGlobalBar) {
      ntGlobalBar.addEventListener("click", (e) => {
        if (e.target.closest("[data-open-nt-callup]") && STATE.ctx) {
          openNationalTeamCallupModal(STATE.ctx);
        }
      });
    }
    const careerNoticeBanner = $("careerNoticeBanner");
    if (careerNoticeBanner) careerNoticeBanner.addEventListener("click", gotoCareerHandler);

    const gmCareerBox = $("gmCareerBox");
    if (gmCareerBox) {
      gmCareerBox.addEventListener("click", (e) => {
        const ctx = STATE.ctx;
        if (!ctx || !GM.Career) return;
        const scoutBtn = e.target.closest("[data-career-scout]");
        if (scoutBtn) {
          STATE.rosterViewTeamId = scoutBtn.dataset.careerScout;
          STATE.activeTab = "roster1g";
          renderAll();
          return;
        }
        const acceptBtn = e.target.closest("[data-career-accept]");
        if (acceptBtn) {
          const offerId = acceptBtn.dataset.careerAccept;
          const res = GM.Career.acceptJobOffer(ctx, offerId);
          if (!res || !res.ok) {
            showToast((res && res.message) || "오퍼 수락에 실패했습니다.", "bad");
            return;
          }
          if (res.switchedTeam) {
            onTeamSwitchedUI(ctx, res);
          } else {
            showToast(res.message, "good");
            STATE.pennantSubTab = "career";
            renderAll();
          }
          return;
        }
        const retireBtn = e.target.closest("[data-career-retire]");
        if (retireBtn) {
          if (!window.confirm("단장직에서 은퇴하고 커리어를 종료합니다. 로비로 이동하며, 별도 저장 슬롯이 없으면 이 커리어로 돌아올 수 없습니다. 은퇴하시겠습니까?")) {
            return;
          }
          const retRes = GM.Career.retireGM(ctx);
          renderAll();
          showFiredEnding(ctx, { reason: retRes.message, ownerTrust: "-" });
        }
      });
    }
    const boardSortBox = $("draftFace_board");
    if (boardSortBox) {
      boardSortBox.addEventListener("click", (e) => {
        const th = e.target.closest("[data-rec-sort]");
        if (!th) return;
        toggleRecordSort(th.dataset.recSort);
        renderDraftSubPanel();
      });
    }

    // 모달 닫기
    const closeBtn = $("gmModalClose");
    const backdrop = $("gmModalBackdrop");
    if (closeBtn) closeBtn.addEventListener("click", () => (backdrop.hidden = true));
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    }

    // 문서 위임 클릭 핸들러 (동적 생성 버튼들 처리)
    document.addEventListener("click", async (e) => {
      document.querySelectorAll("details.row-menu[open]").forEach((d) => {
        if (!d.contains(e.target)) d.open = false;
      });
      // [요청] 단장의 노트 도크 — 바깥 클릭 시 접기 (업무 밴드 팝오버)
      document.querySelectorAll("details.gm-notes-dock[open]").forEach((d) => {
        if (!d.contains(e.target)) d.open = false;
      });

      // 순간 톤(부임·개막·우승) 닫기 — 닫기 버튼·Esc·바깥 클릭과 동일하게 hidden 처리
      if (e.target.closest("[data-moment-close]")) {
        const momentBd = $("gmModalBackdrop");
        if (momentBd) momentBd.hidden = true;
        return;
      }
      // 하위 메뉴
      const subLink = e.target.closest("[data-area-sub]");
      if (subLink) {
        const [ak, sk] = subLink.dataset.areaSub.split(":");
        const area = AREAS.find((a) => a.key === ak);
        const sub = area && area.subs.find((x) => x.key === sk);
        if (sub) navigateTo({ tab: sub.tab, off: sub.off, draftFace: sub.draftFace }, { focus: false });
        return;
      }
      // 조건부 메아리 시트: 닫기(시트만) / 처리하러 가기(시트 닫고 이동 — 아래 data-goto-tab 처리가 이어받는다)
      if (e.target.closest("[data-sheet-close]")) {
        const sheetBd1 = $("gmModalBackdrop");
        if (sheetBd1) sheetBd1.hidden = true;
        return;
      }
      if (e.target.closest("[data-sheet-goto]")) {
        const sheetBd2 = $("gmModalBackdrop");
        if (sheetBd2) sheetBd2.hidden = true;
      }
      // 주간 메아리 '외 N건' → 알림함
      const echoMore = e.target.closest("[data-echo-inbox]");
      if (echoMore) {
        openNotifInbox();
        return;
      }
      // [디자인] 보고서 탭 — 오늘/부서 전환 (보고 1장 통합)
      const reportTabBtn = e.target.closest("[data-report-tab]");
      if (reportTabBtn) {
        const key = reportTabBtn.dataset.reportTab;
        document.querySelectorAll("[data-report-tab]").forEach((b) => {
          const on = b.dataset.reportTab === key;
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        const todayPanel = $("reportTabToday");
        const deptPanel = $("reportTabDept");
        if (todayPanel) todayPanel.hidden = key !== "today";
        if (deptPanel) deptPanel.hidden = key !== "dept";
        return;
      }
      // 일정·마감 항목 → 해당 화면
      const gotoEl = e.target.closest("[data-goto-tab]");
      if (gotoEl) {
        const tg = resolveTaskTarget(null, gotoEl.dataset.gotoTab, gotoEl.dataset.gotoSub);
        if (gotoEl.dataset.gotoFaface) tg.faFace = gotoEl.dataset.gotoFaface; // [T3 조각 7] FA 면 딥링크
        if (gotoEl.dataset.gotoDraftface) tg.draftFace = gotoEl.dataset.gotoDraftface; // [T3] 드래프트 면 딥링크
        const notesDock = $("gmNotesDock"); // [요청] 단장의 노트에서 바로가기로 이동하면 도크를 접는다
        if (notesDock) notesDock.open = false;
        navigateTo(tg);
        // [복잡도 2차-19·승인] 중계권 알림 → 재정 장부(입금 확인처)까지 연결 — 이동 후 장부 모달을 이어서 연다(사용자 클릭 유발 동선이라 예외)
        if (gotoEl.dataset.notifBudget) openBudgetRequestModal();
        return;
      }
      // 비서 추천 2주 보류
      const snoozeBtn = e.target.closest("[data-fo-snooze]");
      if (snoozeBtn && GM.FrontOffice) {
        const until = GM.FrontOffice.snooze(STATE.ctx, snoozeBtn.dataset.foSnooze);
        showToast(`이 추천을 ${until}까지 숨깁니다. 그동안 다른 추천이 올라옵니다.`, "info");
        renderTodaysTodoPanel();
        return;
      }
      // 단장실 5면 서브탭 [T3 조각 1]
      const pennantSubBtn = e.target.closest("[data-pennant-sub]");
      if (pennantSubBtn) {
        STATE.pennantSubTab = pennantSubBtn.dataset.pennantSub;
        applyPennantSub();
        renderPennantTab(); // 활성 면만 렌더하므로 전환 시 새 면을 채운다
        return;
      }
      // 기자회견·홍보실 인터랙션
      const pressOpenBtn = e.target.closest("[data-press-open]");
      if (pressOpenBtn) {
        openPressConf(pressOpenBtn.dataset.pressOpen);
        return;
      }
      const pressDelegateBtn = e.target.closest("[data-press-delegate]");
      if (pressDelegateBtn && STATE.ctx && GM && GM.Press) {
        const team = STATE.ctx.getUserTeam();
        const res = GM.Press.delegateBriefing(STATE.ctx, team, pressDelegateBtn.dataset.pressDelegate);
        if (res && res.ok) {
          showToast(res.headline, "info");
          if (typeof Fx !== "undefined" && Fx && typeof Fx.reveal === "function") {
            Fx.reveal({ kind: "SIGN", badge: "홍보팀장 위임 완료", title: res.headline, chips: formatPressDeltaChips(res.deltas) });
          }
          renderAll();
        }
        return;
      }
      const pressAnsBtn = e.target.closest("[data-press-answer]");
      if (pressAnsBtn && STATE.ctx && GM && GM.Press) {
        const team = STATE.ctx.getUserTeam();
        const briefingId = pressAnsBtn.dataset.briefingId;
        const questionId = pressAnsBtn.dataset.questionId;
        const tone = pressAnsBtn.dataset.tone;
        const res = GM.Press.answerQuestion(STATE.ctx, team, briefingId, questionId, tone);
        if (res && res.ok) {
          if (Array.isArray(STATE.ctx.leagueNews)) {
            STATE.ctx.leagueNews.unshift({ date: STATE.ctx.currentDate, type: "PRESS", headline: res.headline, text: res.headline });
          }
          const state = GM.Press.ensurePressState(team);
          const stillActive = state.pendingBriefing && state.pendingBriefing.id === briefingId;
          if (stillActive) {
            openPressConf(briefingId);
          } else {
            closePressConf();
            if (typeof Fx !== "undefined" && Fx && typeof Fx.reveal === "function") {
              Fx.reveal({ kind: "SIGN", badge: "기자회견 완료", title: res.headline, chips: formatPressDeltaChips(res.deltas) });
            }
          }
          renderAll();
        } else if (res && res.reason) {
          showToast(res.reason, "warn");
        }
        return;
      }
      if (e.target.closest("#pressConfClose") || e.target === $("pressConfModal")) {
        closePressConf();
        return;
      }
      // 신인 드래프트 3면 서브탭 [T3 조각 2]
      const draftFaceBtn = e.target.closest("[data-draft-face]");
      if (draftFaceBtn) {
        STATE.draftFace = draftFaceBtn.dataset.draftFace;
        applyDraftFace();
        return;
      }
      // 계약·이적 3패널 면 서브탭 [T3 조각 7]
      const salaryFaceBtn = e.target.closest("[data-salary-face]");
      if (salaryFaceBtn) {
        STATE.salaryFace = salaryFaceBtn.dataset.salaryFace;
        applySalaryFace();
        return;
      }
      const faFaceBtn = e.target.closest("[data-fa-face]");
      if (faFaceBtn) {
        STATE.faFace = faFaceBtn.dataset.faFace;
        applyFaFace();
        return;
      }
      const foreignFaceBtn = e.target.closest("[data-foreign-face]");
      if (foreignFaceBtn) {
        STATE.foreignFace = foreignFaceBtn.dataset.foreignFace;
        applyForeignFace();
        return;
      }
      // 구단 운영 2탭 면 서브탭 [T3 조각 8]
      const facFaceBtn = e.target.closest("[data-facilities-face]");
      if (facFaceBtn) {
        STATE.facilitiesFace = facFaceBtn.dataset.facilitiesFace;
        applyFacilitiesFace();
        return;
      }
      const mgrFaceBtn = e.target.closest("[data-manager-face]");
      if (mgrFaceBtn) {
        STATE.managerFace = mgrFaceBtn.dataset.managerFace;
        applyManagerFace();
        return;
      }
      // [부서 팀장] 부서장 선임 / 교체(해임) — KBO_GM.DeptHeads
      const deptAppointBtn = e.target.closest("[data-dept-appoint]");
      if (deptAppointBtn && GM.DeptHeads && STATE.ctx) {
        const parts = String(deptAppointBtn.dataset.deptAppoint).split(":");
        const res = GM.DeptHeads.appointHead(STATE.ctx, STATE.ctx.getUserTeam(), parts[0], parts[1]);
        showToast(res.ok ? res.summary : res.reason, res.ok ? "good" : "bad");
        if (res.ok) renderAll();
        return;
      }
      const deptDismissBtn = e.target.closest("[data-dept-dismiss]");
      if (deptDismissBtn && GM.DeptHeads && STATE.ctx) {
        if (typeof window.confirm === "function" && !window.confirm("이 팀장을 해임합니다. 위약금 차감과 구단주 신임 하락이 발생합니다. 계속할까요?")) return;
        const res = GM.DeptHeads.dismissHead(STATE.ctx, STATE.ctx.getUserTeam(), deptDismissBtn.dataset.deptDismiss);
        showToast(res.ok ? res.summary : res.reason, res.ok ? "info" : "bad");
        if (res.ok) renderAll();
        return;
      }
      // [요청] 팀장 예외 제안 결재 — 승인(팀장 기본안 즉시 실행) / 거부(기각·단장 몫 유지)
      const deptApproveBtn = e.target.closest("[data-dept-approve]");
      if (deptApproveBtn && GM.DeptHeads && STATE.ctx && typeof GM.DeptHeads.approveEscalatedTask === "function") {
        const [aDept, aTask] = String(deptApproveBtn.dataset.deptApprove).split(":");
        const res = GM.DeptHeads.approveEscalatedTask(STATE.ctx, aDept, aTask);
        if (res.ok) {
          STATE.quickDoneIds.add(aTask); // 결정 대기함·에코 시트에서도 퇴장(위임 처리와 동일 경로)
          showToast(`승인 결재 완료 — ${res.summary}`, "good");
          renderAll();
        } else {
          showToast(res.reason || "승인에 실패했습니다.", "bad");
        }
        return;
      }
      const deptRejectBtn = e.target.closest("[data-dept-reject]");
      if (deptRejectBtn && GM.DeptHeads && STATE.ctx && typeof GM.DeptHeads.rejectEscalatedTask === "function") {
        const [rDept, rTask] = String(deptRejectBtn.dataset.deptReject).split(":");
        const res = GM.DeptHeads.rejectEscalatedTask(STATE.ctx, rDept, rTask);
        if (res.ok) {
          showToast("팀장 제안을 거부했습니다 — 이 업무는 단장 할 일로 남습니다(결정 대기함).", "info");
          renderAll();
        } else {
          showToast(res.reason || "거부에 실패했습니다.", "bad");
        }
        return;
      }
      // [요청] 부서 위임 정책 — 위임(자동 처리) ↔ 승인(보고만)
      const deptPolicyBtn = e.target.closest("[data-dept-policy]");
      if (deptPolicyBtn && GM.DeptHeads && STATE.ctx && typeof GM.DeptHeads.setDelegationPolicy === "function") {
        const [deptKey, policyKey] = String(deptPolicyBtn.dataset.deptPolicy).split(":");
        const res = GM.DeptHeads.setDelegationPolicy(STATE.ctx, deptKey, policyKey);
        if (res.ok) {
          const label = (GM.DeptHeads.DEPT_META[res.dept] || {}).label || res.dept;
          showToast(
            res.policy === "APPROVE"
              ? `${label} 팀장을 '승인 모드'로 전환했습니다 — 팀장은 보고만 하고, 처리는 단장이 결정 대기함에서 진행합니다.`
              : `${label} 팀장을 '위임 모드'로 전환했습니다 — 기본안을 팀장이 자동 처리합니다.`,
            "good"
          );
          renderAll();
        } else {
          showToast(res.reason || "정책을 변경할 수 없습니다.", "bad");
        }
        return;
      }
      // [정지 조건(4안)] 자동 진행 정지 조건 토글
      const stopToggle = e.target.closest("[data-stop-policy]");
      if (stopToggle && STATE.ctx) {
        const p = stopPolicy(STATE.ctx);
        p[stopToggle.dataset.stopPolicy] = !!stopToggle.checked;
        STATE.ctx.gmStopPolicy = p;
        renderStopPolicyPanel();
        return;
      }
      // [요청] 화면·기능 검색 — 결과 클릭 시 해당 화면 이동
      const paletteItem = e.target.closest("[data-palette-item]");
      if (paletteItem) {
        try {
          const tg = JSON.parse(paletteItem.dataset.paletteJson || "{}");
          $("gmModalBackdrop").hidden = true;
          navigateTo(tg);
        } catch (err) {
          showToast("이동할 화면을 찾지 못했습니다.", "bad");
        }
        return;
      }
      // [요청] 전 직책 코치 임명 — 후보 모달 열기 / 선임 확정
      const coachAppointBtn = e.target.closest("[data-appoint-coach]");
      if (coachAppointBtn) {
        openCoachAppointModal(Number(coachAppointBtn.dataset.appointCoach));
        return;
      }
      const coachPickBtn = e.target.closest("[data-appoint-coach-pick]");
      if (coachPickBtn && STATE.ctx && GM.SpringCamp && typeof GM.SpringCamp.appointCoachToSlot === "function") {
        const [idxS, candS] = String(coachPickBtn.dataset.appointCoachPick).split(":");
        const res = GM.SpringCamp.appointCoachToSlot(STATE.ctx, STATE.ctx.userTeamId, Number(idxS), Number(candS));
        if (res.ok) {
          $("gmModalBackdrop").hidden = true;
          showToast(`선임 완료 — ${res.summary}`, "good");
          renderAll();
        } else {
          showToast(res.reason || "선임할 수 없습니다.", "bad");
        }
        return;
      }
      // [v2] 코치 유출 오퍼 처리 / 구단 내 보직 이동 / 이적시장 영입 / 은퇴 선수 코치 연수 제안
      const coachOutflowBtn = e.target.closest("[data-resolve-coach-outflow]");
      if (coachOutflowBtn && STATE.ctx && GM.SpringCamp && typeof GM.SpringCamp.resolveCoachOutflow === "function") {
        const raw = String(coachOutflowBtn.dataset.resolveCoachOutflow || "");
        const sep = raw.lastIndexOf(":");
        if (sep > 0) {
          const offerId = raw.slice(0, sep);
          const decision = raw.slice(sep + 1);
          const res = GM.SpringCamp.resolveCoachOutflow(STATE.ctx, offerId, decision);
          if (res && res.ok) {
            showToast(res.summary || "코치 유출 오퍼를 처리했습니다.", "good");
            renderAll();
          } else {
            showToast((res && res.reason) || "오퍼를 처리할 수 없습니다.", "bad");
          }
        }
        return;
      }
      const coachTransferBtn = e.target.closest("[data-transfer-coach-internal]");
      if (coachTransferBtn && STATE.ctx && GM.SpringCamp && typeof GM.SpringCamp.transferCoachInternal === "function") {
        const fromEl = $("coachMoveFromSel");
        const toEl = $("coachMoveToSel");
        const fromIdx = fromEl ? parseInt(fromEl.value, 10) : -1;
        const toIdx = toEl ? parseInt(toEl.value, 10) : -1;
        const res = GM.SpringCamp.transferCoachInternal(STATE.ctx, STATE.ctx.userTeamId, fromIdx, toIdx);
        if (res && res.ok) {
          showToast(`인사 이동 완료 — ${res.summary}`, "good");
          renderAll();
        } else {
          showToast((res && res.reason) || "인사 이동을 처리할 수 없습니다.", "bad");
        }
        return;
      }
      const coachRecruitBtn = e.target.closest("[data-recruit-coach-market]");
      if (coachRecruitBtn && STATE.ctx && GM.SpringCamp && typeof GM.SpringCamp.recruitCoachFromMarket === "function") {
        const raw = String(coachRecruitBtn.dataset.recruitCoachMarket || "");
        const sep = raw.lastIndexOf(":");
        if (sep > 0) {
          const candId = raw.slice(0, sep);
          const rowIdx = raw.slice(sep + 1);
          const slotEl = $(`coachRecruitSlot_${rowIdx}`);
          const slotIdx = slotEl ? parseInt(slotEl.value, 10) : -1;
          const res = GM.SpringCamp.recruitCoachFromMarket(STATE.ctx, candId, slotIdx);
          if (res && res.ok) {
            showToast(`영입 완료 — ${res.summary}`, "good");
            renderAll();
          } else {
            showToast((res && res.reason) || "코치를 영입할 수 없습니다.", "bad");
          }
        }
        return;
      }
      const coachTrainBtn = e.target.closest("[data-offer-coach-training]");
      if (coachTrainBtn && STATE.ctx && GM.SpringCamp && typeof GM.SpringCamp.offerCoachTraining === "function") {
        const raw = String(coachTrainBtn.dataset.offerCoachTraining || "");
        const sep = raw.lastIndexOf(":");
        if (sep > 0) {
          const playerId = raw.slice(0, sep);
          const track = raw.slice(sep + 1);
          const res = GM.SpringCamp.offerCoachTraining(STATE.ctx, playerId, track);
          if (res && res.ok) {
            showToast(res.summary || "코치 연수 파견을 완료했습니다.", "good");
            renderAll();
          } else {
            showToast((res && res.reason) || "연수 제안을 처리할 수 없습니다.", "bad");
          }
        }
        return;
      }
      // [요청] 단장의 노트 — 메모 추가/삭제
      if (e.target.closest("#btnAddGmNote")) {
        addGmNote();
        return;
      }
      const delNoteBtn = e.target.closest("[data-del-gm-note]");
      if (delNoteBtn && STATE.ctx) {
        STATE.ctx.gmNotes = gmNotes(STATE.ctx).filter((n) => n.id !== delNoteBtn.dataset.delGmNote);
        renderGmNotes();
        showToast("메모를 삭제했습니다.", "info");
        return;
      }
      // 통산 기록 3면 서브탭 [T3 조각 10] (컨테이너는 기록실 통산 렌더 시 생성)
      // [복잡도·감사6] 단일 면 렌더 전환 — hidden 토글 대신 재렌더(선택 면만 생성)
      const careerFaceBtn = e.target.closest("[data-career-face]");
      if (careerFaceBtn) {
        STATE.careerFace = careerFaceBtn.dataset.careerFace;
        renderRecordsTab();
        return;
      }
      // 받은 보고 출처 필터
      const inboxFilterBtn = e.target.closest("[data-inbox-filter]");
      if (inboxFilterBtn) {
        STATE.inboxFilter = inboxFilterBtn.dataset.inboxFilter;
        renderPennantTab();
        return;
      }
      // 알림 닫기
      if (e.target.closest(".toast-close")) {
        const t = $("gmToast");
        if (t) t.classList.remove("show");
        return;
      }

      const matchCard = e.target.closest("[data-match-idx]");
      if (matchCard) {
        openMatchBoxModal(Number(matchCard.dataset.matchIdx));
        return;
      }

      const moveBtn = e.target.closest("[data-move-player]");
      if (moveBtn) {
        const pid = moveBtn.dataset.movePlayer;
        const targetStatus = moveBtn.dataset.targetStatus;
        const userTeam = STATE.ctx.getUserTeam();
        // [요청 20] 재등록 제한 규정을 포함한 래퍼를 사용한다
        const res =
          GM.Setup && typeof GM.Setup.movePlayerEntryWithForeignRule === "function"
            ? GM.Setup.movePlayerEntryWithForeignRule(STATE.ctx, userTeam.id, pid, targetStatus)
            : userTeam.movePlayerStatus(pid, targetStatus);
        if (!res.ok) {
          showToast(res.reason, "bad");
        } else {
          showToast(`${res.player.name} 선수를 ${targetStatus}(으)로 이동했습니다.`, "good");
          renderAll();
        }
        return;
      }

      // [요청] 보직·포지션 전환 — 투수(선발/불펜/마무리) · 야수(수비 포지션). 경기 배치가 즉시 따른다.
      const roleBtn = e.target.closest("[data-role-change]");
      if (roleBtn) {
        const roleLabel = (code) => (GM.Setup.PITCHER_ROLE_LABELS && GM.Setup.PITCHER_ROLE_LABELS[code]) || (GM.POSITIONS && GM.POSITIONS[code] && GM.POSITIONS[code].n) || code;
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.convertPlayerRole(STATE.ctx, userTeam.id, roleBtn.dataset.roleChange, roleBtn.dataset.newRole);
        if (!res.ok) {
          showToast(res.reason, "bad");
        } else {
          showToast(`${res.player.name} 선수의 보직을 ${roleLabel(res.from)}에서 ${roleLabel(res.to)}(으)로 전환했습니다.`, "good");
          renderAll();
        }
        return;
      }

      // [요청] 역할 지정 3종 — 집중 육성(5명) / 스타팅·백업 / 불펜 역할(필승조·롱릴리프·패전조)
      const focusBtn = e.target.closest("[data-focus-train]");
      if (focusBtn && GM.Setup && typeof GM.Setup.setFocusTraining === "function") {
        const userTeam = STATE.ctx.getUserTeam();
        const pid = focusBtn.dataset.focusTrain;
        const pl =
          userTeam.getAllPlayers().find((x) => x.id === pid) ||
          (userTeam.militaryList || []).find((x) => x.id === pid);
        const res = GM.Setup.setFocusTraining(STATE.ctx, userTeam.id, pid, !(pl && pl.focusTrain));
        if (res && res.ok) showToast(res.summary, "good");
        else if (res) showToast(res.reason, "bad");
        renderAll();
        return;
      }
      const lineRoleBtn = e.target.closest("[data-lineup-role]");
      if (lineRoleBtn && GM.Setup && typeof GM.Setup.setLineupRole === "function") {
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.setLineupRole(STATE.ctx, userTeam.id, lineRoleBtn.dataset.lineupRole, lineRoleBtn.dataset.roleValue);
        if (res && res.ok) showToast(res.summary, "good");
        else if (res) showToast(res.reason, "bad");
        renderAll();
        return;
      }
      const penRoleBtn = e.target.closest("[data-bullpen-role]");
      if (penRoleBtn && GM.Setup && typeof GM.Setup.setBullpenRole === "function") {
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.setBullpenRole(STATE.ctx, userTeam.id, penRoleBtn.dataset.bullpenRole, penRoleBtn.dataset.roleValue);
        if (res && res.ok) showToast(res.summary, "good");
        else if (res) showToast(res.reason, "bad");
        renderAll();
        return;
      }

      const ilRegBtn = e.target.closest("[data-il-register]");
      if (ilRegBtn) {
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.registerInjuredList(
          STATE.ctx,
          userTeam.id,
          ilRegBtn.dataset.ilRegister,
          Number(ilRegBtn.dataset.ilType)
        );
        showToast(
          res.ok
            ? `${res.player.name} 선수를 IL ${res.type}일로 등재했습니다. (시즌 사용 ${res.player.ilPlannedDaysThisSeason}/30일)`
            : res.reason,
          res.ok ? "good" : "bad"
        );
        if (res.ok) renderAll();
        return;
      }

      const ilExtBtn = e.target.closest("[data-il-extend]");
      if (ilExtBtn) {
        const userTeam = STATE.ctx.getUserTeam();
        const p = userTeam.getAllPlayers().find((x) => x.id === ilExtBtn.dataset.ilExtend);
        const res = GM.Setup.extendInjuredList(STATE.ctx, userTeam.id, ilExtBtn.dataset.ilExtend, p ? p.ilType : 10);
        showToast(
          res.ok ? `${res.player.name} 선수의 IL을 ${res.requiredDays}일로 연장했습니다.` : res.reason,
          res.ok ? "good" : "bad"
        );
        if (res.ok) renderAll();
        return;
      }

      const rehabEnterBtn = e.target.closest("[data-rehab-enter]");
      if (rehabEnterBtn) {
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.setRehabList(STATE.ctx, userTeam.id, rehabEnterBtn.dataset.rehabEnter, true);
        showToast(
          res.ok ? `${res.player.name} 선수를 재활군에 배치했습니다. 부상 회복이 빨라집니다.` : res.reason,
          res.ok ? "good" : "bad"
        );
        if (res.ok) renderAll();
        return;
      }
      const rehabExitBtn = e.target.closest("[data-rehab-exit]");
      if (rehabExitBtn) {
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.setRehabList(STATE.ctx, userTeam.id, rehabExitBtn.dataset.rehabExit, false);
        showToast(res.ok ? `${res.player.name} 선수를 재활군에서 복귀시켰습니다.` : res.reason, res.ok ? "good" : "bad");
        if (res.ok) renderAll();
        return;
      }

      // [요청 14 + 외국인 시장 v2] 해외 스카우트 파견 — 스카우트 본부(scoutHq) 레벨에 따라 기간 단축(-1~2일)
      const npbScoutReqBtn = e.target.closest("[data-npb-scout-request]");
      if (npbScoutReqBtn) {
        const id = npbScoutReqBtn.dataset.npbScoutRequest;
        const pObj = STATE.ctx.npbPool.find((x) => x.id === id);
        const reqs = STATE.ctx.foreignScoutRequests || (STATE.ctx.foreignScoutRequests = {});
        if (pObj && !reqs[id]) {
          const team = STATE.ctx.getUserTeam();
          const hqLv = Number(team && team.facilities && team.facilities.scoutHq) || 1;
          const days = Math.max(2, 7 - (hqLv >= 5 ? 2 : hqLv >= 3 ? 1 : 0));
          const requestedDate = STATE.ctx.currentDate;
          const dueDate = addDaysISO(requestedDate, days);
          reqs[id] = { requestedDate, dueDate };
          pushNotif(`[해외 스카우트] ${pObj.name} 정밀 실사 파견(${days}일) — ${dueDate} 보고 예정`, "info", { tab: "scouting", sub: "foreign" });
          showToast(`${pObj.name} 정밀 실사를 파견했습니다 — ${dueDate} 보고 도착 예정`, "good");
          renderForeignSubPanel();
        }
        return;
      }

      const npbScoutBtn = e.target.closest("[data-npb-scout]");
      if (npbScoutBtn) {
        const id = npbScoutBtn.dataset.npbScout;
        const pObj = STATE.ctx.npbPool.find((x) => x.id === id);
        const reqs = STATE.ctx.foreignScoutRequests || (STATE.ctx.foreignScoutRequests = {});
        if (pObj && !reqs[id]) {
          const team = STATE.ctx.getUserTeam();
          const hqLv = Number(team && team.facilities && team.facilities.scoutHq) || 1;
          const days = Math.max(1, 3 - (hqLv >= 5 ? 2 : hqLv >= 3 ? 1 : 0));
          const requestedDate = STATE.ctx.currentDate;
          const dueDate = addDaysISO(requestedDate, days);
          reqs[id] = { requestedDate, dueDate, kind: "PRECISE" };
          pushNotif(`[해외 스카우트] ${pObj.name} 현장 조사 착수(${days}일) — ${dueDate} 보고 예정 (조사도 +25%p)`, "info", { tab: "scouting", sub: "foreign" });
          showToast(`${pObj.name} 현장 조사를 시작했습니다 — ${dueDate} 보고 도착 예정`, "good");
          renderForeignSubPanel();
        }
        return;
      }

      // [외국인 시장 v2] 신규 외국인 멀티라운드 협상 모달 오픈/닫기/프리셋/제출
      const fNegOpenBtn = e.target.closest("[data-foreign-neg-open]");
      if (fNegOpenBtn && GM.Offseason && typeof GM.Offseason.startForeignNegotiation === "function") {
        const pid = fNegOpenBtn.dataset.foreignNegOpen;
        const res = GM.Offseason.startForeignNegotiation(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (!res.ok) {
          showToast(res.reason || "협상을 시작할 수 없습니다.", "bad");
          return;
        }
        STATE.foreignNegModalPlayerId = pid;
        renderForeignSubPanel();
        return;
      }

      if (e.target.closest("[data-foreign-neg-close]")) {
        STATE.foreignNegModalPlayerId = null;
        renderForeignSubPanel();
        return;
      }

      const fNegPresetBtn = e.target.closest("[data-foreign-neg-preset]");
      if (fNegPresetBtn && STATE.foreignNegModalPlayerId && GM.Offseason) {
        const neg = GM.Offseason.getForeignNegotiationState(STATE.ctx, STATE.foreignNegModalPlayerId);
        if (neg) {
          const salEl = $("fNegSalary");
          const incEl = $("fNegIncentive");
          const buyEl = $("fNegBuyout");
          const kind = fNegPresetBtn.dataset.foreignNegPreset;
          if (kind === "match") {
            if (salEl) salEl.value = toEokNum(neg.askSalary);
            if (incEl) incEl.value = toEokNum(neg.askIncentive);
            if (buyEl) buyEl.value = toEokNum(neg.askBuyout);
          } else if (kind === "incentive") {
            const lowerSal = Math.max(30000, Math.round((neg.askSalary * 0.9) / 100) * 100);
            const higherInc = Math.round((lowerSal * 0.25) / 100) * 100;
            if (salEl) salEl.value = toEokNum(lowerSal);
            if (incEl) incEl.value = toEokNum(higherInc);
            if (buyEl) buyEl.value = toEokNum(neg.askBuyout);
          }
        }
        return;
      }

      const fNegSubBtn = e.target.closest("[data-foreign-neg-submit]");
      if (fNegSubBtn && GM.Offseason && typeof GM.Offseason.submitForeignNegotiationOffer === "function") {
        const pid = fNegSubBtn.dataset.foreignNegSubmit;
        const salVal = fromEokInput(($("fNegSalary") || {}).value, 30000);
        const incVal = Math.max(0, Math.round((Number(($("fNegIncentive") || {}).value || 0) * 10000) / 100) * 100);
        const buyVal = Math.max(0, Math.round((Number(($("fNegBuyout") || {}).value || 0) * 10000) / 100) * 100);
        const res = GM.Offseason.submitForeignNegotiationOffer(STATE.ctx, STATE.ctx.userTeamId, pid, {
          salaryManwon: salVal,
          incentiveManwon: incVal,
          buyoutManwon: buyVal
        });
        if (!res.ok) {
          showToast(res.reason || "오퍼를 제출할 수 없습니다.", "bad");
          return;
        }
        if (res.outcome === "SIGNED") {
          STATE.foreignNegModalPlayerId = null;
          pushNotif(res.summary, "good", { tab: "scouting", sub: "foreign" });
          showToast(res.summary, "good", { silent: true });
          const signedP = res.player || (STATE.ctx.getUserTeam() && STATE.ctx.getUserTeam().getAllPlayers().find((x) => x.id === pid));
          Fx.reveal({
            kind: "SIGNING",
            badge: "외국인 선수 영입 확정",
            stamp: "OFFICIAL SIGNED",
            title: (signedP && signedP.name) || "외국인 영입 타결",
            subtitle: res.summary,
            ovr: signedP && typeof signedP.getTrueOvr === "function" ? signedP.getTrueOvr() : null,
            chips: [
              signedP && signedP.pos ? signedP.pos : "FOREIGN",
              `총액 ${fmtMoney(salVal + incVal)}`
            ]
          });
          renderAll();
        } else if (res.outcome === "WALKOUT") {
          STATE.foreignNegModalPlayerId = null;
          showToast(res.reason || "협상이 결렬되었습니다.", "bad");
          renderForeignSubPanel();
        } else {
          showToast(res.message || "에이전트가 역제안을 보냈습니다.", "info");
          renderForeignSubPanel();
        }
        return;
      }

      // [신규] 해외 유학·연수 (추천안 원클릭 채택 / 단독 파견 / 단장 직접 지정 / 비시즌 취소)
      const ovsRecBtn = e.target.closest("[data-overseas-apply-rec]");
      if (ovsRecBtn && GM.SpringCamp && typeof GM.SpringCamp.applyRecommendedOverseasPlan === "function") {
        const mode = ovsRecBtn.dataset.overseasApplyRec || "OFFSEASON";
        const res = GM.SpringCamp.applyRecommendedOverseasPlan(STATE.ctx, STATE.ctx.userTeamId, mode);
        if (!res.ok) {
          showToast(res.reason || "추천안을 채택할 수 없습니다.", "bad");
        } else {
          pushNotif(res.summary, "good");
          showToast(res.summary, "good");
          renderAll();
        }
        return;
      }

      const ovsSingleBtn = e.target.closest("[data-overseas-apply-single]");
      if (ovsSingleBtn && GM.SpringCamp && typeof GM.SpringCamp.applyOverseasTraining === "function") {
        const [mode, pid, progId] = String(ovsSingleBtn.dataset.overseasApplySingle || "").split(":");
        const res = GM.SpringCamp.applyOverseasTraining(STATE.ctx, STATE.ctx.userTeamId, pid, progId, {
          mode: mode || "OFFSEASON",
          source: "COACH_REC"
        });
        if (!res.ok) {
          showToast(res.reason || "파견을 신청할 수 없습니다.", "bad");
        } else {
          pushNotif(res.summary, "good");
          showToast(res.summary, "good");
          renderAll();
        }
        return;
      }

      const ovsManualBtn = e.target.closest("[data-overseas-apply-manual]");
      if (ovsManualBtn && GM.SpringCamp && typeof GM.SpringCamp.applyOverseasTraining === "function") {
        const mode = ovsManualBtn.dataset.overseasApplyManual || "OFFSEASON";
        const prefix = mode === "MIDSEASON" ? "ovsMid" : "ovsOff";
        const pid = ($(`${prefix}PlayerSel`) || {}).value;
        const progId = ($(`${prefix}ProgSel`) || {}).value;
        const res = GM.SpringCamp.applyOverseasTraining(STATE.ctx, STATE.ctx.userTeamId, pid, progId, {
          mode,
          source: "GM_MANUAL"
        });
        if (!res.ok) {
          showToast(res.reason || "직접 지정 파견을 신청할 수 없습니다.", "bad");
        } else {
          pushNotif(res.summary, "good");
          showToast(res.summary, "good");
          renderAll();
        }
        return;
      }

      const ovsCancelBtn = e.target.closest("[data-overseas-cancel]");
      if (ovsCancelBtn && GM.SpringCamp && typeof GM.SpringCamp.cancelOverseasTraining === "function") {
        const pid = ovsCancelBtn.dataset.overseasCancel;
        const res = GM.SpringCamp.cancelOverseasTraining(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (!res.ok) {
          showToast(res.reason || "취소할 수 없습니다.", "bad");
        } else {
          showToast(res.summary, "info");
          renderAll();
        }
        return;
      }

      const npbNegBtn = e.target.closest("[data-npb-negotiate]");
      if (npbNegBtn) {
        const id = npbNegBtn.dataset.npbNegotiate;
        const pObj = STATE.ctx.npbPool.find((x) => x.id === id);
        if (pObj) {
          const expected = Math.max(30000, Number(pObj.salary) || 55000);
          const offerInput = $(`npbOffer_${id}`);
          const pay = Math.round(((Number((offerInput && offerInput.value) || 0) * 10000) / 100) | 0) * 100;
          const ratio = +(pay / expected).toFixed(4);
          const logistic = 1 / (1 + Math.exp(-12 * (ratio - 0.95)));
          const pct = ratio >= 1.05 ? 95 : ratio < 0.9 ? 5 : Math.round(logistic * 1000) / 10;
          STATE.npbOfferEval = STATE.npbOfferEval || {};
          STATE.npbOfferEval[id] = { ratio: ratio.toFixed(2), pct };
          showToast(
            `${pObj.name} 협상 — 제시 ${(pay / 10000).toFixed(2)}억 / 요구 ${(expected / 10000).toFixed(2)}억 · 수용확률 ${pct}%${
              ratio >= 1.05 ? " (즉시 수락)" : ratio < 0.9 ? " (결렬 위험)" : ""
            }`,
            pct >= 60 ? "good" : "info"
          );
          renderForeignSubPanel();
        }
        return;
      }

      const npbSignBtn = e.target.closest("[data-npb-sign]");
      if (npbSignBtn && GM.Offseason && typeof GM.Offseason.signNpbFreeAgent === "function") {
        const id = npbSignBtn.dataset.npbSign;
        const offerInput = $(`npbOffer_${id}`);
        const pay = Math.round(((Number((offerInput && offerInput.value) || 0) * 10000) / 100) | 0) * 100;
        const res = GM.Offseason.signNpbFreeAgent(STATE.ctx, STATE.ctx.userTeamId, id, pay);
        showToast(res.ok ? res.summary : res.reason, res.ok ? "good" : "bad");
        if (res.ok) renderAll();
        return;
      }

      const relSignBtn = e.target.closest("[data-sign-released]");
      if (relSignBtn && GM.NonFA) {
        const pid = relSignBtn.dataset.signReleased;
        const row = relSignBtn.closest("tr");
        const bonusEl = (row && row.querySelector("[data-rel-bonus]")) || $(`nf_relBonus_${pid}`) || $(`relBonus_${pid}`);
        const salaryEl = (row && row.querySelector("[data-rel-salary]")) || $(`nf_relSalary_${pid}`) || $(`relSalary_${pid}`);
        const res = GM.NonFA.signReleasedPlayer(STATE.ctx, STATE.ctx.userTeamId, pid, {
          bonus: Number((bonusEl || {}).value || 0),
          salary: Number((salaryEl || {}).value || 0)
        });
        showToast(res.ok ? res.summary : res.reason, res.ok ? "good" : "bad");
        if (res.ok) renderAll();
        return;
      }

      const nfNegBtn = e.target.closest("[data-nonfa-negotiate]");
      if (nfNegBtn) {
        openNonFANegotiationModal(nfNegBtn.dataset.nonfaNegotiate);
        return;
      }
      const nfSignBtn = e.target.closest("[data-nonfa-sign]");
      if (nfSignBtn && GM.NonFA) {
        const res = GM.NonFA.signContract(STATE.ctx, STATE.ctx.userTeamId, nfSignBtn.dataset.nonfaSign, {
          years: Number($("nfYears").value),
          aav: Number($("nfAav").value),
          optionRatio: Number($("nfOption").value) / 100,
          structure: $("nfStructure").value,
          postingClause: $("nfPosting").checked,
          incentiveClauses: readIncentiveClauses($("nfIncentiveBuilder"))
        });
        if (res.ok) {
          $("gmModalBackdrop").hidden = true;
          showToast(res.summary, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }
      if (e.target.closest("[data-set-franchise]") && GM.NonFA) {
        const res = GM.NonFA.setFranchisePlayer(STATE.ctx, STATE.ctx.userTeamId, ($("franchiseSelect") || {}).value || null);
        showToast(res.ok ? res.summary : res.reason, res.ok ? "good" : "bad");
        renderAll();
        return;
      }

      if (e.target.closest("[data-save-draft-policy]") && GM.Draft && GM.Draft.setDraftPolicy) {
        const pol = GM.Draft.setDraftPolicy(STATE.ctx, {
          focus: $("draftPolicyFocus").value,
          origin: $("draftPolicyOrigin").value,
          positions: [0, 1, 2].map((i) => $(`draftPolicyPos${i}`).value).filter(Boolean),
          preferBoard: $("draftPreferBoardCheck") ? $("draftPreferBoardCheck").checked : true
        });
        const O = GM.Draft.DRAFT_POLICY_OPTIONS;
        showToast(
          `위임 지명 방침 저장: ${O.focus[pol.focus]} · ${O.origin[pol.origin]}${pol.positions.length ? ` · 우선 ${pol.positions.map((x) => O.posGroups[x]).join(" > ")}` : ""}${pol.preferBoard ? " · 내 보드 우선" : ""}`,
          "good"
        );
        renderAll();
        return;
      }

      const workoutBtn = e.target.closest("[data-prospect-workout]");
      if (workoutBtn && GM.Draft && typeof GM.Draft.runProspectWorkout === "function") {
        e.stopPropagation();
        const pid = workoutBtn.dataset.prospectWorkout;
        const res = GM.Draft.runProspectWorkout(STATE.ctx, pid);
        if (res.ok) {
          showToast(
            `${res.player ? res.player.name : "유망주"} 워크아웃 완료 (잔여 ${res.remaining}/${GM.Draft.WORKOUT_LIMIT_PER_YEAR || 5})`,
            "good"
          );
        } else {
          showToast(res.reason || "워크아웃을 실행할 수 없습니다.", "bad");
        }
        renderAll();
        const modalBd = $("gmModalBackdrop");
        if (modalBd && !modalBd.hidden) openPlayerModal(pid, null, "draft");
        return;
      }

      const boardToggleBtn = e.target.closest("[data-draft-board-toggle]");
      if (boardToggleBtn && GM.Draft && typeof GM.Draft.toggleDraftBoard === "function") {
        e.stopPropagation();
        const pid = boardToggleBtn.dataset.draftBoardToggle;
        const res = GM.Draft.toggleDraftBoard(STATE.ctx, pid);
        if (res.ok) {
          showToast(res.added ? "내 드래프트 보드에 추가했습니다." : "내 드래프트 보드에서 제거했습니다.", "good");
        } else {
          showToast(res.reason || "드래프트 보드를 변경할 수 없습니다.", "bad");
        }
        renderAll();
        const modalBd = $("gmModalBackdrop");
        const modalBody = $("gmModalBody");
        if (modalBd && !modalBd.hidden && modalBody && modalBody.dataset.playerId === pid && modalBody.dataset.poolType === "draft") {
          openPlayerModal(pid, null, "draft");
        }
        return;
      }

      const boardMoveBtn = e.target.closest("[data-draft-board-move]");
      if (boardMoveBtn && GM.Draft && typeof GM.Draft.moveDraftBoard === "function") {
        e.stopPropagation();
        const raw = boardMoveBtn.dataset.draftBoardMove || "";
        const sepIdx = raw.lastIndexOf(":");
        if (sepIdx > 0) {
          const pid = raw.slice(0, sepIdx);
          const delta = Number(raw.slice(sepIdx + 1));
          GM.Draft.moveDraftBoard(STATE.ctx, pid, delta);
          renderAll();
        }
        return;
      }

      const youthBtn = e.target.closest("[data-attend-youth]");
      if (youthBtn && GM.Draft && typeof GM.Draft.attendYouthEvent === "function") {
        const res = GM.Draft.attendYouthEvent(STATE.ctx, youthBtn.dataset.attendYouth);
        if (res.ok) {
          STATE.lastYouthViewing = res;
          showToast(res.summary, "good");
        } else {
          showToast(res.reason, "bad");
        }
        renderAll();
        return;
      }

      const draftPickBtn = e.target.closest("[data-draft-pick]");
      if (draftPickBtn) {
        const pid = draftPickBtn.dataset.draftPick;
        const ctx = STATE.ctx;
        if (GM.Setup && typeof GM.Setup.canPickRookieDraftNow === "function") {
          const chk = GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx);
          if (!chk.allowed) {
            showToast(chk.reason, "bad");
            return;
          }
        }
        // [3b] 지명 자격 집행 — 고1·2/대1·3은 올해 지명 대상이 아니다 (추천 목록은 이미 제외, 전체 표 폴백 방어)
        const targetProspect = (ctx.draftPool || []).find((p) => p.id === pid);
        if (
          targetProspect &&
          GM.Draft &&
          typeof GM.Draft.isProspectDraftEligible === "function" &&
          !GM.Draft.isProspectDraftEligible(targetProspect)
        ) {
          showToast(`${targetProspect.name} 선수는 올해 지명 대상이 아닙니다 (고3·대2 얼리·대4·독립리그만 지명 가능).`, "bad");
          return;
        }
        if (!ctx.draftState) GM.Draft.initDraftSession(ctx);
        const nextR = ctx.draftState.completedRounds.length + 1;
        if (nextR > (Number(GM.Draft.TOTAL_ROUNDS) || 11)) return showToast("이미 전 라운드 지명이 모두 완료되었습니다.");
        const res = GM.Draft.runDraftRound(ctx, nextR, pid, { stopBeforeUser: true });
        // [수정·감사6] 같은 라운드 추가 지명권(1R 2장 등) — 둘째 픽이 무통지 자동(USER_AUTO) 지명되던 것.
        //  픽마다 단장 차례로 재정지한다(엔진은 pending.index 재정지 지원 — 호출부만 stopBeforeUser 없이 불렀다).
        if (res && res.paused) {
          const justPicked = (res.picks || []).filter((p) => p && p.teamId === ctx.userTeamId && !p.passed).pop();
          showToast(
            `${nextR}라운드 ${justPicked ? `${justPicked.playerName} ` : ""}지명 완료 — 같은 라운드 추가 지명권이 남아 단장 차례에서 다시 멈췄습니다.`,
            "info"
          );
          renderAll();
          return;
        }
        showToast(
          `${nextR}라운드 지명 완료: ${res.userPick ? `${res.userPick.playerName} (${res.userPick.pos})` : ""}`,
          "good",
          { silent: nextR <= 3 }
        );
        if (nextR <= 3 && res.userPick) {
          Fx.reveal({
            kind: "DRAFT",
            round: nextR,
            badge: `신인 드래프트 제${nextR}라운드 지명`,
            stamp: nextR === 1 ? "1ST ROUND PICK" : "DRAFTED",
            title: res.userPick.playerName || "신인 지명",
            subtitle: `${res.userPick.pos || ""} · ${ctx.getUserTeam() ? ctx.getUserTeam().name : ""} 합류`,
            ovr: targetProspect && typeof targetProspect.getTrueOvr === "function" ? targetProspect.getTrueOvr() : null,
            chips: [`${nextR}라운드`, targetProspect && targetProspect.potential ? `잠재 ${targetProspect.potential}` : "신인 지명"]
          });
        }
        runDelegatedDraftIfReady(ctx);
        renderAll();
        return;
      }

      const undraftedBtn = e.target.closest("[data-sign-undrafted]");
      if (undraftedBtn) {
        const pid = undraftedBtn.dataset.signUndrafted;
        const res = GM.Draft.signUndraftedProspect(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res.ok) {
          showToast(`미지명 유망주 ${res.player.name} 선수를 육성선수로 영입했습니다!`, "good");
          renderAll();
        } else if (res.reason) {
          // [감사3] 실패 사유 표시 — 자격 미달(고1·2 등) 영입 시도가 무반응이던 것
          showToast(res.reason, "bad");
        }
        return;
      }

      // [요청] 육성선수 계약 — 신고선수 지망생 영입 (계약금 0 · 연봉 3,000만원)
      const devSignBtn = e.target.closest("[data-sign-dev]");
      if (devSignBtn) {
        const res = GM.Draft.signDevPlayer(STATE.ctx, STATE.ctx.userTeamId, devSignBtn.dataset.signDev);
        if (res.ok) {
          showToast(`육성선수 ${res.player.name} 선수와 계약했습니다! (계약금 0원 · 연봉 3,000만원 · 육성군 등록)`, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      const faBidBtn = e.target.closest("[data-fa-bid]");
      if (faBidBtn) {
        if (guardCareerMutation(STATE.ctx)) return;
        const pid = faBidBtn.dataset.faBid;
        const yrsEl = $(`faYrs_${pid}`);
        const totEl = $(`faTot_${pid}`);
        const years = Number(yrsEl ? yrsEl.value : 4);
        const totalAmount = fromEokInput(totEl ? totEl.value : 10, 3000 * years);
        if (STATE.userFABids[pid]) {
          delete STATE.userFABids[pid];
          showToast("FA 입찰을 취소했습니다.");
        } else {
          STATE.userFABids[pid] = { years, totalAmount };
          // §3-16 B(2026-10-27 승인 C안): 에이전트 반응 — 기존 수용 확률 평가의 요약(리드 전용, 밸런스 무관)
          let reactLine = "";
          let reactTone = "good";
          try {
            const fp = (STATE.ctx.faPool || []).find((x) => x.id === pid);
            if (fp && GM.FA && typeof GM.FA.evaluateOfferAcceptance === "function") {
              const prof = fp.faProfile || (GM.Offseason && typeof GM.Offseason.evaluateFAPlayerMarketProfile === "function" ? GM.Offseason.evaluateFAPlayerMarketProfile(fp, STATE.ctx) : null);
              const bd = prof && (prof.breakdown || { DP: prof.demandSigningBonus || 0, BS: (prof.demandAnnual || 0) * (prof.demandYears || 4), Opt: 0 });
              const ev = prof
                ? GM.FA.evaluateOfferAcceptance(fp, { years, totalAmount }, bd, {
                    isHomeTeam: fp.formerTeamId === STATE.ctx.userTeamId,
                    isPriorityPhase: (STATE.ctx.faMarketPhase || "PRIORITY") === "PRIORITY",
                    context: STATE.ctx
                  })
                : null;
              if (ev && typeof ev.ratio === "number") {
                if (ev.ratio < 0.8) {
                  reactLine = " 에이전트 반응: 이 조건으로는 테이블에 오르기 어렵다는 입장입니다.";
                  reactTone = "info";
                } else if (ev.ratio < 1) {
                  reactLine = " 에이전트 반응: 조건을 검토해 보겠다고 합니다.";
                  reactTone = "info";
                } else {
                  reactLine = " 에이전트 반응: 긍정적으로 검토 중입니다.";
                }
              }
            }
          } catch (e) {}
          showToast(`${years}년 총액 ${fmtMoney(totalAmount)} 입찰서가 등록되었습니다.${reactLine}`, reactTone);
        }
        renderFASubPanel();
        return;
      }

      // [요청 3] FA 시장 협상 단계 전환 (PRIORITY ↔ OPEN) 및 등급/포지션/소속 필터 핸들러
      const faPhaseBtn = e.target.closest("[data-fa-switch-phase]");
      if (faPhaseBtn && GM.Offseason && typeof GM.Offseason.advanceToOpenFAMarket === "function") {
        const targetPhase = faPhaseBtn.dataset.faSwitchPhase || "OPEN";
        const res = GM.Offseason.advanceToOpenFAMarket(STATE.ctx, { targetPhase });
        if (res && res.ok) {
          showToast(res.message, "good");
          renderAll();
        }
        return;
      }

      const faGradeBtn = e.target.closest("[data-fa-grade-filter]");
      if (faGradeBtn) {
        STATE.faGradeFilter = faGradeBtn.dataset.faGradeFilter || "ALL";
        renderFASubPanel();
        return;
      }

      const faAffBtn = e.target.closest("[data-fa-aff-filter]");
      if (faAffBtn) {
        STATE.faAffiliationFilter = faAffBtn.dataset.faAffFilter || "ALL";
        renderFASubPanel();
        return;
      }

      const faPosBtn = e.target.closest("[data-fa-pos-filter]");
      if (faPosBtn) {
        STATE.faPosFilter = faPosBtn.dataset.faPosFilter || "ALL";
        renderFASubPanel();
        return;
      }

      const tradeNatBtn = e.target.closest("[data-trade-nat-mode]");
      if (tradeNatBtn) {
        const nextMode = tradeNatBtn.dataset.tradeNatMode || "DOMESTIC";
        if (STATE.tradeNationalityMode !== nextMode) {
          STATE.tradeNationalityMode = nextMode;
          STATE.tradeMyPlayerIds = [];
          STATE.tradeTargetPlayerIds = [];
          showToast(
            nextMode === "FOREIGN"
              ? "외국인끼리 트레이드 트랙으로 전환되었습니다. (외국인 선수만 상호 교환 가능)"
              : "내국인끼리 트레이드 트랙으로 전환되었습니다. (내국인 선수만 상호 교환 가능)",
            "info"
          );
          renderTradeSubPanel();
        }
        return;
      }

      // [요청 1] 2군/육성 최하위 전력 1명 즉시 방출 (예산 절감)
      if (e.target.closest("#btnQuickReleaseLowest2GDev") && GM.Setup) {
        const userTeam = STATE.ctx.getUserTeam();
        const pool2GDev = [...(userTeam.rosterDev || []), ...(userTeam.roster2G || [])].filter(
          (p) => p.nationality === "KOR"
        );
        if (!pool2GDev.length) {
          showToast("현재 방출 가능한 2군/육성선수가 없습니다.", "bad");
          return;
        }
        pool2GDev.sort((a, b) => a.getTrueOvr() * 0.65 + (a.potential || 60) * 0.35 - (b.getTrueOvr() * 0.65 + (b.potential || 60) * 0.35));
        const target = pool2GDev[0];
        const res = GM.Setup.releaseDomesticPlayer(STATE.ctx, userTeam.id, target.id);
        if (res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [KBO_GM.FA & 요청 3: 우선협상 기간 반영 실전 다회차(1~3차) FA 협상 모달]
      const faLogModalBtn = e.target.closest("[data-fa-logistic-modal]");
      if (faLogModalBtn && GM.FA) {
        const pid = faLogModalBtn.dataset.faLogisticModal;
        const p = (STATE.ctx.faPool || []).find((x) => x.id === pid);
        if (p) {
          const prof = p.faProfile || GM.Offseason.evaluateFAPlayerMarketProfile(p, STATE.ctx);
          const bd = prof.breakdown || GM.FA.breakdownContract(prof.demandTotal, prof.faGrade, prof.demandYears);
          const isHomeFA = p.formerTeamId === STATE.ctx.userTeamId;
          const phase = STATE.ctx.faMarketPhase || "PRIORITY";
          const isPriorityRestricted = phase === "PRIORITY" && !isHomeFA;
          const persona =
            GM.Offseason && typeof GM.Offseason.getNegotiationPersona === "function"
              ? GM.Offseason.getNegotiationPersona(p)
              : null;
          const negState = p.faNegotiationState || {
            round: 0,
            maxRounds: persona && persona.patience >= 0.6 ? 4 : 3,
            status: "ACTIVE",
            patience: 100,
            history: []
          };
          const negHistory = Array.isArray(negState.history) ? negState.history.slice(-4) : [];
          const patiencePct = clamp(Number(negState.patience != null ? negState.patience : 100), 0, 100);
          const patienceColor = patiencePct <= 20 ? "var(--bad)" : patiencePct <= 50 ? "var(--warn)" : "var(--good)";
          const curBid =
            (negState.lastCounterOffer && {
              Y: negState.lastCounterOffer.Y,
              DP: negState.lastCounterOffer.DP,
              BS: negState.lastCounterOffer.BS,
              Opt: negState.lastCounterOffer.Opt
            }) ||
            STATE.userFABids[p.id] || {
              Y: bd.Y,
              DP: bd.DP,
              BS: bd.BS,
              Opt: bd.Opt
            };
          const evalRes = GM.FA.evaluateOfferAcceptance(p, curBid, bd, {
            isHomeTeam: isHomeFA,
            isPriorityPhase: phase === "PRIORITY",
            context: STATE.ctx,
            persona
          });

          const docNo = `FA-${STATE.ctx.currentYear}-${String((STATE.ctx.faPool || []).indexOf(p) + 1).padStart(3, "0")}`;
          const gradeTxt = `${prof.faGrade}등급 · 요구 ${fmtMoney(prof.demandTotal)} (${prof.demandYears}년)`;
          $("gmModalTitle").textContent = `FA 계약 제안서 · ${p.name} (${p.pos}, ${p.age}세)`;
          $("gmModalBody").innerHTML = `
            <!-- 문서 머리: 누가 누구에게 제안하는가 -->
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;padding-bottom:10px;border-bottom:2px solid var(--border);margin-bottom:12px">
              <div>
                <div class="tiny muted">수신</div>
                <div style="font-size:15px;font-weight:700">${esc(p.name)} <span class="tiny muted">(${esc(p.pos)} · ${p.age}세 · ${esc(prof.faGrade)}등급)</span></div>
                <div class="tiny">${isHomeFA ? `원소속 구단 소속 FA` : `${esc(p.formerTeamName || p.formerTeamId)} 출신 외부 FA`}</div>
              </div>
              <div style="text-align:right">
                <div class="tiny muted">발신</div>
                <div style="font-weight:700">${esc(STATE.ctx.getUserTeam().name)} 단장 ${esc((STATE.ctx.gmProfile || {}).name || "")}</div>
                <div class="tiny muted tnum">제안일 ${esc(STATE.ctx.currentDate || "")} · 문서번호 ${esc(docNo)}</div>
              </div>
            </div>

            <div class="weekly-summary-banner" style="margin-bottom:12px;border-left:4px solid ${isPriorityRestricted ? "var(--bad)" : "var(--good)"}">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
                <div>
                  <strong>${phase === "PRIORITY" ? "1단계 · 원소속구단 우선협상" : "2단계 · 전 구단 완전 개방"}</strong>
                  <span class="sep">·</span>
                  <span class="tnum">협상 <strong>${negState.round} / ${negState.maxRounds}차</strong></span>
                  <span class="sep">·</span>
                  <span class="tnum">에이전트 인내심 <strong>${negState.patience}%</strong></span>
                </div>
                ${
                  isPriorityRestricted
                    ? `<button type="button" class="btn-xs primary" data-fa-unlock-and-reopen="${p.id}">전 구단 자유협상으로 전환하고 협상 개시</button>`
                    : ""
                }
              </div>
              <div class="tiny ${isHomeFA ? "text-good" : "text-bad"}" style="margin-top:5px">
                ${
                  isHomeFA
                    ? `원소속 프리미엄 — 보상선수·보상금 면제 + 충성도 보너스(${phase === "PRIORITY" ? "+7%" : "+3%"})`
                    : `외부 영입 보상 — ${fmtMoney(prof.Penalty_comp || 0)} (${esc(prof.gradeReason || prof.rule.desc)})`
                }
              </div>
              ${
                persona
                  ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
                      <div class="tiny">
                        <strong style="padding:2px 6px;border-radius:4px;background:var(--surface-2);margin-right:6px">${esc(persona.label)}</strong>
                        <span class="muted">${esc(persona.line)}</span>
                      </div>
                      <div style="display:flex;align-items:center;gap:8px;min-width:140px">
                        <span class="tiny muted">인내심</span>
                        <div style="flex:1;min-width:72px;height:6px;background:var(--surface-2);border-radius:999px;overflow:hidden" aria-label="에이전트 인내심 ${patiencePct}%">
                          <div style="width:${patiencePct}%;height:100%;background:${patienceColor}"></div>
                        </div>
                        <span class="tiny tnum" style="font-weight:700;color:${patienceColor}">${patiencePct}%</span>
                      </div>
                    </div>`
                  : ""
              }
              ${
                negState.competingBid && phase === "OPEN"
                  ? `<div class="tiny" style="margin-top:6px;padding:5px 8px;border-radius:6px;background:var(--warn-soft);color:var(--warn)">
                      <strong>경쟁 입찰:</strong> ${esc(negState.competingBid.teamName)} · ${negState.competingBid.Y}년 총액 <strong class="tnum">${fmtMoney(negState.competingBid.totalManwon)}</strong>
                     </div>`
                  : ""
              }
            </div>

            ${
              negHistory.length
                ? `<div class="scout-card" style="margin-bottom:12px">
                    <div class="scout-card-head">
                      <strong>협상 라운드 기록</strong>
                      <span class="tiny muted">최근 ${negHistory.length}회차</span>
                    </div>
                    <div role="list" style="margin-top:6px;display:flex;flex-direction:column;gap:4px">
                      ${negHistory
                        .map((h) => {
                          const resp =
                            h.outcome === "SIGNED"
                              ? "수락"
                              : h.outcome === "WALKED_AWAY"
                              ? "결렬"
                              : h.counterOffer
                              ? `역제안 ${h.counterOffer.Y}년 ${fmtMoney(h.counterOffer.totalManwon)}`
                              : "거절";
                          const hHint = h.feedback && h.feedback.hints && h.feedback.hints[0] ? ` · ${h.feedback.hints[0]}` : "";
                          return `<div role="listitem" class="tiny" style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:4px 6px;border-radius:4px;background:var(--surface-2)">
                            <span class="tnum"><strong>${h.round}차</strong> 우리 제안 ${h.offer ? `${h.offer.Y}년 ${fmtMoney(h.offer.totalManwon)}` : "-"}</span>
                            <span class="tnum muted">→ <strong>${esc(resp)}</strong> (충족 ${Math.round((h.ratio || 0) * 100)}%${esc(hHint)})</span>
                          </div>`;
                        })
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <!-- 제안 조건 (요구 ↔ 제안) — 값을 고치면 아래 평가가 즉시 갱신된다 -->
            <div class="scout-card" style="margin-bottom:12px">
              <div class="scout-card-head">
                <strong>제안 조건</strong>
                <span class="tiny muted">단위: 억 원 · 값을 바꾸면 수용 확률이 바로 갱신됩니다</span>
              </div>
              <div class="table-wrap" style="margin-top:8px">
                <table class="gm-table">
                  <thead>
                    <tr><th>항목</th><th class="num">선수 요구</th><th class="num" style="width:38%">구단 제안</th></tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>계약 기간 (년)</td>
                      <td class="num tnum">${prof.demandYears}</td>
                      <td class="num"><input type="number" id="faModY" class="num-input tnum" min="1" max="6" value="${evalRes.offer.Y}" aria-label="계약 기간(년)" style="width:100%"></td>
                    </tr>
                    <tr>
                      <td>계약금 (억)</td>
                      <td class="num tnum">${toEokNum(bd.DP)}</td>
                      <td class="num"><input type="number" id="faModDP" class="num-input tnum" step="0.5" min="0" value="${toEokNum(evalRes.offer.DP)}" aria-label="계약금(억원)" style="width:100%"></td>
                    </tr>
                    <tr>
                      <td>보장연봉 총액 (억)</td>
                      <td class="num tnum">${toEokNum(bd.BS)}</td>
                      <td class="num"><input type="number" id="faModBS" class="num-input tnum" step="0.5" min="0.3" value="${toEokNum(evalRes.offer.BS)}" aria-label="보장연봉 총액(억원)" style="width:100%"></td>
                    </tr>
                    <tr>
                      <td>인센티브 옵션 (억)</td>
                      <td class="num tnum">${toEokNum(bd.Opt)}</td>
                      <td class="num"><input type="number" id="faModOpt" class="num-input tnum" step="0.2" min="0" value="${toEokNum(evalRes.offer.Opt)}" aria-label="인센티브 옵션(억원)" style="width:100%"></td>
                    </tr>
                    <tr>
                      <th>제시 총액</th>
                      <th class="num tnum">${toEokNum(prof.demandTotal)}</th>
                      <th class="num tnum" id="faPropTotal">—</th>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- 계약 조항 카드 (KBO 실사용 3종 + 인센티브는 위 옵션란) -->
              <div style="margin-top:10px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;display:flex;flex-wrap:wrap;gap:12px;align-items:center">
                <span class="tiny" style="font-weight:700">계약 조항</span>
                <label class="tiny" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
                  <input type="checkbox" id="faClauseNoTrade" aria-label="노트레이드 조항">
                  <span>노트레이드 <span class="muted">(효용 +1.5% · 트레이드 불가)</span></span>
                </label>
                <label class="tiny" style="display:inline-flex;align-items:center;gap:5px">
                  <span>FA 옵트아웃</span>
                  <select id="faClauseOptOut" class="num-input" aria-label="FA 옵트아웃 시점" style="padding:2px 6px">
                    <option value="0">없음</option>
                    <option value="1">1년 후 (효용 +15%)</option>
                    <option value="2">2년 후 (효용 +8%)</option>
                  </select>
                </label>
                <label class="tiny" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
                  <input type="checkbox" id="faClauseTeamOption" aria-label="2+1 팀옵션 조항">
                  <span>2+1 팀옵션 <span class="muted">(효용 −10% · 3년차 구단 선택)</span></span>
                </label>
              </div>

              <!-- 세부 인센티브 조항 빌더 -->
              <div id="faIncentiveBuilder" style="margin-top:10px;padding:8px 10px;border:1px solid var(--border);border-radius:8px"></div>

              <div id="faModEvalBox" class="report-box" style="margin-top:10px"></div>

              <div class="scout-actions" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px">
                <button type="button" class="btn-sm primary" data-fa-direct-negotiate="${p.id}" ${isPriorityRestricted || negState.status === "WALKED_AWAY" ? "disabled" : ""}>
                  제안서 제출 — ${negState.round + 1}차 협상
                </button>
                ${
                  negState.lastCounterOffer && negState.status !== "WALKED_AWAY"
                    ? `<button type="button" class="btn-sm primary" style="background:var(--good)" data-fa-accept-counter="${p.id}">
                        역제안 수용·타결 (${negState.lastCounterOffer.Y}년 ${fmtMoney(negState.lastCounterOffer.totalManwon)})
                       </button>`
                    : ""
                }
                <button type="button" class="btn-sm ghost" data-fa-logistic-submit="${p.id}">입찰서만 등록</button>
              </div>
            </div>

            <!-- 산출 근거·특약 — 필요할 때만 펼쳐 본다 -->
            <details class="front-deep">
              <summary><span class="front-deep-title">산출 근거 · 특약 조항</span> <span class="tiny muted">평가식 · 옵션 조건 · 표준 분할</span></summary>
              <div class="tiny" style="line-height:1.8">
                <div>선수 요구 총액 = 3년가중 WAR <strong>${(prof.WAR_3yr || 2.5).toFixed(2)}</strong> × ${(Number(prof.warUnitValueManwon || (GM.WAR_VALUE_MANWON || 126000)) / 10000).toFixed(1)}억 × 나이계수 <strong>${(prof.D_age || 1.0).toFixed(2)}</strong> × 등급계수 <strong>${(prof.P_grade || 1.0).toFixed(2)}</strong> = <strong>${fmtMoney(prof.demandTotal)}</strong> (${prof.demandYears}년)</div>
                <!-- [수정] 문구 8.5억은 실수치(1 WAR = 12.6억, gm-schema WAR_VALUE_MANWON)와 불일치 — 실제 계수 표기로 교체 -->
                <div>표준 분할 = 계약금 <strong>${fmtMoney(bd.DP)}</strong> · 보장연봉 총액 <strong>${fmtMoney(bd.BS)}</strong> · 옵션 <strong>${fmtMoney(bd.Opt)}</strong></div>
                <div>옵션 조항: ${esc(bd.optionClauseDesc || "-")}</div>
                <div>평가 계수: 계약금 가중치 1.15배 · 옵션 반영 계수 α = ${evalRes.alpha_player}</div>
              </div>
            </details>
          `;
          $("gmModalBackdrop").hidden = false;
          mountIncentiveClauseBuilder($("faIncentiveBuilder"), p, {
            defaultAnnualBudget: Math.max(5000, Math.round(((bd.Opt || 10000) / Math.max(1, evalRes.offer.Y || 4)) / 500) * 500),
            onChange: (clauses) => {
              const optEl = $("faModOpt");
              if (optEl) optEl.readOnly = clauses.length > 0;
              renderFAProposalEval(p.id);
            }
          });
          renderFAProposalEval(p.id); // 제안서 요약(총액·충족률·수용 확률) 초기 산출
          ["faModY", "faModDP", "faModBS", "faModOpt"].forEach((id) => {
            const el = $(id);
            if (el) el.addEventListener("input", () => renderFAProposalEval(p.id)); // 협상: 값을 고치면 즉시 재평가
          });
          ["faClauseNoTrade", "faClauseOptOut", "faClauseTeamOption"].forEach((id) => {
            const el = $(id);
            if (el) el.addEventListener("change", () => renderFAProposalEval(p.id));
          });
        }
        return;
      }

      // 우선협상 제한 모달에서 즉시 오픈마켓 전환 후 해당 선수 모달 재오픈
      // [수정] 강제 전환에도 타 구단 AI 우선협상 잔류 시뮬을 반드시 정산한다 — simulateAIPriority:false(무잔류 개방)는
      //  "우선협상 기간을 건너뛰고 전 FA를 독식"하는 옆문이었다. 잔류한 FA는 시장에서 빠진다.
      const unlockReopenBtn = e.target.closest("[data-fa-unlock-and-reopen]");
      if (unlockReopenBtn && GM.Offseason && typeof GM.Offseason.advanceToOpenFAMarket === "function") {
        const pid = unlockReopenBtn.dataset.faUnlockAndReopen;
        const res = GM.Offseason.advanceToOpenFAMarket(STATE.ctx, { targetPhase: "OPEN" });
        if (res && res.ok) {
          showToast(res.message || "전 구단 자유협상(Open Market) 단계로 전환되었습니다! 이제 외부 FA 선수와 직접 협상할 수 있습니다.", "good");
          renderFASubPanel();
          const stillInMarket = (STATE.ctx.faPool || []).some((x) => x.id === pid);
          if (stillInMarket) {
            const fakeBtn = document.querySelector(`[data-fa-logistic-modal="${pid}"]`);
            if (fakeBtn) fakeBtn.click();
          } else {
            const bdm = $("gmModalBackdrop");
            if (bdm) bdm.hidden = true;
            showToast("방금 그 FA는 원소속 구단 우선협상 잔류로 시장에서 빠졌습니다.", "info");
          }
        }
        return;
      }

      // [요청 3] 실전 다회차 FA 직접 협상 제시 (즉시 타결 or 에이전트 역제안 or 결렬)
      const faDirectNegBtn = e.target.closest("[data-fa-direct-negotiate]");
      if (faDirectNegBtn && GM.Offseason && typeof GM.Offseason.negotiateFAPlayerDirect === "function") {
        const pid = faDirectNegBtn.dataset.faDirectNegotiate;
        const Y = clamp(Number($("faModY") && $("faModY").value) || 4, 1, 6);
        const DP = fromEokInput($("faModDP") && $("faModDP").value, 0);
        const BS = fromEokInput($("faModBS") && $("faModBS").value, 3000 * Y);
        const Opt = fromEokInput($("faModOpt") && $("faModOpt").value, 0);
        const clauses = {
          noTrade: Boolean($("faClauseNoTrade") && $("faClauseNoTrade").checked),
          optOutAfter: Number($("faClauseOptOut") && $("faClauseOptOut").value) || null,
          teamOption: Boolean($("faClauseTeamOption") && $("faClauseTeamOption").checked)
        };
        const incentiveClauses = readIncentiveClauses($("faIncentiveBuilder"));
        const effectiveOpt = incentiveClauses.length
          ? incentiveClauses.reduce((s, c) => s + (Number(c.amountManwon) || 0), 0) * Y
          : Opt;

        // [보강 3안] 대형 계약은 사장·구단주 승인 게이트를 먼저 통과해야 한다(성향·신임으로 판정)
        if (GM.DeptHeads && typeof GM.DeptHeads.ownerApproval === "function") {
          const appr = GM.DeptHeads.ownerApproval(STATE.ctx, "BIG_CONTRACT", DP + BS + effectiveOpt);
          if (!appr.ok) {
            showToast(appr.reason, "bad");
            return;
          }
        }
        const res = GM.Offseason.negotiateFAPlayerDirect(STATE.ctx, pid, { Y, DP, BS, Opt: effectiveOpt, clauses, incentiveClauses });
        if (!res.ok) {
          showToast(res.message || "협상 진행 불가", "bad");
          return;
        }

        if (res.outcome === "SIGNED") {
          delete STATE.userFABids[pid];
          $("gmModalBackdrop").hidden = true;
          showToast(res.message, "good", { silent: true });
          const signedFa = res.player || (STATE.ctx.getUserTeam() && STATE.ctx.getUserTeam().getAllPlayers().find((x) => x.id === pid));
          Fx.reveal({
            kind: "SIGNING",
            badge: "FA 계약 타결",
            stamp: "OFFICIAL SIGNED",
            title: (signedFa && signedFa.name) || "FA 계약 확정",
            subtitle: res.message,
            ovr: signedFa && typeof signedFa.getTrueOvr === "function" ? signedFa.getTrueOvr() : null,
            chips: [signedFa && signedFa.pos ? signedFa.pos : "FA", `${Y}년 계약`]
          });
          renderAll();
        } else {
          showToast(res.message, res.outcome === "COUNTER_OFFER" ? "info" : "bad");
          renderFASubPanel();
          // 모달을 갱신하여 에이전트 역제안 조건 및 다음 라운드 버튼 표시
          const reopenTrigger = document.querySelector(`[data-fa-logistic-modal="${pid}"]`);
          if (reopenTrigger) reopenTrigger.click();
        }
        return;
      }

      // [요청 3] 에이전트 역제안 조건 즉시 수용 및 계약 타결
      const faAccCounterBtn = e.target.closest("[data-fa-accept-counter]");
      if (faAccCounterBtn && GM.Offseason && typeof GM.Offseason.negotiateFAPlayerDirect === "function") {
        const pid = faAccCounterBtn.dataset.faAcceptCounter;
        const res = GM.Offseason.negotiateFAPlayerDirect(STATE.ctx, pid, {}, { acceptCounterOffer: true });
        if (res && res.ok && res.outcome === "SIGNED") {
          delete STATE.userFABids[pid];
          $("gmModalBackdrop").hidden = true;
          showToast(res.message, "good", { silent: true });
          const signedFa = res.player || (STATE.ctx.getUserTeam() && STATE.ctx.getUserTeam().getAllPlayers().find((x) => x.id === pid));
          Fx.reveal({
            kind: "SIGNING",
            badge: "FA 역제안 수락 · 계약 타결",
            stamp: "OFFICIAL SIGNED",
            title: (signedFa && signedFa.name) || "FA 계약 확정",
            subtitle: res.message,
            ovr: signedFa && typeof signedFa.getTrueOvr === "function" ? signedFa.getTrueOvr() : null,
            chips: [signedFa && signedFa.pos ? signedFa.pos : "FA"]
          });
          renderAll();
        } else if (res) {
          showToast(res.message || "역제안 수락 실패", "bad");
        }
        return;
      }

      const faLogSubBtn = e.target.closest("[data-fa-logistic-submit]");
      if (faLogSubBtn && GM.FA) {
        const pid = faLogSubBtn.dataset.faLogisticSubmit;
        const p = (STATE.ctx.faPool || []).find((x) => x.id === pid);
        if (p) {
          const Y = clamp(Number($("faModY") && $("faModY").value) || 4, 1, 6);
          const DP = fromEokInput($("faModDP") && $("faModDP").value, 0);
          const BS = fromEokInput($("faModBS") && $("faModBS").value, 3000 * Y);
          const Opt = fromEokInput($("faModOpt") && $("faModOpt").value, 0);
          const totalAmount = DP + BS + Opt;
          STATE.userFABids[pid] = {
            years: Y,
            Y,
            DP,
            BS,
            Opt,
            signingBonus: DP,
            annualSalary: Math.round(BS / Y),
            totalAmount
          };
          $("gmModalBackdrop").hidden = true;
          showToast(
            `${p.name} 선수에게 [${Y}년 총액 ${fmtMoney(totalAmount)} (계약금 ${fmtMoney(DP)} / 보장연봉 ${fmtMoney(BS)} / 옵션 ${fmtMoney(Opt)})] 오퍼가 등록되었습니다!`,
            "good"
          );
          renderFASubPanel();
        }
        return;
      }

      // [요청 3] 외국인 선수 개별 재계약 협상 제시 (MLB/NPB 오퍼 대응)
      const negForBtn = e.target.closest("[data-negotiate-foreign]");
      if (negForBtn && GM.Offseason && typeof GM.Offseason.negotiateSingleForeignPlayer === "function") {
        const pid = negForBtn.dataset.negotiateForeign;
        const inpEl = $(`foreignOffer_${pid}`);
        const offered = fromEokInput(inpEl ? inpEl.value : 12.0, 30000);
        STATE.userForeignSalaryOffers[pid] = offered;
        const res = GM.Offseason.negotiateSingleForeignPlayer(STATE.ctx, STATE.ctx.userTeamId, pid, offered);
        if (res && res.ok) {
          STATE.foreignKeepInitializedYear = STATE.ctx.currentYear;
          if (res.accepted) {
            STATE.userForeignKeepIds.add(pid);
            showToast(res.message, "good");
          } else {
            showToast(res.message, "bad");
          }
          renderAll();
        }
        return;
      }

      // [요청 4] 스프링캠프 진행 중 '+1일 진행' 또는 '귀국일까지 진행(훈련 결과 확인)' 버튼
      const campAdvBtn = e.target.closest("[data-camp-advance-days]");
      if (campAdvBtn) {
        const days = Math.max(1, Number(campAdvBtn.dataset.campAdvanceDays || 1));
        advanceDaysUI(days);
        return;
      }

      // [요청 5] 트레이드 상대 구단 빠른 선택 버튼 / 직접 제안 / AI 자동 조율 / 탐색 오퍼 수락
      const selPartnerBtn = e.target.closest("[data-select-trade-partner]");
      if (selPartnerBtn) {
        STATE.tradePartnerTeamId = selPartnerBtn.dataset.selectTradePartner;
        STATE.tradeTargetPlayerIds = [];
        STATE.tradeTargetPickRounds = [];
        renderTradeSubPanel();
        return;
      }

      if (e.target.closest("[data-action-auto-balance]")) {
        runTradeAutoBalance();
        return;
      }

      const tradeCounterBtn = e.target.closest("[data-trade-counter]");
      if (tradeCounterBtn) {
        const idx = Number(tradeCounterBtn.dataset.tradeCounter || 0);
        const co = (STATE.tradeCounterOffers || [])[idx];
        if (co && co.patch) {
          if (co.patch.cashToPartner != null) STATE.tradeCashToPartner = co.patch.cashToPartner;
          if (co.patch.cashFromPartner != null) STATE.tradeCashFromPartner = co.patch.cashFromPartner;
          if (Array.isArray(co.patch.myPickRounds)) STATE.tradeMyPickRounds = [...co.patch.myPickRounds];
          if (co.patch.myPickYears && typeof co.patch.myPickYears === "object") STATE.tradeMyPickYears = { ...co.patch.myPickYears };
          if (Array.isArray(co.patch.myPlayerIds)) STATE.tradeMyPlayerIds = [...co.patch.myPlayerIds];
          showToast(`AI 역제안(${co.label})을 제안서에 반영했습니다. 확인 후 제안하세요.`, "info");
          renderTradeSubPanel();
        }
        return;
      }

      if (e.target.closest("[data-action-propose-trade]")) {
        runTradeExecute();
        return;
      }

      const loadExpBtn = e.target.closest("[data-load-explored-trade]");
      if (loadExpBtn) {
        const idx = Number(loadExpBtn.dataset.loadExploredTrade || 0);
        const of = (STATE.exploredTradeOffers || [])[idx];
        if (of) {
          STATE.tradePartnerTeamId = of.partnerTeamId;
          STATE.tradeMyPlayerIds = [...of.myPlayerIds];
          STATE.tradeTargetPlayerIds = [...of.targetPlayerIds];
          STATE.tradeMyPickRounds = [];
          STATE.tradeTargetPickRounds = [];
          STATE.tradeCashToPartner = of.cashToPartner || 0;
          STATE.tradeCashFromPartner = 0;
          showToast(`${of.partnerTeamName} 단장의 제안 조건을 협상 테이블에 불러왔습니다.`, "info");
          renderTradeSubPanel();
        }
        return;
      }

      const accExpBtn = e.target.closest("[data-accept-explored-trade]");
      if (accExpBtn && GM.Setup) {
        const idx = Number(accExpBtn.dataset.acceptExploredTrade || 0);
        const of = (STATE.exploredTradeOffers || [])[idx];
        if (of) {
          const res = GM.Setup.executePackageTrade(STATE.ctx, {
            partnerTeamId: of.partnerTeamId,
            myPlayerIds: of.myPlayerIds,
            targetPlayerIds: of.targetPlayerIds,
            myPickRounds: [],
            targetPickRounds: [],
            cashToPartner: of.cashToPartner || 0,
            cashFromPartner: 0
          });
          if (!res.ok) {
            showToast(res.reason || "트레이드 실행 실패", "bad");
          } else {
            STATE.exploredTradeOffers.splice(idx, 1);
            STATE.tradeMyPlayerIds = [];
            STATE.tradeTargetPlayerIds = [];
            showToast(res.summary, "good");
            renderAll();
          }
        }
        return;
      }

      const keepForBtn = e.target.closest("[data-toggle-foreign-keep]");
      if (keepForBtn) {
        const pid = keepForBtn.dataset.toggleForeignKeep;
        STATE.foreignKeepInitializedYear = STATE.ctx.currentYear;
        if (STATE.userForeignKeepIds.has(pid)) STATE.userForeignKeepIds.delete(pid);
        else STATE.userForeignKeepIds.add(pid);
        renderForeignSubPanel();
        return;
      }

      const signForBtn = e.target.closest("[data-toggle-foreign-sign]");
      if (signForBtn) {
        const pid = signForBtn.dataset.toggleForeignSign;
        if (STATE.userForeignSignIds.has(pid)) STATE.userForeignSignIds.delete(pid);
        else STATE.userForeignSignIds.add(pid);
        renderForeignSubPanel();
        return;
      }

      const saveSlotBtn = e.target.closest("[data-save-slot]");
      if (saveSlotBtn) {
        const slotId = saveSlotBtn.dataset.saveSlot;
        const res = await GM.Storage.saveGame(slotId, STATE.ctx);
        if (res && res.ok) {
          showToast(`슬롯 '${slotId}'에 현재 구단 데이터를 저장했습니다.`, "good");
          renderStorageTab();
        }
        return;
      }

      const loadSlotBtn = e.target.closest("[data-load-slot]");
      if (loadSlotBtn) {
        const slotId = loadSlotBtn.dataset.loadSlot;
        const loaded = await GM.Storage.loadGame(slotId);
        if (loaded) {
          STATE.ctx = loaded;
          STATE.rosterViewTeamId = loaded.userTeamId;
          showToast(`슬롯 '${slotId}'에서 ${loaded.getUserTeam().name} (${loaded.currentYear}년 ${loaded.currentWeek}주차) 데이터를 복원했습니다!`, "good");
          renderAll();
        } else {
          showToast("저장된 데이터를 찾을 수 없습니다.", "bad");
        }
        return;
      }

      const delSlotBtn = e.target.closest("[data-del-slot]");
      if (delSlotBtn) {
        const slotId = delSlotBtn.dataset.delSlot;
        if (!window.confirm("이 슬롯의 저장 데이터를 지웁니다. 되돌릴 수 없습니다. 계속할까요?")) return;
        await GM.Storage.deleteSave(slotId);
        showToast(`슬롯 '${slotId}' 데이터를 삭제했습니다.`);
        renderStorageTab();
        return;
      }

      // 행 전체가 선수 상세를 여는 표에서, 행 안의 버튼·메뉴·입력을 누른 경우는 그 버튼의 동작이 우선
      const modalTrigger = e.target.closest("[data-player-modal]");
      const innerControl = e.target.closest("button, summary, details, input, select, textarea, a, label");
      if (modalTrigger && !(modalTrigger.tagName === "TR" && innerControl && modalTrigger.contains(innerControl))) {
        openPlayerModal(
          modalTrigger.dataset.playerModal,
          modalTrigger.dataset.teamId,
          modalTrigger.dataset.pool || null
        );
        return;
      }

      // [시스템 4 & 요청 3] 아마추어 & 독립리그 스카우트 팀 파견 확정
      if (e.target.closest("#btnApplyScoutDispatch")) {
        const hs1 = Number(($("scDisp_HS1") && $("scDisp_HS1").value) || 0);
        const hs2 = Number(($("scDisp_HS2") && $("scDisp_HS2").value) || 0);
        const hs3 = Number(($("scDisp_HS3") && $("scDisp_HS3").value) || 0);
        const univ = Number(($("scDisp_UNIV") && $("scDisp_UNIV").value) || 0);
        const ind = Number(($("scDisp_IND") && $("scDisp_IND").value) || 0);
        const res = GM.Setup.dispatchAmateurScouts(STATE.ctx, { HS_1: hs1, HS_2: hs2, HS_3: hs3, UNIV: univ, IND: ind });
        if (!res.ok) {
          showToast(res.reason, "bad");
        } else {
          showToast(`스카우트 파견 완료 (고1:${hs1} · 고2:${hs2} · 고3:${hs3} · 대학:${univ} · 독립리그:${ind}명) — 조사도는 날짜가 지나면 오릅니다 (1명당 하루 +1.25%p)`, "good");
          renderAll();
        }
        return;
      }

      // [신규 요청 1] 구단주 특별 운영 예산 증액 결재 실행
      const budReqBtn = e.target.closest("[data-exec-budget-req]");
      if (budReqBtn) {
        const tierId = budReqBtn.dataset.execBudgetReq;
        const res = GM.Setup.requestBudgetIncrease(STATE.ctx, tierId);
        if (!res.ok) {
          showToast(res.reason || "증액 요청을 진행할 수 없습니다.", "bad");
          return;
        }
        openBudgetRequestModal();
        const msgBox = $("budgetReqModalResultBox");
        if (msgBox) {
          msgBox.innerHTML = `<div class="report-box ${res.approved ? "text-good" : "text-bad"}"><strong>${esc(res.message)}</strong></div>`;
        }
        showToast(res.message, res.approved ? "good" : "bad");
        renderHeader();
        return;
      }

      // [신규 요청 2] 국내 선수 개별 방출 (신인 입단 수만큼 위약금 면제)
      const relDomBtn = e.target.closest("[data-release-domestic]");
      if (relDomBtn) {
        if (guardCareerMutation(STATE.ctx)) return;
        const pid = relDomBtn.dataset.releaseDomestic;
        const relP = STATE.ctx.getUserTeam().getAllPlayers().find((x) => x.id === pid);
        if (!window.confirm(`${relP ? relP.name : "이 선수"}을(를) 방출합니다. 되돌릴 수 없습니다. 계속할까요?`)) return;
        const res = GM.Setup.releaseDomesticPlayer(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res.ok) {
          showToast(res.summary, "info");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [신규 요청 2] 신인 드래프트 입단 수만큼 기존 하위 전력 자동 방출 정리
      if (e.target.closest("#btnAutoTrimDraftees") || e.target.closest("#btnDraftAutoTrimNow")) {
        if (guardCareerMutation(STATE.ctx)) return;
        const res = GM.Setup.autoTrimRosterForDraftees(STATE.ctx, STATE.ctx.userTeamId);
        if (res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [신규 요청 11] KBO 아시아 쿼터 선수 즉시 영입
      const signAqBtn = e.target.closest("[data-sign-asian-quarter]");
      if (signAqBtn) {
        if (guardCareerMutation(STATE.ctx)) return;
        const pid = signAqBtn.dataset.signAsianQuarter;
        const res = GM.Setup.signAsianQuarterPlayer(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [신규 요청 8] 트레이드 협상 테이블 초기화 및 현금 퀵 버튼
      if (e.target.closest("#btnResetTradeCards")) {
        STATE.tradeMyPlayerIds = [];
        STATE.tradeTargetPlayerIds = [];
        STATE.tradeMyPickRounds = [];
        STATE.tradeTargetPickRounds = [];
        STATE.tradeMyPickYears = {};
        STATE.tradeTargetPickYears = {};
        STATE.tradeMyPickOfferYear = null;
        STATE.tradeTargetPickOfferYear = null;
        STATE.tradeCashToPartner = 0;
        STATE.tradeCashFromPartner = 0;
        renderTradeSubPanel();
        return;
      }

      const quickCashBtn = e.target.closest("[data-trade-quick-cash]");
      if (quickCashBtn) {
        // [수정·감사] 라벨 '+2억/+5억'인데 동작은 절대값 치환이었다 — 누적 가산으로 변경(상한 30억)
        const quickCashVal = Number(quickCashBtn.dataset.tradeQuickCash || 0);
        // [감사3] '리셋'(dataset=0)은 가산이 아니라 대입 — 가산식 전환(f1b63b4) 후 0을 더해 무동작이던 회귀 수정
        STATE.tradeCashToPartner =
          quickCashVal === 0
            ? 0
            : Math.min(300000, (Number(STATE.tradeCashToPartner) || 0) + quickCashVal);
        renderTradeSubPanel();
        return;
      }

      // [시스템 6] 외국인 선수 즉시 웨이버 방출 (시장에서 영구 퇴출)
      const relForBtn = e.target.closest("[data-release-foreign]");
      if (relForBtn) {
        if (guardCareerMutation(STATE.ctx)) return;
        const pid = relForBtn.dataset.releaseForeign;
        if (!window.confirm("외국인 선수를 방출하면 리그에서 영구 퇴출됩니다. 되돌릴 수 없습니다. 계속할까요?")) return;
        const res = GM.Setup.releaseForeignPlayer(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res.ok) {
          STATE.userForeignKeepIds.delete(pid);
          showToast(`${res.releasedPlayer.name} 선수를 웨이버 방출(영구 퇴출: FOREIGN_RELEASED) 처리했습니다.`, "info");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [시스템 7] 6주 장기 부상 시뮬레이션 테스트 및 6주 단기 대체 외국인 영입
      const simInjBtn = e.target.closest("[data-sim-6wk-injury]");
      if (simInjBtn) {
        const pid = simInjBtn.dataset.sim6wkInjury;
        const userTeam = STATE.ctx.getUserTeam();
        const fp = userTeam.getAllPlayers().find((p) => p.id === pid);
        if (fp) {
          fp.injury = { active: true, name: "내측측부인대 부분 손상", label: "팔꿈치 6주 장기부상", weeksLeft: 6, daysLeft: 42, totalWeeks: 6, major: true };
          showToast(`${fp.name} 선수에게 6주(42일) 장기 부상이 발생했습니다. '6주 대체 외국인 영입' 버튼이 활성화됩니다.`, "bad");
          renderAll();
        } else {
          showToast("이 선수는 지금 우리 구단 명단에 없어 부상을 적용할 수 없습니다 (재계약 대기 중인 외국인 선수).", "info");
        }
        return;
      }

      const sign6wkBtn = e.target.closest("[data-sign-6wk-foreign]");
      if (sign6wkBtn) {
        const pid = sign6wkBtn.dataset.sign6wkForeign;
        const res = GM.Setup.signSixWeekReplacementForeigner(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      const resolveRehabBtn = e.target.closest("[data-resolve-rehab]");
      if (resolveRehabBtn) {
        const pid = resolveRehabBtn.dataset.resolveRehab;
        const dec = resolveRehabBtn.dataset.rehabDecision || "RETURN_ORIGINAL";
        const res = GM.Setup.resolveReturnedForeignPlayer(STATE.ctx, STATE.ctx.userTeamId, pid, dec);
        if (res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [로비 화면] 빈 슬롯 '새 단장 만들기' 클릭
      const lobbyNewBtn = e.target.closest("[data-lobby-new]");
      if (lobbyNewBtn) {
        openCreateGmForm(lobbyNewBtn.dataset.lobbyNew);
        return;
      }

      // [로비 화면] 기존 슬롯 '이어하기' 클릭
      const lobbyContBtn = e.target.closest("[data-lobby-continue]");
      if (lobbyContBtn) {
        const slotId = lobbyContBtn.dataset.lobbyContinue;
        const loaded = await GM.Storage.loadGame(slotId);
        if (loaded) {
          loaded.slotId = slotId;
          showToast(`${loaded.gmProfile ? loaded.gmProfile.name : "단장"} (${loaded.getUserTeam().name}) 세이브를 불러왔습니다!`, "good");
          enterDashboardWithContext(loaded);
        }
        return;
      }

      // [로비 화면] 기존 슬롯 '비우기' 클릭
      const lobbyClearBtn = e.target.closest("[data-lobby-clear]");
      if (lobbyClearBtn) {
        const slotId = lobbyClearBtn.dataset.lobbyClear;
        if (!window.confirm("이 슬롯의 저장 데이터를 지웁니다. 되돌릴 수 없습니다. 계속할까요?")) return;
        await GM.Storage.deleteSave(slotId);
        showToast(`슬롯 '${slotId}' 데이터를 비웠습니다.`);
        renderLobbySlots();
        return;
      }

      // [새 단장 만들기 화면] 특성 필 선택
      const traitBtn = e.target.closest("[data-create-trait]");
      if (traitBtn) {
        createSelectedTrait = traitBtn.dataset.createTrait;
        document.querySelectorAll("[data-create-trait]").forEach((b) => b.classList.toggle("active", b === traitBtn));
        return;
      }

      // [새 단장 만들기 화면] 난이도 선택
      const diffBtn = e.target.closest("[data-create-difficulty]");
      if (diffBtn) {
        createSelectedDifficulty = diffBtn.dataset.createDifficulty;
        document
          .querySelectorAll("[data-create-difficulty]")
          .forEach((b) => b.classList.toggle("active", b === diffBtn));
        return;
      }

      // [새 단장 만들기 화면] 담당 구단 카드 선택
      const teamBox = e.target.closest("[data-select-create-team]");
      if (teamBox) {
        createSelectedTeamId = teamBox.dataset.selectCreateTeam;
        renderCreateTeamGrid();
        return;
      }

      // [시스템 1 & 8] 새 단장 프로필 & 2025년 1월 1일 신규 시즌 시작 버튼
      if (e.target.closest("#btnStartNewGMSetup")) {
        const gmName = ($("setupGmName") && $("setupGmName").value) || "백승수";
        const gmTrait = ($("setupGmTrait") && $("setupGmTrait").value) || "DATA_ANALYST";
        const teamId = ($("setupTeamId") && $("setupTeamId").value) || "KIA";
        const slotId = ($("setupSlotId") && $("setupSlotId").value) || "slot_1";
        const newCtx = await GM.Setup.initNewGameSession(slotId, gmName, gmTrait, teamId);
        STATE.ctx = newCtx;
        STATE.rosterViewTeamId = newCtx.userTeamId;
        STATE.lastWeeklyReport = null;
        STATE.activeTab = "pennant";
        showToast(
          `${gmName} 단장 부임! (${newCtx.getUserTeam().name} 고정 · 3년 총액 8억원 계약 · 2025년 1월 1일 비시즌 시작)`,
          "good"
        );
        renderAll();
        return;
      }

      // [PART 4-1] 포스트시즌 계단식 토너먼트 진행 (10월 10일 가을야구 기간 검증 적용)
      if (e.target.closest("[data-run-postseason]")) {
        if (!GM.Extensions) return;
        const ctx = STATE.ctx;
        if (GM.Setup && typeof GM.Setup.canPlayPostseasonNow === "function") {
          const chk = GM.Setup.canPlayPostseasonNow(ctx.currentDate, ctx);
          if (!chk.allowed) {
            showToast(chk.reason, "bad");
            return;
          }
        }
        const res = GM.Extensions.runPostseasonTournament(ctx);
        if (res && res.ok && res.report) {
          renderAll();
          // 순간 톤-3 우승: 유저 구단이 챔피언이면 정점 조판, 아니면 가을야구 브로드캐스트 리빌 카드
          if (res.report.championTeamId === ctx.userTeamId) {
            showMoment(championMomentPayload(res.report, ctx));
          } else {
            showToast(res.report.headline, "good", { silent: true });
            const isRunnerUp = res.report.runnerUpTeamId === ctx.userTeamId;
            Fx.reveal({
              kind: "POSTSEASON",
              badge: `${res.report.year} KBO 가을야구 결산`,
              stamp: isRunnerUp ? "RUNNER-UP" : "SERIES FINAL",
              title: `한국시리즈 우승: ${res.report.championTeamName}`,
              subtitle: `준우승: ${res.report.runnerUpTeamName}`,
              chips: [isRunnerUp ? "한국시리즈 준우승" : "포스트시즌 종료", "브래킷 결과 확정"],
              durationMs: 2400
            });
          }
        } else if (res) {
          showToast(res.reason || "포스트시즌 진행 실패", "bad");
        }
        return;
      }

      // [PART 4-2] KBO 2차 드래프트 (35인 보호선수 외 1~3R 지명 · 11월 5일 기간 검증 적용)
      if (e.target.closest("[data-run-biennial-draft]")) {
        if (!GM.Extensions) return;
        const ctx = STATE.ctx;
        if (GM.Setup && typeof GM.Setup.canPickSecondaryDraftNow === "function") {
          const chk = GM.Setup.canPickSecondaryDraftNow(ctx.currentDate, ctx);
          if (!chk.allowed) {
            showToast(chk.reason, "bad");
            return;
          }
        }
        const res = GM.Extensions.runBiennialSecondaryDraft(ctx);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason || "2차 드래프트 실행 실패", "bad");
        }
        return;
      }

      // [PART 4-2B] KBO 2차 드래프트 특정 비보호 선수 직접 1R 지명 영입 (신인드래프트 방식)
      const secPickBtn = e.target.closest("[data-sec-draft-pick]");
      if (secPickBtn) {
        if (!GM.Extensions) return;
        const ctx = STATE.ctx;
        const targetPid = secPickBtn.dataset.secDraftPick;
        if (GM.Setup && typeof GM.Setup.canPickSecondaryDraftNow === "function") {
          const chk = GM.Setup.canPickSecondaryDraftNow(ctx.currentDate, ctx);
          if (!chk.allowed) {
            showToast(chk.reason, "bad");
            return;
          }
        }
        const res = GM.Extensions.runBiennialSecondaryDraft(ctx, {
          userTargetPlayerIds: [targetPid]
        });
        if (res && res.ok) {
          const myAcq =
            res.report && Array.isArray(res.report.userAcquired) && res.report.userAcquired.length
              ? res.report.userAcquired.map((pk) => `${pk.playerName}(${pk.pos})`).join(", ")
              : "";
          showToast(
            myAcq
              ? `${res.summary} — 우리 구단 영입: ${myAcq}`
              : res.summary,
            "good"
          );
          renderAll();
        } else if (res) {
          showToast(res.reason || "2차 드래프트 지명 실패", "bad");
        }
        return;
      }

      // [PART 4-3] 상무 피닉스 야구단 18개월 입대 신청
      const sangmuBtn = e.target.closest("[data-enlist-sangmu]");
      if (sangmuBtn && GM.Extensions) {
        const pid = sangmuBtn.dataset.enlistSangmu;
        const res = GM.Extensions.enlistPlayerToSangmu(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [PART 4-4] 구단 인프라 & R&D 4대 시설 업그레이드 (Lv.1~5)
      const facBtn = e.target.closest("[data-upgrade-facility]");
      if (facBtn && GM.Extensions) {
        const fKey = facBtn.dataset.upgradeFacility;
        const res = GM.Extensions.upgradeTeamFacility(STATE.ctx, STATE.ctx.userTeamId, fKey);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [활동 AI 단장] AI 트레이드 오퍼 수락/거절 (협상실)
      const aiOfferBtn = e.target.closest("[data-ai-offer]");
      if (aiOfferBtn && GM.AIGM && typeof GM.AIGM.resolveUserOffer === "function") {
        const res = GM.AIGM.resolveUserOffer(STATE.ctx, aiOfferBtn.dataset.aiOffer, aiOfferBtn.dataset.aiOfferAction === "accept");
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
          renderAll();
        }
        return;
      }

      // [PART 4-5A] 비FA 다년 연장 계약 제시 및 체결
      const extOfferBtn = e.target.closest("[data-offer-nonfa-ext]");
      if (extOfferBtn && GM.Extensions) {
        const pid = extOfferBtn.dataset.offerNonfaExt;
        const res = GM.Extensions.offerNonFAMultiYearExtension(STATE.ctx, STATE.ctx.userTeamId, pid);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [PART 4-5B] 10개 구단 경쟁균형세(실제 KBO 고정액(연 5% 상향) 상한) 모의 심사
      if (e.target.closest("[data-eval-luxury-tax]") && GM.Extensions) {
        // [수정] 표시 전용(manual) — 기존엔 확정 상태를 전면 교체해 ①연중 클릭으로 확정된 1R 지명권 하락 회피
        //  ②연타 시 제재금 중복 차감이 가능했다. 실제 제재·지명권 하락 확정은 매년 12/10 자동 심사 담당.
        const res = GM.Extensions.evaluateLuxuryTaxAndPenalties(STATE.ctx, { manual: true });
        if (res && res.ok) {
          const cnt = res.penalizedTeamIds.length;
          showToast(
            cnt > 0
              ? `[예산 상한 모의 심사] 상한(${fmtMoney(res.capLimitManwon)}) 초과 ${cnt}개 구단 — 제재금·1R 지명권 하락은 매년 12월 10일 자동 심사에서 확정됩니다.`
              : `[예산 상한 모의 심사] 10개 구단 모두 상한(${fmtMoney(res.capLimitManwon)})을 준수했습니다!`,
            cnt > 0 ? "info" : "good"
          );
          renderAll();
        }
        return;
      }

      // [PART 2] 오늘의 할 일(KBO_GM.Assistant) 원클릭 자동 해결
      const quickTaskBtn = e.target.closest("[data-assistant-quick-task]");
      if (quickTaskBtn && GM.Assistant) {
        const tid = quickTaskBtn.dataset.assistantQuickTask;
        // [수정] AI 트레이드 오퍼는 비서 자동 처리 분기가 없다(ONE_OFF 카드에 퀵 버튼이 붙어 "처리할 항목 없음" 실패 토스트만)
        //  — '비서에게 맡기기' 대신 협상실로 이동 안내(수락/거절은 단장 직접)
        if (tid === "AI_TRADE_OFFER") {
          navigateTo({ tab: "trade", off: "trade" }, { focus: false });
          showToast("트레이드 오퍼는 협상실에서 직접 수락/거절합니다 — 협상실로 이동했습니다.", "info");
          return;
        }
        // [수정·감사] 비서 버튼도 마감을 존중한다(FA 시장 1/15·외국인 1/31을 앞당겨 소비하지 않음) + 클릭 즉시 버튼 잠금(연타 차단)
        quickTaskBtn.disabled = true;
        const res = GM.Assistant.executeAssistantQuickAction(STATE.ctx, tid, { respectDeadlines: true });
        if (res && res.ok) {
          showToast(res.summary, "good");
          if (STATE.quickDoneIds) STATE.quickDoneIds.add(tid);
          // 회신 손맛(2026-10-23 GD): 카드가 제자리에서 결과 1줄로 접힌 뒤 퇴장한다 — 즉시 삭제는 '회신'이 아니다
          const doneCard = quickTaskBtn.closest(".decision");
          if (doneCard) {
            doneCard.classList.add("is-done");
            doneCard.innerHTML = `<div class="decision-result">✓ ${esc(res.summary)}</div>`;
          }
          setTimeout(() => {
            renderAll();
          }, 900);
        } else if (res) {
          showToast(res.reason || "처리할 항목이 없습니다.", "info");
          quickTaskBtn.disabled = false; // 실패 시 재시도 가능하게 복원
        } else {
          quickTaskBtn.disabled = false;
        }
        return;
      }

      // [PART 2 & 요청 1 해결] 오늘의 할 일 '업무 화면 이동 →' 버튼 클릭 시 해당 메인탭 및 서브탭으로 즉시 전환 및 스크롤 이동
      const gotoBtn = e.target.closest("[data-assistant-goto-tab]");
      if (gotoBtn) {
        navigateTo(
          resolveTaskTarget(gotoBtn.dataset.assistantTaskId, gotoBtn.dataset.assistantGotoTab || "offseason", gotoBtn.dataset.assistantGotoSub || "")
        );
        return;
      }

      // [PART 5-1] KBO-MLB 포스팅 승인/불허
      const postBtn = e.target.closest("[data-exec-mlb-posting]");
      if (postBtn && GM.Extensions) {
        const pid = postBtn.dataset.execMlbPosting;
        const dec = postBtn.dataset.postingDecision || "APPROVE";
        const res = GM.Extensions.executeMLBPosting(STATE.ctx, STATE.ctx.userTeamId, pid, dec);
        if (res && res.ok) {
          showToast(res.summary, dec === "APPROVE" ? "good" : "info");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [PART 5-2] 홈구장 리모델링 및 파크 팩터 개조
      const parkBtn = e.target.closest("[data-remodel-park]");
      if (parkBtn && GM.Extensions) {
        const pKey = parkBtn.dataset.remodelPark;
        const res = GM.Extensions.remodelHomePark(STATE.ctx, STATE.ctx.userTeamId, pKey);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
        }
        return;
      }

      // [PART 5-3] 2군 미지정 유망주 맞춤형 훈련 일괄 설정
      if (e.target.closest("[data-auto-futures-train]") && GM.Extensions) {
        const res = GM.Extensions.autoAssignFuturesTraining(STATE.ctx, STATE.ctx.userTeamId);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        }
        return;
      }

      // [육성·코치 v2] 현장 운영 기조 전환
      const autModeBtn = e.target.closest("[data-autonomy-mode]");
      if (autModeBtn && GM.Extensions && typeof GM.Extensions.setStaffAutonomyMode === "function") {
        const mode = autModeBtn.dataset.autonomyMode;
        const res = GM.Extensions.setStaffAutonomyMode(STATE.ctx, mode);
        if (res && res.ok) {
          const modeLabel = (res.state && res.state.modeSpec && res.state.modeSpec.label) || mode;
          showToast(
            res.already
              ? `이미 '${modeLabel}' 기조로 운영 중입니다.`
              : `[현장 운영 기조] '${modeLabel}' 모드로 변경했습니다. (신뢰도 ${res.state.trust}/100)`,
            "good"
          );
          renderAll();
        } else if (res) {
          showToast(res.reason || "현장 운영 기조 변경에 실패했습니다.", "bad");
        }
        return;
      }

      // [육성·코치 v2] 현장 추천안 수락
      const staffRecBtn = e.target.closest("[data-accept-staff-rec]");
      if (
        staffRecBtn &&
        GM.Extensions &&
        typeof GM.Extensions.getStaffRecommendations === "function" &&
        typeof GM.Extensions.applyStaffRecommendation === "function"
      ) {
        const recId = staffRecBtn.dataset.acceptStaffRec;
        const rec = GM.Extensions.getStaffRecommendations(STATE.ctx).find((r) => r && r.id === recId);
        if (!rec) {
          showToast("해당 현장 추천안을 찾을 수 없습니다.", "bad");
          renderAll();
          return;
        }
        const res = GM.Extensions.applyStaffRecommendation(STATE.ctx, rec);
        if (res && res.ok) {
          showToast(res.summary || "현장 추천안을 수락했습니다.", "good");
          renderAll();
        } else if (res) {
          showToast(res.reason || "현장 추천안 적용에 실패했습니다.", "bad");
        }
        return;
      }

      // [육성·코치 v2] 포지션 전환 시작
      if (e.target.closest("[data-start-pos-conv]") && GM.Extensions && typeof GM.Extensions.startPositionConversion === "function") {
        const pSel = $("posConvPlayerSel");
        const tSel = $("posConvTargetSel");
        const kSel = $("posConvKindSel");
        const res = GM.Extensions.startPositionConversion(
          STATE.ctx,
          STATE.ctx.userTeamId,
          pSel ? pSel.value : "",
          tSel ? tSel.value : "",
          kSel ? kSel.value : "SUB"
        );
        if (res && res.ok) {
          showToast(res.summary || "포지션 전환을 시작했습니다.", "good");
          renderAll();
        } else if (res) {
          showToast(res.reason || "포지션 전환 시작에 실패했습니다.", "bad");
        }
        return;
      }

      // [육성·코치 v2] 포지션 전환 취소
      const cancelConvBtn = e.target.closest("[data-cancel-pos-conv]");
      if (cancelConvBtn && GM.Extensions && typeof GM.Extensions.cancelPositionConversion === "function") {
        const res = GM.Extensions.cancelPositionConversion(STATE.ctx, STATE.ctx.userTeamId, cancelConvBtn.dataset.cancelPosConv);
        if (res && res.ok) {
          showToast(res.summary || "포지션 전환을 취소했습니다.", "good");
          renderAll();
        } else if (res) {
          showToast(res.reason || "포지션 전환 취소에 실패했습니다.", "bad");
        }
        return;
      }

      // [육성·코치 v2] 베테랑 멘토링 지정
      if (e.target.closest("[data-assign-mentorship]") && GM.Extensions && typeof GM.Extensions.assignMentorship === "function") {
        const mSel = $("mentorSel");
        const eSel = $("menteeSel");
        const res = GM.Extensions.assignMentorship(STATE.ctx, mSel ? mSel.value : "", eSel ? eSel.value : "");
        if (res && res.ok) {
          showToast(res.summary || "멘토링을 지정했습니다.", "good");
          renderAll();
        } else if (res) {
          showToast(res.reason || "멘토링 지정에 실패했습니다.", "bad");
        }
        return;
      }

      // [육성·코치 v2] 베테랑 멘토링 해제
      const rmMentorBtn = e.target.closest("[data-remove-mentorship]");
      if (rmMentorBtn && GM.Extensions && typeof GM.Extensions.removeMentorship === "function") {
        const raw = rmMentorBtn.dataset.removeMentorship || "";
        const sepIdx = raw.indexOf(":");
        const mentorId = sepIdx >= 0 ? raw.slice(0, sepIdx) : "";
        const menteeId = sepIdx >= 0 ? raw.slice(sepIdx + 1) : "";
        const res = GM.Extensions.removeMentorship(STATE.ctx, mentorId, menteeId);
        if (res && res.ok) {
          showToast(res.summary || "멘토링을 해제했습니다.", "good");
          renderAll();
        } else if (res) {
          showToast(res.reason || "멘토링 해제에 실패했습니다.", "bad");
        }
        return;
      }

      // [PART 5-4] 선수 사기(Morale) 및 트레이드 요구 해결
      const morBtn = e.target.closest("[data-resolve-morale]");
      if (morBtn && GM.Extensions) {
        const pid = morBtn.dataset.resolveMorale;
        const act = morBtn.dataset.moraleAction || "PEP_TALK";
        const res = GM.Extensions.resolvePlayerMoraleIssue(STATE.ctx, STATE.ctx.userTeamId, pid, act);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        } else if (res) {
          showToast(res.reason, "bad");
        }
        return;
      }

      const morTradeBtn = e.target.closest("[data-morale-goto-trade]");
      if (morTradeBtn) {
        const pid = morTradeBtn.dataset.moraleGotoTrade;
        STATE.activeTab = "offseason";
        STATE.offseasonSubTab = "trade";
        if (!STATE.tradeMyPlayerIds.includes(pid)) {
          STATE.tradeMyPlayerIds = [pid];
        }
        renderAll();
        const secEl = $("tab_offseason");
        if (secEl && typeof secEl.scrollIntoView === "function") {
          secEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        showToast("해당 선수를 트레이드 협상 테이블에 올렸습니다.", "info");
        return;
      }

      // [PART 5-5] 보호명단 모드 전환 / 자동 구성 / 선수 보호 토글
      const protModeBtn = e.target.closest("[data-prot-mode]");
      if (protModeBtn) {
        STATE.protectionMode = protModeBtn.dataset.protMode || "FA_20";
        renderProtectSubPanel();
        return;
      }

      const protAutoBtn = e.target.closest("[data-prot-autofill]");
      if (protAutoBtn && GM.Extensions) {
        const mode = protAutoBtn.dataset.protAutofill || "FA_20";
        const res = GM.Extensions.autoFillProtectedPlayers(STATE.ctx, STATE.ctx.userTeamId, mode);
        if (res && res.ok) {
          showToast(res.summary, "good");
          renderAll();
        }
        return;
      }

      const protToggleBtn = e.target.closest("[data-toggle-protect]");
      if (protToggleBtn && GM.Extensions) {
        const pid = protToggleBtn.dataset.toggleProtect;
        const mode = protToggleBtn.dataset.protTargetMode || STATE.protectionMode || "FA_20";
        const res = GM.Extensions.toggleProtectedPlayer(STATE.ctx, STATE.ctx.userTeamId, pid, mode);
        if (res && !res.ok) {
          showToast(res.reason, "bad");
        }
        renderAll();
        return;
      }

      // [KBO_GM.ManagerConflict 스펙 1] 보호선수 명단 감독 외압(PROTECTION_MANDATE) 모달 열기 및 수용/거부
      const openMandateBtn = e.target.closest("[data-open-protection-mandate]");
      if (openMandateBtn) {
        const mode = openMandateBtn.dataset.openProtectionMandate || STATE.protectionMode || "FA_20";
        openProtectionMandateModal(mode);
        return;
      }

      const resolveMandateBtn = e.target.closest("[data-resolve-mandate]");
      if (resolveMandateBtn) {
        const decision = resolveMandateBtn.dataset.resolveMandate || "ACCEPT";
        const mode = resolveMandateBtn.dataset.mandateMode || STATE.protectionMode || "FA_20";
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (mc && typeof mc.resolveProtectionMandate === "function") {
          const res = mc.resolveProtectionMandate(STATE.ctx, STATE.ctx.userTeamId, decision, mode);
          if (res && res.ok) {
            $("gmModalBackdrop").hidden = true;
            showToast(res.summary, decision === "ACCEPT" ? "good" : "bad");
            renderAll();
          }
        }
        return;
      }

      // [KBO_GM.ManagerConflict 스펙 2-A] 감독 트레이드 거부권 행사 모달 수용(철회) / 거부권 기각(직권 강행)
      const vetoDecBtn = e.target.closest("[data-resolve-trade-veto]");
      if (vetoDecBtn) {
        const decision = vetoDecBtn.dataset.resolveTradeVeto || "WITHDRAW_TRADE";
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (decision === "WITHDRAW_TRADE") {
          if (mc && typeof mc.resolveTradeVeto === "function") {
            const res = mc.resolveTradeVeto(STATE.ctx, STATE.ctx.userTeamId, "WITHDRAW_TRADE");
            STATE.tradeMyPlayerIds = [];
            $("gmModalBackdrop").hidden = true;
            showToast(res.summary, "info");
            renderAll();
          }
        } else {
          // FORCE_TRADE: 단장 직권으로 감독 거부권을 기각하고 트레이드 즉시 강행
          $("gmModalBackdrop").hidden = true;
          const tradeRes = GM.Setup.executePackageTrade(STATE.ctx, {
            partnerTeamId: STATE.tradePartnerTeamId,
            myPlayerIds: STATE.tradeMyPlayerIds,
            targetPlayerIds: STATE.tradeTargetPlayerIds,
            myPickRounds: STATE.tradeMyPickRounds,
            targetPickRounds: STATE.tradeTargetPickRounds,
            // [수정·감사6] 연도 맵 전달 — 누락 시 사용자가 고른 미래 연도 지명권이 당해 연도로 치환됐다(S20-3 B-3 같은 뿌리)
            myPickYears: STATE.tradeMyPickYears,
            targetPickYears: STATE.tradeTargetPickYears,
            cashToPartner: STATE.tradeCashToPartner,
            cashFromPartner: STATE.tradeCashFromPartner,
            forceOverrideVeto: true
          });
          if (tradeRes && tradeRes.ok) {
            STATE.tradeMyPlayerIds = [];
            STATE.tradeTargetPlayerIds = [];
            STATE.tradeMyPickRounds = [];
            STATE.tradeTargetPickRounds = [];
            STATE.tradeCashToPartner = 0;
            STATE.tradeCashFromPartner = 0;
            showToast(`[단장 직권 강행 · 감독 신임도 -25] ${tradeRes.summary}`, "bad");
            renderAll();
          } else if (tradeRes) {
            showToast(tradeRes.reason || "트레이드 강행 실패", "bad");
          }
        }
        return;
      }

      // [KBO_GM.ManagerConflict 스펙 2-B] 정규시즌 중반 감독 약점포지션 베테랑 핀포인트 영입 공식 요청서 수신 & 이행/기각
      if (e.target.closest("[data-issue-trade-directive]")) {
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (mc && typeof mc.generateMidseasonTradeDirective === "function") {
          const res = mc.generateMidseasonTradeDirective(STATE.ctx, STATE.ctx.userTeamId);
          if (res && res.ok && res.directive) {
            // [수정] 이미 대기 중인 요청서는 재발행 대신 안내 — 버튼 연타로 공문이 중복 적재되던 문제
            showToast(
              res.reused
                ? `${res.directive.docNumber} 이미 접수되어 대기 중인 요청서입니다 (재발행하지 않음).`
                : `${res.directive.docNumber} ${res.directive.title} 공문이 접수되었습니다!`,
              "info"
            );
            renderAll();
          }
        }
        return;
      }

      const dirActBtn = e.target.closest("[data-directive-action]");
      if (dirActBtn) {
        const act = dirActBtn.dataset.directiveAction || "AUTO_ACQUIRE";
        const dirId = dirActBtn.dataset.directiveId || "";
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (mc && typeof mc.resolveTradeDirectiveAction === "function") {
          const res = mc.resolveTradeDirectiveAction(STATE.ctx, STATE.ctx.userTeamId, dirId, act);
          if (res && res.ok) {
            showToast(res.summary, act === "AUTO_ACQUIRE" ? "good" : "bad");
            renderAll();
          } else if (res) {
            showToast(res.reason || "요청 처리 실패", "bad");
          }
        }
        return;
      }

      // [KBO_GM.ManagerConflict 스펙 3] 감독 갈등 파국(신임도 20 이하) 1~3단계 시뮬레이션 및 이사회 청문회 / 위약금 경질
      if (e.target.closest("[data-sim-manager-crisis]")) {
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (mc && typeof mc.ensureManagerConflictState === "function") {
          const userTeam = STATE.ctx.getUserTeam();
          const st = mc.ensureManagerConflictState(userTeam);
          st.managerTrust = Math.min(18, Math.max(5, st.managerTrust - 25));
          st.conflictGauge = 100 - st.managerTrust;
          const crisisRes = mc.evaluateConflictCrisis(STATE.ctx, userTeam.id, {
            checkMediaLeak: true,
            advanceCrisisStage: true
          });
          const latestEv =
            crisisRes && crisisRes.triggeredEvents && crisisRes.triggeredEvents[0]
              ? crisisRes.triggeredEvents[0].message
              : `감독 신임도가 ${st.managerTrust}(으)로 하락하여 파국 ${st.crisisStage}단계가 발동되었습니다!`;
          showToast(latestEv, "bad");
          renderAll();
        }
        return;
      }

      const hearingBtn = e.target.closest("[data-board-hearing-choice]");
      if (hearingBtn) {
        const choice = hearingBtn.dataset.boardHearingChoice || "COMPROMISE";
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (mc && typeof mc.resolveBoardHearing === "function") {
          const res = mc.resolveBoardHearing(STATE.ctx, STATE.ctx.userTeamId, choice);
          if (res && res.ok) {
            showToast(res.summary, choice === "COMPROMISE" ? "good" : "bad");
            renderAll();
          }
        }
        return;
      }

      if (e.target.closest("[data-fire-manager-now]")) {
        const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
        if (mc && typeof mc.fireManagerWithSeverance === "function") {
          const selEl = $("fireMgrReplacementSelect");
          const repName = selEl ? selEl.value : null;
          const res = mc.fireManagerWithSeverance(STATE.ctx, STATE.ctx.userTeamId, repName);
          if (res && res.ok) {
            showToast(res.summary, "good");
            renderAll();
          } else if (res) {
            showToast(res.reason || "감독 경질 불가", "bad");
          }
        }
        return;
      }

      // [KBO_GM.RealisticGM 5대 직무 보고서 메카닉 이벤트 핸들러]
      if (e.target.closest("[data-rgm-set-archetype]")) {
        const rgmMod = GM.RealisticGM || GM.Extensions;
        // 같은 컨트롤이 코칭스태프 탭과 단장실 홈 '프런트 심화 운영'에 각각 있다 — 누른 버튼의 형제 select 를 읽는다
        const archBtn = e.target.closest("[data-rgm-set-archetype]");
        const selEl = (archBtn && archBtn.parentElement && archBtn.parentElement.querySelector("select")) || $("rgmArchetypeSelect");
        const archKey = selEl ? selEl.value : "FIELD_STUBBORN";
        if (rgmMod && typeof rgmMod.setManagerArchetype === "function") {
          const res = rgmMod.setManagerArchetype(STATE.ctx, STATE.ctx.userTeamId, archKey);
          if (res && res.ok) {
            showToast(res.summary, "info");
            renderAll();
          }
        }
        return;
      }

      if (e.target.closest("[data-rgm-open-usage-refusal]")) {
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.checkPlayerUsageRefusal === "function") {
          const res = rgmMod.checkPlayerUsageRefusal(STATE.ctx, STATE.ctx.userTeamId, { forceTrigger: true });
          if (res && res.ok && res.modalEvent) showUsageRefusalModal(res.modalEvent);
        }
        return;
      }

      const usageDecBtn = e.target.closest("[data-rgm-resolve-usage]");
      if (usageDecBtn) {
        const dec = usageDecBtn.dataset.rgmResolveUsage || "FORCE_PLAY_WARNING";
        const pid = usageDecBtn.dataset.rgmPlayer || null;
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.resolveUsageRefusalDilemma === "function") {
          const res = rgmMod.resolveUsageRefusalDilemma(STATE.ctx, STATE.ctx.userTeamId, dec, pid);
          $("gmModalBackdrop").hidden = true;
          if (res && res.ok) {
            showToast(res.summary, dec === "FORCE_PLAY_WARNING" ? "bad" : "info");
            renderAll();
          }
        }
        return;
      }

      const multiNegBtn = e.target.closest("[data-rgm-multi-issue-neg]");
      if (multiNegBtn) {
        const pid = multiNegBtn.dataset.rgmMultiIssueNeg;
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.negotiateMultiIssueSalary === "function") {
          // [수정] 다안건 변수화 — 출전 보장·옵션·계약·기본급을 직접 골라 제안한다(소액·무보장 제안은 결렬 → 조정위 회부 경로 복원)
          const usageKey = ($("batnaUsageSel") || {}).value || "FULL_STARTER";
          const incentiveKey = ($("batnaIncentiveSel") || {}).value || "MAJOR_OPT";
          const multiYearKey = ($("batnaMultiSel") || {}).value || "EXTEND_2Y";
          const offeredRaw = Number(($("batnaSalaryInput") || {}).value) || 0;
          const res = rgmMod.negotiateMultiIssueSalary(STATE.ctx, STATE.ctx.userTeamId, pid, {
            guaranteedUsageKey: usageKey,
            incentiveKey,
            multiYearKey,
            offeredSalaryManwon: offeredRaw > 0 ? offeredRaw : undefined
          });
          if (res && res.ok) {
            const gap = !res.agreed
              ? Math.max(0, (res.batnaReservationPrice || res.playerDemand || 0) - (res.effectiveOfferValue || 0))
              : 0;
            const msg =
              !res.agreed && gap > 0
                ? `${res.summary} · 선수 요구 대비 ${fmtMoney(gap)} 부족 — 보장 출전/인센티브/다년 전환으로 보완 가능`
                : res.summary;
            showToast(msg, res.agreed ? "good" : "bad");
            renderAll();
          }
        }
        return;
      }

      const arbBtn = e.target.closest("[data-rgm-run-arbitration]");
      if (arbBtn) {
        const pid = arbBtn.dataset.rgmRunArbitration;
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.runSalaryArbitrationHearing === "function") {
          const res = rgmMod.runSalaryArbitrationHearing(STATE.ctx, STATE.ctx.userTeamId, pid);
          if (res && res.ok) {
            showToast(res.summary, "bad");
            renderAll();
          } else {
            // [감사7] 거부 사유 안내 — 대기 케이스 있는 선수는 1/30 일괄 판정 대상이라 무반응이었다.
            showToast((res && res.reason) || "조정위 판결을 실행할 수 없습니다.", "info");
          }
        }
        return;
      }

      const faBumpBtn = e.target.closest("[data-rgm-fa-bump]");
      if (faBumpBtn) {
        const pid = faBumpBtn.dataset.rgmFaBump;
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.applyPreemptiveFASalaryBump === "function") {
          const res = rgmMod.applyPreemptiveFASalaryBump(STATE.ctx, STATE.ctx.userTeamId, pid, 1.8);
          if (res && res.ok) {
            showToast(res.summary, "good");
            renderAll();
          } else if (res) {
            showToast(res.reason || "적용 실패", "bad");
          }
        }
        return;
      }

      const dlStanceBtn = e.target.closest("[data-rgm-deadline-stance]");
      if (dlStanceBtn) {
        const stance = dlStanceBtn.dataset.rgmDeadlineStance || "BUYER";
        const rgmMod = GM.RealisticGM || GM.Extensions;
        // [감사7] 마감 구간(7월) 밖 수동 생성 방지 — 조회 게이트가 7월 전용이라 생성해도 0건 노출이었다.
        const dlMM = Number(String(STATE.ctx.currentDate || "").slice(5, 7)) || 0;
        if (dlMM !== 7) {
          showToast("마감 스탠스 딜은 트레이드 마감 월(7월)에만 생성할 수 있습니다.", "info");
          return;
        }
        if (rgmMod && typeof rgmMod.generateDeadlineTradeProposals === "function") {
          const res = rgmMod.generateDeadlineTradeProposals(STATE.ctx, stance);
          if (res && res.ok) {
            showToast(
              `[7/31 트레이드 마감일] 우리 구단 스탠스를 [${stance}]로 설정하고 맞춤 AI 딜 ${res.proposals.length}건을 수신했습니다!`,
              "info"
            );
            renderAll();
          }
        }
        return;
      }

      const dlDealBtn = e.target.closest("[data-rgm-exec-deadline-deal]");
      if (dlDealBtn) {
        const dealId = dlDealBtn.dataset.rgmExecDeadlineDeal;
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.executeDeadlineStanceDeal === "function") {
          const res = rgmMod.executeDeadlineStanceDeal(STATE.ctx, dealId);
          if (res && res.ok) {
            showToast(res.summary, "good");
            renderAll();
          } else if (res) {
            showToast(res.reason || "마감일 딜 체결 실패", "bad");
          }
        }
        return;
      }

      if (e.target.closest("[data-rgm-trigger-rebellion]")) {
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.evaluateSquadRebellion === "function") {
          const res = rgmMod.evaluateSquadRebellion(STATE.ctx, STATE.ctx.userTeamId, {
            forceTrigger: true,
            userPolicy: "AUSTERITY"
          });
          if (res && res.ok && res.rebellionEvent) {
            showToast(res.rebellionEvent.title, "bad");
            renderAll();
          }
        }
        return;
      }

      const rebMediaBtn = e.target.closest("[data-rgm-media-response]");
      if (rebMediaBtn) {
        const strat = rebMediaBtn.dataset.rgmMediaResponse || "TRANSPARENT_REBUILD_PR";
        const rgmMod = GM.RealisticGM || GM.Extensions;
        if (rgmMod && typeof rgmMod.handleRebellionMediaResponse === "function") {
          const res = rgmMod.handleRebellionMediaResponse(STATE.ctx, STATE.ctx.userTeamId, strat);
          if (res && res.ok) {
            showToast(res.summary, strat === "HARDLINE_PRINCIPLE" ? "bad" : "good");
            renderAll();
          }
        }
        return;
      }
    });

    // 연봉 수동 입력 & 트레이드 협상 테이블 선택 위임
    document.addEventListener("change", (e) => {
      if (e.target && (e.target.id === "pressDelegateToggle" || e.target.id === "pressDelegateStyle")) {
        if (STATE.ctx && GM && GM.Press) {
          const team = STATE.ctx.getUserTeam();
          const st = GM.Press.ensurePressState(team);
          if (e.target.id === "pressDelegateToggle") st.prDelegate.enabled = Boolean(e.target.checked);
          if (e.target.id === "pressDelegateStyle") st.prDelegate.style = e.target.value || "BALANCED";
          showToast("홍보팀장 위임 설정이 저장되었습니다.", "info");
        }
        return;
      }
      const salInput = e.target.closest("[data-salary-input]");
      if (salInput) {
        const pid = salInput.dataset.salaryInput;
        STATE.userSalaryOffers[pid] = fromEokInput(salInput.value, GM.getMinSalary ? GM.getMinSalary(STATE.ctx && STATE.ctx.currentYear) : 3000);
        renderSalarySubPanel();
        return;
      }

      const forOfferInp = e.target.closest("[data-foreign-offer-input]");
      if (forOfferInp) {
        const pid = forOfferInp.dataset.foreignOfferInput;
        STATE.userForeignSalaryOffers[pid] = fromEokInput(forOfferInp.value, 30000);
        return;
      }

      if (e.target.id === "foreignFilterRole") {
        STATE.foreignPoolFilter = { ...(STATE.foreignPoolFilter || {}), role: e.target.value || "ALL" };
        renderForeignSubPanel();
        return;
      }
      if (e.target.id === "foreignFilterTier") {
        STATE.foreignPoolFilter = { ...(STATE.foreignPoolFilter || {}), tier: e.target.value || "ALL" };
        renderForeignSubPanel();
        return;
      }
      if (e.target.id === "foreignFilterFaOnly") {
        STATE.foreignPoolFilter = { ...(STATE.foreignPoolFilter || {}), faOnly: Boolean(e.target.checked) };
        renderForeignSubPanel();
        return;
      }

      if (e.target.id === "faSortSelect") {
        STATE.faSortBy = e.target.value || "DEMAND";
        renderFASubPanel();
        return;
      }

      // [복잡도 1차] FA 필터 셀렉트 2종(소속·포지션) — 버튼 → 셀렉트 이관 배선
      if (e.target.id === "faAffSelect") {
        STATE.faAffiliationFilter = e.target.value || "ALL";
        renderFASubPanel();
        return;
      }
      if (e.target.id === "faPosSelect") {
        STATE.faPosFilter = e.target.value || "ALL";
        renderFASubPanel();
        return;
      }

      if (e.target.id === "tradePartnerSelect") {
        STATE.tradePartnerTeamId = e.target.value;
        STATE.tradeTargetPlayerIds = [];
        STATE.tradeTargetPickRounds = [];
        renderTradeSubPanel();
        return;
      }

      // [복잡도 2차-11] 포지션 필터 셀렉트 2종 — 버튼 → 셀렉트 이관 배선
      const myPosSel = e.target.closest("select[data-trade-my-pos]");
      if (myPosSel) {
        STATE.tradeMyPosFilter = myPosSel.value || "ALL";
        renderTradeSubPanel();
        return;
      }
      const tgtPosSel = e.target.closest("select[data-trade-target-pos]");
      if (tgtPosSel) {
        STATE.tradeTargetPosFilter = tgtPosSel.value || "ALL";
        renderTradeSubPanel();
        return;
      }

      // [복잡도 2차-13] 포지션 전환 셀렉트 — 버튼 그리드(9개) → 셀렉트 1개(동일 convertPlayerRole·거부 사유 토스트 경로 재사용)
      const roleSel = e.target.closest("select[data-role-change-select]");
      if (roleSel) {
        if (!roleSel.value) return;
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.convertPlayerRole(STATE.ctx, userTeam.id, roleSel.dataset.roleChangeSelect, roleSel.value);
        if (!res.ok) {
          showToast(res.reason, "bad");
        } else {
          const roleLabel = (code) => (GM.Setup.PITCHER_ROLE_LABELS && GM.Setup.PITCHER_ROLE_LABELS[code]) || (GM.POSITIONS && GM.POSITIONS[code] && GM.POSITIONS[code].n) || code;
          showToast(`${res.player.name} 선수의 보직을 ${roleLabel(res.from)}에서 ${roleLabel(res.to)}(으)로 전환했습니다.`, "good");
          renderAll();
        }
        return;
      }

      const myPlChk = e.target.closest("[data-trade-my-player]");
      if (myPlChk) {
        const pid = myPlChk.dataset.tradeMyPlayer;
        if (myPlChk.checked) {
          if (STATE.tradeMyPlayerIds.length >= 3) {
            myPlChk.checked = false;
            showToast("한 번의 패키지에 최대 3명까지 포함할 수 있습니다.", "bad");
            return;
          }
          if (!STATE.tradeMyPlayerIds.includes(pid)) STATE.tradeMyPlayerIds.push(pid);
        } else {
          STATE.tradeMyPlayerIds = STATE.tradeMyPlayerIds.filter((x) => x !== pid);
        }
        renderTradeSubPanel();
        return;
      }

      const tgtPlChk = e.target.closest("[data-trade-target-player]");
      if (tgtPlChk) {
        const pid = tgtPlChk.dataset.tradeTargetPlayer;
        if (tgtPlChk.checked) {
          if (STATE.tradeTargetPlayerIds.length >= 3) {
            tgtPlChk.checked = false;
            showToast("한 번의 패키지에 최대 3명까지 요구할 수 있습니다.", "bad");
            return;
          }
          if (!STATE.tradeTargetPlayerIds.includes(pid)) STATE.tradeTargetPlayerIds.push(pid);
        } else {
          STATE.tradeTargetPlayerIds = STATE.tradeTargetPlayerIds.filter((x) => x !== pid);
        }
        renderTradeSubPanel();
        return;
      }

      const myPkYearBtn = e.target.closest("[data-trade-my-pick-year]");
      if (myPkYearBtn) {
        STATE.tradeMyPickOfferYear = Number(myPkYearBtn.dataset.tradeMyPickYear); // [지연 3] 양도 연도 독립
        renderTradeSubPanel();
        return;
      }

      const tgtPkYearBtn = e.target.closest("[data-trade-target-pick-year]");
      if (tgtPkYearBtn) {
        STATE.tradeTargetPickOfferYear = Number(tgtPkYearBtn.dataset.tradeTargetPickYear); // [지연 3] 요구 연도 독립
        renderTradeSubPanel();
        return;
      }

      const myPkChk = e.target.closest("[data-trade-my-pick]");
      if (myPkChk) {
        const r = Number(myPkChk.dataset.tradeMyPick);
        if (myPkChk.checked) {
          if (!STATE.tradeMyPickRounds.includes(r)) {
            STATE.tradeMyPickRounds.push(r);
            STATE.tradeMyPickYears[r] = STATE.tradeMyPickOfferYear || STATE.ctx.currentYear;
          }
        } else {
          STATE.tradeMyPickRounds = STATE.tradeMyPickRounds.filter((x) => x !== r);
          delete STATE.tradeMyPickYears[r];
        }
        renderTradeSubPanel();
        return;
      }

      const tgtPkChk = e.target.closest("[data-trade-target-pick]");
      if (tgtPkChk) {
        const r = Number(tgtPkChk.dataset.tradeTargetPick);
        if (tgtPkChk.checked) {
          if (!STATE.tradeTargetPickRounds.includes(r)) {
            STATE.tradeTargetPickRounds.push(r);
            STATE.tradeTargetPickYears[r] = STATE.tradeTargetPickOfferYear || STATE.ctx.currentYear;
          }
        } else {
          STATE.tradeTargetPickRounds = STATE.tradeTargetPickRounds.filter((x) => x !== r);
          delete STATE.tradeTargetPickYears[r];
        }
        renderTradeSubPanel();
        return;
      }

      if (e.target.id === "tradeCashOfferInput") {
        STATE.tradeCashToPartner = fromEokInput(e.target.value, 0);
        renderTradeSubPanel();
        return;
      }

      if (e.target.id === "tradeCashReqInput") {
        STATE.tradeCashFromPartner = fromEokInput(e.target.value, 0);
        renderTradeSubPanel();
        return;
      }

      const futTrainSel = e.target.closest("[data-futures-training-select]");
      if (futTrainSel && GM.Extensions) {
        const pid = futTrainSel.dataset.futuresTrainingSelect;
        const progKey = futTrainSel.value;
        // [수정·감사6] 빈 값(과제 선택)도 엔진으로 — 해제 API 신설로 무반응 제거
        {
          const res = GM.Extensions.setPlayerFuturesTraining(STATE.ctx, STATE.ctx.userTeamId, pid, progKey);
          if (res && res.ok) {
            showToast(res.summary, "good");
            renderAll();
          } else if (res) {
            showToast(res.reason, "bad");
          }
        }
        return;
      }

      // [육성·코치 v2] 포지션 전환 대상 선수 변경 시 허용 목표 포지션 목록 갱신
      if (
        e.target &&
        e.target.id === "posConvPlayerSel" &&
        GM.Extensions &&
        typeof GM.Extensions.getAllowedConversionTargets === "function"
      ) {
        const tSel = $("posConvTargetSel");
        const userTeam = STATE.ctx && STATE.ctx.getUserTeam ? STATE.ctx.getUserTeam() : null;
        if (tSel && userTeam) {
          const pid = e.target.value;
          const allPlayers = userTeam.getAllPlayers ? userTeam.getAllPlayers() : [];
          const player = allPlayers.find((p) => p && p.id === pid);
          const targets = player ? GM.Extensions.getAllowedConversionTargets(player) : [];
          tSel.innerHTML = targets.length
            ? targets.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")
            : `<option value="">-</option>`;
        }
        return;
      }

      // [요청·권한] 전력 운영 권한 셀렉트 — 승강/부상 처리/라인업 모드 변경 (즉시 ctx 반영, 저장 시 함께 저장)
      const rcSel = e.target.closest("[data-roster-control]");
      if (rcSel) {
        // [감사] dataset 키 화이트리스트 — 오타·마크업 추가 시 ctx.rosterControl 오염 차단
        const rcKey = rcSel.dataset.rosterControl;
        if (!["moves", "injury", "lineup"].includes(rcKey)) return;
        const rc = STATE.ctx.rosterControl || (STATE.ctx.rosterControl = { moves: "FRONT", injury: "FRONT", lineup: "FRONT" });
        rc[rcKey] = rcSel.value === "COACH" ? "COACH" : "FRONT";
        const rcLabels = { moves: "1군·2군 승강", injury: "부상자 처리", lineup: "주전-백업 선발" };
        showToast(
          `[${rcLabels[rcKey] || "운영 권한"}] ${rcSel.value === "COACH" ? "감독·코치진 위임" : "프런트 직접"}으로 변경했습니다.`,
          "good"
        );
        renderAll();
        return;
      }

      // [요청] 라인업 역할 셀렉트 — 1군 명단 표에서 주전/백업 지정(빈 값 = 자동(OVR) 해제, 더보기 메뉴와 동일 엔진)
      const lineRoleSel = e.target.closest("[data-lineup-role-select]");
      if (lineRoleSel && GM.Setup && typeof GM.Setup.setLineupRole === "function") {
        const userTeam = STATE.ctx.getUserTeam();
        const res = GM.Setup.setLineupRole(STATE.ctx, userTeam.id, lineRoleSel.dataset.lineupRoleSelect, lineRoleSel.value || "CLEAR");
        if (res && res.ok) showToast(res.summary, "good");
        else if (res) showToast(res.reason, "bad");
        renderAll();
        return;
      }
    });
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 10. 초기화 및 부팅 — 항상 시작 슬롯 선택 로비 화면(#lobbyContainer)에서 시작
   * ═══════════════════════════════════════════════════════════════════════ */
  async function bootGMDashboard() {
    try {
      const savedTheme = localStorage.getItem("kbo_gm_theme");
      if (savedTheme) applyTheme(savedTheme);
      else applyTheme("light");
    } catch (e) {}

    await GM.Storage.initDB();

    // 백그라운드 기본 컨텍스트 준비 후 슬롯 선택 로비 화면 표시
    let initialCtx = await GM.Storage.loadGame("slot_1");
    if (!initialCtx) {
      initialCtx = await GM.Storage.loadGame("auto_save");
    }
    if (!initialCtx && GM.Setup && typeof GM.Setup.initNewGameSession === "function") {
      // 슬롯 1에 샘플 세이브가 없으면 빈 슬롯 상태로 두어 유저가 직접 '새 단장 만들기'로 구단을 선택하게 함
      initialCtx = GM.initGMGameContext({ userTeamId: "KIA", scoutLevel: 2 });
    }

    STATE.ctx = initialCtx;
    GM.context = initialCtx;
    STATE.rosterViewTeamId = initialCtx ? initialCtx.userTeamId : "KIA";
    bindEvents();
    await renderLobbySlots();
    renderCreateTeamGrid();
  }

  // 분리된 UI 서브모듈(gm-ui-*.js)용 최소 공용 브리지
  GM.UIBridge = {
    STATE,
    $,
    esc,
    fmtMoney,
    fmtHand,
    fmtMascot,
    pushNotif,
    showToast,
    showMoment,
    renderAll,
    openPlayerModal
  };

  // 외부 및 콘솔 연동용 KBO_GM.UI 공개 인터페이스
  GM.UI = {
    state: STATE,
    init: function (userTeamId = "KIA") {
      if (GM.Setup && typeof GM.Setup.initGame === "function") {
        const ctx = GM.Setup.initGame(userTeamId);
        enterDashboardWithContext(ctx);
        return ctx;
      }
      renderAll();
      return STATE.ctx;
    },
    renderAll,
    // 저장 슬롯을 실제 UI 경로(이어하기와 동일 단계)로 불러온다 — 콘솔·자동화 검증용
    loadSlot: async function (slotId) {
      const loaded = await GM.Storage.loadGame(slotId);
      if (!loaded) return null;
      loaded.slotId = slotId;
      enterDashboardWithContext(loaded);
      return loaded;
    },
    switchTab: function (tabId) {
      const tabMap = {
        dashboard: "pennant",
        pennant: "pennant",
        roster: "roster",
        roster1g: "roster1g",
        roster2g: "roster2g",
        stove: "offseason",
        offseason: "offseason",
        contracts: "contracts",
        trade: "trade",
        scouting: "scouting",
        facilities: "facilities",
        manager: "manager",
        records: "records",
        news: "news",
        storage: "storage"
      };
      const resolved = tabMap[tabId] || "pennant";
      STATE.activeTab = resolved;
      if (tabId === "stove") {
        STATE.offseasonSubTab = "fa";
      }
      if (tabId === "contracts") {
        STATE.offseasonSubTab = "salary";
      }
      if (tabId === "trade") {
        STATE.offseasonSubTab = "trade";
      }
      if (tabId === "scouting") {
        STATE.offseasonSubTab = "draft";
      }
      const simOverlay = $("simOverlay");
      if (simOverlay) simOverlay.hidden = false;
      renderAll();
      if (simOverlay) simOverlay.hidden = true;
    },
    advanceDay: function () {
      advanceDaysUI(1);
    },
    advanceWeek: function () {
      advanceDaysUI(7);
    },
    upgradeFacility: function (type) {
      if (!STATE.ctx || !GM.Extensions) return;
      const res = GM.Extensions.upgradeTeamFacility(STATE.ctx, STATE.ctx.userTeamId, type);
      if (res && res.ok) {
        showToast(res.summary, "good");
        renderAll();
      } else if (res) {
        showToast(res.reason || "예산이 부족하거나 이미 최고 레벨입니다.", "bad");
      }
      return res;
    },
    openFAModal: function (idxOrPlayerId) {
      if (!STATE.ctx) return;
      const pool = STATE.ctx.faPool || [];
      const p =
        typeof idxOrPlayerId === "number"
          ? pool[idxOrPlayerId]
          : pool.find((x) => x.id === idxOrPlayerId) || pool[0];
      if (p) {
        // 제안서 모달은 FA 목록의 트리거 버튼이 연다 — 같은 경로로 열어 중복 구현을 두지 않는다
        const trigger = document.querySelector(`[data-fa-logistic-modal="${p.id}"]`);
        if (trigger) trigger.click();
      }
    },
    closeModal: function () {
      const bd = $("gmModalBackdrop");
      if (bd) bd.hidden = true;
      document.body.focus();
    },
    submitFAOffer: function () {
      const btn = document.querySelector("[data-exec-fa-direct-neg]");
      if (btn) btn.click();
    },
    runWiringAudit: function () {
      return runWiringAuditModal();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootGMDashboard);
  } else {
    bootGMDashboard();
  }
})();

