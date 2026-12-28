// Sentinel public page: the walk-through tabs. Plain script, no packages.
(function () {
  "use strict";
  var tabsEl = document.querySelector(".tabs");
  var panel = document.querySelector(".panel");
  if (!tabsEl || !panel) return;
  var stops = [];
  var current = -1;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var tagClass = { caught: "tag-caught", missed: "tag-missed", "false": "tag-false" };

  function buildTabs() {
    stops.forEach(function (s, i) {
      var b = el("button", "tab");
      b.type = "button";
      b.id = "tab-" + s.id;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", "false");
      b.setAttribute("tabindex", "-1");
      b.appendChild(el("span", "tag " + tagClass[s.verdict], s.label));
      b.appendChild(el("b", null, s.company + ", " + s.year));
      b.addEventListener("click", function () { show(i, true); });
      b.addEventListener("keydown", function (e) {
        var k = e.key, n = stops.length, j = -1;
        if (k === "ArrowRight") j = (i + 1) % n;
        else if (k === "ArrowLeft") j = (i - 1 + n) % n;
        else if (k === "Home") j = 0;
        else if (k === "End") j = n - 1;
        if (j >= 0) { e.preventDefault(); show(j, true); tabsEl.children[j].focus(); }
      });
      tabsEl.appendChild(b);
    });
  }

  function render(s) {
    var left;
    if (s.image) {
      left = el("div", "frame swap");
      left.setAttribute("tabindex", "0");
      left.setAttribute("aria-label", "Page " + s.pdfPage + " of " + s.company + "'s " + s.year + " annual report");
      var sheet = el("div", "sheet");
      var img = el("img");
      img.addEventListener("load", function () { centre(left, s); });
      img.width = s.w; img.height = s.h; img.decoding = "async"; img.src = s.image;
      img.alt = "Page " + s.pdfPage + " of " + s.company + "'s " + s.year + " annual report, with the line Sentinel raised highlighted.";
      var mark = el("span", "mark-box");
      mark.style.left = s.box[0] + "%"; mark.style.top = s.box[1] + "%";
      mark.style.width = s.box[2] + "%"; mark.style.height = s.box[3] + "%";
      sheet.appendChild(img); sheet.appendChild(mark); left.appendChild(sheet);
    } else {
      left = el("div", "empty swap", "No page to show: Sentinel raised nothing in this " + s.pdfPages + "-page report.");
    }
    var side = el("div", "side swap");
    side.appendChild(el("span", "tag " + tagClass[s.verdict], s.label));
    side.appendChild(el("h3", null, s.company + ", " + s.year + " annual report"));
    if (s.pdfPage) {
      var where = "PDF page " + s.pdfPage + " of " + s.pdfPages;
      if (s.printedPage && s.printedPage !== s.pdfPage) where += " (printed page " + s.printedPage + ")";
      side.appendChild(el("p", "where", where + ". " + s.reader + "."));
    }
    if (s.quote) side.appendChild(el("blockquote", null, "\u201c" + s.quote + "\u201d"));
    side.appendChild(el("p", "then", s.then));
    return [left, side];
  }

  function centre(frame, s) {
    var sheet = frame.firstChild;
    var y = sheet.offsetHeight * (s.box[1] / 100) - frame.clientHeight * 0.35;
    frame.scrollTo({ top: Math.max(0, y), behavior: reduce ? "auto" : "smooth" });
  }

  function show(i, fromUser) {
    if (i === current) return;
    current = i;
    Array.prototype.forEach.call(tabsEl.children, function (b, j) {
      b.setAttribute("aria-selected", j === i ? "true" : "false");
      b.setAttribute("tabindex", j === i ? "0" : "-1");
    });
    panel.setAttribute("aria-labelledby", "tab-" + stops[i].id);
    var swap = function () {
      panel.textContent = "";
      render(stops[i]).forEach(function (n) { panel.appendChild(n); });
      requestAnimationFrame(function () {
        panel.classList.remove("leaving");
        var f = panel.querySelector(".frame"), im = f && f.querySelector("img");
        if (im && im.complete) centre(f, stops[i]);
      });
    };
    if (reduce || !panel.firstChild) { swap(); return; }
    panel.classList.add("leaving");
    setTimeout(swap, 240);
    if (fromUser && history.replaceState) history.replaceState(null, "", "#" + stops[i].id);
  }

  function openFromHash() {
    var id = (location.hash || "").slice(1);
    for (var i = 0; i < stops.length; i++) if (stops[i].id === id) { show(i); return true; }
    return false;
  }

  window.addEventListener("hashchange", function () { if (stops.length) openFromHash(); });

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-open]");
    if (!a) return;
    var id = a.getAttribute("data-open");
    for (var i = 0; i < stops.length; i++) if (stops[i].id === id) show(i, true);
  });

  fetch("walkthrough.json").then(function (r) { return r.json(); }).then(function (data) {
    stops = data.stops;
    buildTabs();
    if (!openFromHash()) show(0);
    if (stops.some(function (s) { return s.id === (location.hash || "").slice(1); })) {
      document.getElementById("walk").scrollIntoView();
    }
  }).catch(function () {
    panel.textContent = "The walk-through could not load. Try reloading the page.";
  });
})();
