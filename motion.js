/* 움직임 — prototype/generate.py 의 MOTION_JS 에서 만든다 (UI 미니 사전 '움직임' 탭 적용, 11-29)
   원칙: 내용은 처음부터 다 보인다. 첫 화면에 보이는 것은 손대지 않고, 아래에 있는 카드만 화면에 들어올 때 한 번 떠오른다.
   움직이는 것은 transform·opacity 뿐(자리 밀림 없음). '움직임 줄이기' 설정이면 아무것도 하지 않는다. */
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { root.classList.add("mo-off"); return; }

  /* ① 공유 요소 전환: 의원 행을 누르면 그 사진에 이름표 → 의원 페이지 머리 사진으로 이어진다(View Transitions 지원 브라우저만) */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a.member-row");
    var img = a && a.querySelector(".avatar-thumb");
    if (img) img.style.viewTransitionName = "mp";
  }, true);
  window.addEventListener("pageshow", function () {       /* 뒤로 와서 다시 보일 때 이름표 겹침 방지 */
    [].forEach.call(document.querySelectorAll(".avatar-thumb[style*=view-transition]"), function (i) { i.style.viewTransitionName = ""; });
  });

  function go() {
    var vh = window.innerHeight || 800;
    /* ② 순차 등장 + 이즈 아웃: 아래 카드가 화면에 들어오면 0.45초 감속으로 떠오른다. 한 번에 들어온 것은 0.06초 간격(최대 0.3초) */
    var SEL = ".hub-tile,.member-row,.sm-item,.sm-rrow,.learn-card,.ext-link-card,.home-wall,.cost-cta,.insight-card,.lcard,.pcard,.hs-card,.hs-rcard," +
              ".next-card,.pl-card,.of-card,.stat-card,.live-item,.bill-mini-card,.donate-card,.compare-cell,.snap-metric,.rl-item,.state-box,.why-stat";
    var els = [].slice.call(document.querySelectorAll(SEL), 0, 400), wait = [];
    if ("IntersectionObserver" in window) {
      els.forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.width && r.top < vh && r.bottom > 0) return;          /* 첫 화면에 보이는 것은 그대로 */
        el.classList.add("mo-wait"); wait.push(el);
      });
    }
    var show = function (el, i) {
      if (!el.classList.contains("mo-wait")) return;
      el.style.setProperty("--mo-d", Math.min(i * 60, 300) + "ms");
      el.classList.add("mo-in"); el.classList.remove("mo-wait");
      setTimeout(function () { el.classList.remove("mo-in"); el.style.removeProperty("--mo-d"); }, 900);   /* 끝나면 원래 규칙으로 */
    };
    if (wait.length) {
      var io = new IntersectionObserver(function (es) {
        var n = 0;
        es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); show(e.target, n++); } });
      }, { rootMargin: "0px 0px -6% 0px" });
      wait.forEach(function (el) { io.observe(el); });
      root.classList.add("mo");
      /* 안전장치: 관찰이 놓친 카드가 화면 안에 숨은 채 남지 않게 1.5초마다 확인 */
      var rounds = 0, guard = setInterval(function () {      /* 1분(40번) 뒤엔 멈춘다 — 그 뒤로는 관찰만으로 충분 */
        var left = 0, h = window.innerHeight; if (++rounds > 40) { clearInterval(guard); return; }
        wait.forEach(function (el) {
          if (!el.classList.contains("mo-wait")) return; left++;
          var r = el.getBoundingClientRect(); if (r.width && r.top < h && r.bottom > 0) show(el, 0);
        });
        if (!left) clearInterval(guard);
      }, 1500);
    }

    /* ③ 숫자 카운트업: 최종값은 처음부터 HTML 에 있다. 보일 때 0.6초 동안 0에서 올라간다(감속). 다른 스크립트가 숫자를 바꾸면 즉시 멈춤 */
    var NUM = ".gm-num,.sm-nums b,.cost-cta-num,.count-num,.why-stat .num";
    var count = function (el) {
      var t = el.firstChild; if (!t || t.nodeType !== 3) return;
      var m = /^(\s*)([\d,]+(?:\.\d+)?)([\s\S]*)$/.exec(t.nodeValue); if (!m) return;
      var raw = m[2], end = parseFloat(raw.replace(/,/g, "")), dec = (raw.split(".")[1] || "").length, comma = raw.indexOf(",") >= 0;
      if (!(end >= 2)) return;
      var fmt = function (v) { var s = v.toFixed(dec); return m[1] + (comma ? Number(s).toLocaleString("ko-KR", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s) + m[3]; };
      var t0 = performance.now(), last = fmt(0); t.nodeValue = last;
      (function step(now) {
        if (t.nodeValue !== last) return;
        var p = Math.min((now - t0) / 600, 1), v = end * (1 - Math.pow(1 - p, 3));
        last = p < 1 ? fmt(dec ? v : Math.round(v)) : m[1] + raw + m[3]; t.nodeValue = last;
        if (p < 1) requestAnimationFrame(step);
      })(t0);
    };
    var nums = [].slice.call(document.querySelectorAll(NUM), 0, 60);
    if (nums.length && "IntersectionObserver" in window) {
      var nio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { nio.unobserve(e.target); count(e.target); } }); });
      nums.forEach(function (el) { nio.observe(el); });
    }

    /* ④ 맨 위로 버튼: 화면 1.5개 넘게 내려가면 아래에서 떠오르고, 올라가면 사라진다 */
    var top = document.createElement("button");
    top.type = "button"; top.className = "to-top"; top.textContent = "↑ 맨 위로"; top.setAttribute("aria-label", "맨 위로 가기");
    top.onclick = function () { window.scrollTo({ top: 0, behavior: "smooth" }); var b = document.querySelector(".brand"); if (b) b.focus({ preventScroll: true }); };
    document.body.appendChild(top);
    var on = false, tick = false;
    window.addEventListener("scroll", function () {
      if (tick) return; tick = true;
      requestAnimationFrame(function () { tick = false; var s = window.scrollY > vh * 1.5; if (s !== on) { on = s; top.classList.toggle("on", s); } });
    }, { passive: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})();
