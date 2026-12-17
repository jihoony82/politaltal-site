/* 정치인 한마디: 댓글·답글·공감 + 인증된 의원실 공식 답글 — prototype/generate.py 의 PC_JS 에서 만든다. 저장은 worker.js /pc/* · 의원실은 /ofc/* */
window.PTU = window.PTU || (function () {   /* 시민 글 공용(12-08 앱 심사 1.2): 기기 번호·차단·앱 이용수칙 동의 */
  var H = document.documentElement;
  function dv() { try { var v = localStorage.getItem('pt_dv'); if (!v) { v = crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); localStorage.setItem('pt_dv', v); } return v; } catch (e) { return ''; } }
  return {
    dv: dv,
    get: function (u) { return fetch(u, { headers: { 'x-pt-dv': dv() } }).then(function (r) { return r.json(); }); },
    report: function (id) {
      if (!confirm('이 글을 신고할까요?\n운영자가 확인해 지웁니다.')) return Promise.resolve(false);
      return fetch('/pc/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: id }) }).then(function () { return true; }, function () { return false; });
    },
    block: function (id) {
      if (!confirm('이 글쓴이를 차단할까요?\n이 기기에서 이 사람이 쓴 글이 모두 안 보이고, 운영자에게도 신고로 알려집니다.')) return Promise.resolve(false);
      return fetch('/pc/block', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: id, dv: dv() }) })
        .then(function (r) { return r.json(); }).then(function (d) { if (!d.ok) alert('차단하지 못했습니다. 잠시 뒤 다시 해 주세요.'); return !!d.ok; }, function () { return false; });
    },
    agree: function () {
      if (!H.classList.contains('in-app')) return true;
      try { if (localStorage.getItem('pt_agree')) return true; } catch (e) {}
      var ok = confirm('시민 글 이용수칙\n\n· 욕설·혐오·비방·허위사실·개인정보·광고는 올릴 수 없습니다.\n· 어긴 글은 운영자가 24시간 안에 지우고, 글쓴이는 글을 쓸 수 없게 됩니다.\n· 불쾌한 글은 「신고」나 「차단」으로 알려 주세요.\n\n이 수칙에 동의하고 글을 올릴까요?');
      if (ok) try { localStorage.setItem('pt_agree', '1'); } catch (e) {}
      return ok;
    }
  };
})();
(function () {
  var box = document.getElementById("pcBox");
  if (!box) return;
  var $ = function (id) { return document.getElementById(id); };
  var T = box.getAttribute("data-t"), list = $("pcList"), msg = $("pcMsg"), form = $("pcForm"), more = $("pcMore"),
      count = $("pcCount"), sortBtn = $("pcSort");
  var tops = [], kids = {}, total = 0, all = false, byLikes = false, open = true, shown = {};
  var ERR = { bad: "욕설·비방 표현이 들어 있어 올릴 수 없습니다.", link: "링크는 올릴 수 없습니다.", slow: "잠시 뒤에 다시 남겨 주세요.",
              closed: "지금은 댓글을 받지 않습니다.", invalid: "2자 이상 300자 이하로 적어 주세요.", banned: "이용수칙을 어겨 글을 쓸 수 없습니다." };

  function send(path, body) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { var b = el("button", cls, text); b.type = "button"; b.onclick = fn; return b; }
  function ago(ts) {
    var m = Math.floor((Date.now() - ts) / 60000);
    return m < 1 ? "방금" : m < 60 ? m + "분 전" : m < 1440 ? Math.floor(m / 60) + "시간 전" : Math.floor(m / 1440) + "일 전";
  }
  function answered(r) { return (kids[r.id] || []).some(function (c) { return c.off; }); }

  /* ── 공식 창구에 직접 전달(웹 전용): 시민이 자기 메일 앱·지자체 게시판으로 보낸다 — 우리가 대신 보내지 않는다.
     의원 = mailto:열린국회 공개 이메일 / 단체장 = 시민 의견 게시판 새 창 + 글 복사. 의원실이 인증했으면(office) 버튼 대신 안내. */
  var R = null, ofcOn = false, H = document.documentElement;
  try { R = JSON.parse(box.getAttribute("data-relay") || "null"); } catch (e) {}
  function relayOk() { return !!R && !ofcOn && !H.classList.contains("in-app"); }
  function relayText(body) {
    return body + "\n\n정치탈탈 " + R.page + " 페이지에 남긴 글입니다: " + R.link +
      "\n" + R.short + " 이름으로 답하시려면(무료 인증): " + R.ofc;
  }
  function relaySubject() { return "[정치탈탈 시민 한마디] " + R.dear + "께"; }
  function copyText(t, done) {
    function legacy() {
      var ta = el("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove(); done(ok);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { done(true); }, legacy);
    else legacy();
  }
  /* 전달 버튼 묶음: [보내기(메일 열기 / 게시판 열기+복사)] [복사] + 안내 한 줄. big = 등록 직후 안내 카드 */
  function relayButtons(body, wrap, big) {
    var out = el("p", "pc-relay-out"), main = el("a", "pc-relay" + (big ? " main" : "")), cp;
    out.setAttribute("role", "status");
    if (R.k === "mail") {
      main.textContent = big ? "📨 " + R.office + "에 메일 보내기" : "📨 " + R.short + "에 전달";
      main.href = "mailto:" + R.to + "?subject=" + encodeURIComponent(relaySubject()) + "&body=" + encodeURIComponent(relayText(body).replace(/\n/g, "\r\n"));   /* RFC 6068 줄바꿈 */
      main.setAttribute("data-ck", "relay-mail");
      cp = el("button", "pc-relay ghost", "📋 주소·내용 복사");
      main.addEventListener("click", function () {
        cp.hidden = false;
        out.textContent = "내 메일 앱이 열립니다. 열리지 않으면 '주소·내용 복사'를 눌러 메일에 붙여 넣어 주세요.";
      });
      cp.onclick = function () {
        copyText("받는 사람: " + R.to + "\n제목: " + relaySubject() + "\n\n" + relayText(body), function (ok) {
          out.textContent = ok ? "받는 사람·제목·내용을 복사했습니다. 메일에 붙여 넣어 " + R.to + " 로 보내 주세요." : "복사하지 못했습니다. 받는 사람: " + R.to;
        });
      };
    } else {
      main.textContent = big ? "📨 " + R.bname + "에 올리기" : "📨 " + R.short + "에 전달";
      main.href = R.url; main.target = "_blank"; main.rel = "noopener";
      main.setAttribute("data-ck", "relay-board");
      cp = el("button", "pc-relay ghost", "📋 글 복사");
      var paste = function (ok) {
        out.textContent = ok ? "글을 복사했습니다. 열린 게시판에 붙여 넣어 주세요(실명 확인이 필요할 수 있어요)."
                             : "복사하지 못했습니다. 이 글을 길게 눌러 복사한 뒤 열린 게시판에 붙여 넣어 주세요.";
      };
      main.addEventListener("click", function () { cp.hidden = false; copyText(relayText(body), paste); });   /* 새 창은 링크가 연다 */
      cp.onclick = function () { copyText(relayText(body), paste); };
    }
    cp.type = "button"; cp.setAttribute("data-ck", "relay-copy"); cp.hidden = !big;
    wrap.appendChild(main); wrap.appendChild(cp); wrap.appendChild(out);
  }
  /* 내 글 등록 직후 안내 카드 — 이 페이지에서 기기당 한 번만 */
  function relayCard(row) {
    if (!R || H.classList.contains("in-app")) return;
    var key = "pt_relay_card:" + T;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch (e) {}
    var old = $("pcRelayCard"); if (old) old.remove();
    var c = el("div", "pcr-card web-only" + (ofcOn ? " done" : "")); c.id = "pcRelayCard";
    c.appendChild(btn("pcr-card-x", "×", function () { c.remove(); })).setAttribute("aria-label", "닫기");
    if (ofcOn) {
      c.appendChild(el("b", "pcr-card-h", "✅ " + R.office + "이 직접 답하는 곳입니다"));
      c.appendChild(el("p", "pcr-card-s", "따로 보내지 않아도 " + R.office + "이 이 한마디를 읽고 공식 답글로 답합니다."));
    } else {
      c.appendChild(el("b", "pcr-card-h", "방금 쓴 한마디를 " + R.office + "에 직접 보내 보세요"));
      c.appendChild(el("p", "pcr-card-s", R.office + "에 직접 알려 주세요. 시민의 목소리가 공식 창구로 전달됩니다. " +
        (R.k === "mail" ? "보내기는 내 메일 앱에서 내가 직접 합니다." : R.bname + "에 내 이름으로 올립니다.")));
      c.appendChild(el("div", "pcr-body", "“" + row.body + "”"));
      relayButtons(row.body, c, true);
    }
    msg.parentNode.insertBefore(c, msg.nextSibling);
  }

  function post(text, parent, button, out, done) {
    if (!PTU.agree()) return;
    button.disabled = true; out.textContent = "";
    var sup = ""; try { sup = localStorage.getItem("pt_sup") || ""; } catch (e) {}   /* 후원자의 벽에 이름을 남긴 기기 — 승인됐으면 배지 */
    var team = (window.PTW && PTW.team()) || "";                                     /* 내 편 색으로 댓글 테두리 + 진영 화력 +2 */
    send("/pc/post", { t: T, body: text, parent: parent, hp: form.hp.value, sup: sup, team: team }).then(function (d) {
      button.disabled = false;
      if (!d.ok) { out.textContent = ERR[d.error] || "올리지 못했습니다. 다시 시도해 주세요."; return; }
      if (parent) { (kids[parent] = kids[parent] || []).push(d.row); shown[parent] = true; } else tops.unshift(d.row);
      total++; done(); draw();
      if (!parent) relayCard(d.row);
    }).catch(function () { button.disabled = false; out.textContent = "올리지 못했습니다. 연결을 확인해 주세요."; });
  }

  function item(r, isReply) {
    var cls = isReply ? "pc-item pc-reply" : "pc-item";
    if (r.off) cls += " pc-off"; else if (r.team) cls += " t-" + r.team;
    if (r.pin && !isReply) cls += " pc-pinned";
    var it = el("div", cls), acts = el("div", "pc-acts"), n = (kids[r.id] || []).length;
    if (r.pin && !isReply) it.appendChild(el("div", "pc-pin", "📌 의원실이 고정한 글"));
    var meta = el("div", "pc-meta");
    if (r.off) { meta.appendChild(el("b", "pc-ofc-name", r.nick)); meta.appendChild(el("span", "pc-ofc-tag", "✅ 공식 답글")); }
    else meta.appendChild(document.createTextNode(({ b: "🔵 ", w: "⚪ ", r: "🔴 " }[r.team] || "") + r.nick));
    if (r.badge) { var bd = el("a", "pc-sup", r.badge <= 100 ? "☕ 창립 후원자" : "☕ 후원자"); bd.href = "/supporters.html"; bd.title = "후원자의 벽 제" + r.badge + "석"; meta.appendChild(bd); }
    meta.appendChild(document.createTextNode("· " + ago(r.at)));
    it.appendChild(meta);
    it.appendChild(el("p", "", r.body));
    var like = btn("pc-act" + (r.liked ? " on" : ""), (r.liked ? "♥" : "♡") + " 공감" + (r.likes ? " " + r.likes : ""), function () {
      like.disabled = true;
      send("/pc/like", { id: r.id }).then(function (d) { if (d.ok) { r.liked = d.liked; r.likes = d.likes; } draw(); })
        .catch(function () { like.disabled = false; });
    });
    acts.appendChild(like);
    if (!isReply) acts.appendChild(btn("pc-act", shown[r.id] ? "답글 접기" : "답글" + (n ? " " + n : ""), function () { shown[r.id] = !shown[r.id]; draw(); }));
    var rep = btn("pc-report", "신고", function () {
      PTU.report(r.id).then(function (ok) { if (ok) { rep.textContent = "신고됨"; rep.disabled = true; } });
    });
    acts.appendChild(rep);
    if (!r.off) acts.appendChild(btn("pc-report pc-block", "차단", function () {      /* 같은 페이지에선 같은 별명 = 같은 사람 → 바로 걷어낸다 */
      PTU.block(r.id).then(function (ok) {
        if (!ok) return;
        var gone = function (x) { return x.nick !== r.nick || x.off; };
        tops = tops.filter(gone); Object.keys(kids).forEach(function (k) { kids[k] = kids[k].filter(gone); }); draw();
      });
    }));
    it.appendChild(acts);
    if (!isReply && !r.off && relayOk()) { var rr = el("div", "pc-relay-row web-only"); relayButtons(r.body, rr, false); it.appendChild(rr); }
    if (!isReply && shown[r.id]) {
      var wrap = el("div", "pc-replies");
      (kids[r.id] || []).forEach(function (c) { wrap.appendChild(item(c, true)); });
      if (open) {
        var f = el("form", "pc-form pc-rform"), i = el("input"), b = el("button", "", "답글 남기기"), out = el("p", "pc-msg");
        i.name = "body"; i.maxLength = 300; i.required = true; i.placeholder = "답글 (300자)"; i.setAttribute("aria-label", "답글");
        b.type = "submit"; out.setAttribute("role", "status"); f.appendChild(i); f.appendChild(b);
        f.addEventListener("submit", function (ev) { ev.preventDefault(); post(i.value, r.id, b, out, function () {}); });
        wrap.appendChild(f); wrap.appendChild(out);
      }
      it.appendChild(wrap);
    } else if (!isReply && answered(r)) {                     /* 답글을 접어 두어도 의원실 공식 답글은 보인다 */
      var ow = el("div", "pc-replies");
      (kids[r.id] || []).filter(function (c) { return c.off; }).forEach(function (c) { ow.appendChild(item(c, true)); });
      it.appendChild(ow);
    }
    return it;
  }

  function draw() {
    list.textContent = "";
    if (!tops.length) list.appendChild(el("div", "pc-empty", open ? "아직 한마디가 없습니다. 첫 번째로 남겨 보세요." : "아직 한마디가 없습니다."));
    var view = tops.slice();
    // 고정한 글 → (접힌 상태) 의원실이 답한 글 → 공감 많은 글. 펼치면 최신순(또는 공감순)
    view.sort(function (a, b) {
      return (b.pin || 0) - (a.pin || 0) || (!all ? answered(b) - answered(a) : 0) ||
        (byLikes || !all ? b.likes - a.likes : 0) || b.id - a.id;
    });
    (all ? view : view.slice(0, 1)).forEach(function (r) { list.appendChild(item(r, false)); });
    box.className = all ? "pc-box open" : "pc-box";
    more.hidden = all || tops.length <= 1;
    more.textContent = "댓글 " + total + "개 모두 보기";
    count.textContent = total ? total.toLocaleString("ko-KR") + "개" : "";
    [].forEach.call(document.querySelectorAll("[data-pc-n]"), function (e) { e.textContent = total.toLocaleString("ko-KR"); });   /* 박스(허브) 숫자 */
    sortBtn.hidden = !all || tops.length < 2;
    sortBtn.textContent = byLikes ? "최신순으로 보기" : "공감순으로 보기";
  }

  function office(o) {                                          /* 인증된 의원실이 있으면 배지·안내를 바꾼다 */
    var on = !!o;
    ofcOn = on;                                                 /* 인증한 곳은 '전달' 버튼 대신 '직접 답하는 곳' 안내 */
    [].forEach.call(document.querySelectorAll("[data-ofc-on]"), function (e) { e.hidden = !on; });
    [].forEach.call(document.querySelectorAll("[data-ofc-off]"), function (e) { e.hidden = on; });
    var nb = $("ofcNews");
    if (!nb || !o || !o.posts || !o.posts.length) return;          /* 의원실 소식(Pro) — 최신 1개, 나머지는 더 보기. 없으면 빈자리 그대로 */
    $("ofnTitle").textContent = "📣 " + (o.label || o.name + " 의원실") + " 소식";
    var nl = $("ofnList"), nm = $("ofnMore");
    nl.textContent = "";
    var who = o.label || o.name;
    function frame(id) {                                         /* 유튜브 — 누르면 그 자리에서 재생 */
      var f = el("iframe"); f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&playsinline=1"; f.title = "의원실 영상";
      f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true; return f;
    }
    function ytThumb(id) {
      var w = el("div", "ofn-video"), v = btn("ofn-yt", "", function () { v.replaceWith(frame(id)); });
      v.style.backgroundImage = "url(https://i.ytimg.com/vi/" + id + "/hqdefault.jpg)"; v.setAttribute("aria-label", "의원실 영상 재생");
      w.appendChild(v); return w;
    }
    function gallery(list, at) {                                 /* 사진 크게 보기 — 좌우 넘기기·밀기, 닫기 */
      var ov = el("div", "ofn-gal"), img = el("img"), cnt = el("div", "ofn-gal-n"), i = at, x0 = null;
      function show() { img.src = list[i]; img.alt = who + " 소식 사진 " + (i + 1); cnt.textContent = (i + 1) + " / " + list.length; }
      function go(k) { i = (i + k + list.length) % list.length; show(); }
      function close() { ov.remove(); document.removeEventListener("keydown", key); document.documentElement.classList.remove("sheet-open"); }
      function key(e) { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1); }
      ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "사진 크게 보기");
      ov.appendChild(img); ov.appendChild(cnt);
      ov.appendChild(btn("ofn-gal-x", "✕", close));
      if (list.length > 1) { ov.appendChild(btn("ofn-gal-p", "‹", function () { go(-1); })); ov.appendChild(btn("ofn-gal-q", "›", function () { go(1); })); }
      ov.onclick = function (e) { if (e.target === ov) close(); };
      ov.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      ov.addEventListener("touchend", function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); });
      document.addEventListener("keydown", key); document.documentElement.classList.add("sheet-open");
      document.body.appendChild(ov); show();
    }
    function card(p) {
      var c = el("article", "ofn-item" + (p.pin ? " pinned" : "")), d = new Date(p.at), top = el("div", "ofn-date");
      top.textContent = (d.getMonth() + 1) + "월 " + d.getDate() + "일";
      if (p.kind) top.appendChild(el("span", "ofn-kind", p.kind));
      if (p.pin) top.appendChild(el("span", "ofn-pin", "📌 고정"));
      if (p.edited_at) top.appendChild(el("span", "ofn-ed", "고침"));
      c.appendChild(top);
      var body = el("p", "ofn-body", p.body); c.appendChild(body);
      if (p.body.length > 110 || p.body.split("\n").length > 3) { body.className += " clamp"; var mb = btn("ofn-open", "더 보기", function () { body.className = "ofn-body"; mb.remove(); }); c.appendChild(mb); }
      var ph = p.photos || [], yts = p.yt ? String(p.yt).split(",").filter(Boolean) : [];
      if (ph.length) {                                           /* 사진 4장까지 바둑판, 더 있으면 넷째 칸에 +N — 누르면 크게 넘겨 보기 */
        var shown = ph.slice(0, 4), g = el("div", "ofn-photos n" + shown.length);
        shown.forEach(function (u, k) {
          var a = el("a"), im = el("img"); a.href = u; a.onclick = function (e) { e.preventDefault(); gallery(ph, k); };
          im.src = u; im.alt = who + " 소식 사진"; im.loading = "lazy"; a.appendChild(im);
          if (k === 3 && ph.length > 4) a.appendChild(el("span", "ofn-plus", "+" + (ph.length - 4)));
          g.appendChild(a);
        });
        c.appendChild(g);
      }
      if (yts.length && ph.length) {                             /* 사진이 있으면 영상은 접어 둔다(한마디 칸이 밀리지 않게) */
        var vb = btn("ofn-vbtn", "▶ 의원실 영상 " + (yts.length > 1 ? yts.length + "개 " : "") + "보기", function () {
          var box = el("div", "ofn-vids"); yts.forEach(function (id) { box.appendChild(ytThumb(id)); }); vb.replaceWith(box);
        });
        c.appendChild(vb);
      } else if (yts.length) {
        c.appendChild(ytThumb(yts[0]));
        if (yts.length > 1) {
          var rest = el("div", "ofn-vrow");
          yts.slice(1).forEach(function (id) {
            var t = btn("ofn-vmini", "", function () { var w = el("div", "ofn-video"); w.appendChild(frame(id)); rest.parentNode.insertBefore(w, rest); t.remove(); });
            t.style.backgroundImage = "url(https://i.ytimg.com/vi/" + id + "/mqdefault.jpg)"; t.setAttribute("aria-label", "의원실 영상 재생"); rest.appendChild(t);
          });
          c.appendChild(rest);
        }
      }
      if (p.links && p.links.length) {                           /* 의원실이 단 링크(홈페이지·블로그·보도자료) */
        var lk = el("div", "ofn-links");
        p.links.forEach(function (x) { var a = el("a", "", "🔗 " + x.l); a.href = x.u; a.target = "_blank"; a.rel = "noopener nofollow ugc"; lk.appendChild(a); });
        c.appendChild(lk);
      }
      return c;
    }
    nl.appendChild(card(o.posts[0]));
    if (o.posts.length > 1) {
      nm.hidden = false; nm.textContent = "의원실 소식 " + (o.posts.length - 1) + "개 더 보기";
      nm.onclick = function () { o.posts.slice(1).forEach(function (p) { nl.appendChild(card(p)); }); nm.hidden = true; };
    }
  }

  more.onclick = function () { all = true; draw(); };
  sortBtn.onclick = function () { byLikes = !byLikes; draw(); };
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    post(form.body.value, 0, form.querySelector("button"), msg, function () { form.body.value = ""; });
  });
  PTU.get("/pc/list?t=" + encodeURIComponent(T)).then(function (d) {
    if (!d.ok) return;
    open = d.open; total = d.total;
    tops = d.rows.filter(function (r) { return !r.parent; });                     // 최신순으로 내려온다
    d.rows.slice().reverse().forEach(function (r) { if (r.parent) (kids[r.parent] = kids[r.parent] || []).push(r); });   // 답글은 오래된 순
    if (!open) { form.hidden = true; msg.textContent = ERR.closed; }
    office(d.office);
    draw();
  }).catch(function () {});
})();
