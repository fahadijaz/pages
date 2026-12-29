/* TAPE: the page's own small behaviours. Small page behaviours that read the page and never touch the player's state (that is app.js).
   1. the two times under the sound wave (played on the left, left to play on the right);
   2. the ⋯ of the big player (shuffle, repeat, add to a playlist, volume, 5-second steps);
   3. the round search button of the wide layout (car, tablet): the search box shows when asked for. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var secs = function (text) { return String(text).trim().split(":").reduce(function (n, part) { return n * 60 + (parseInt(part, 10) || 0); }, 0); };
  var clock = function (s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (r < 10 ? "0" : "") + r; };

  var both = $("npTimeS"), at = $("v2At"), left = $("v2Left");
  function times() {
    var parts = both.textContent.split("/");
    if (parts.length < 2) { return; }
    at.textContent = parts[0].trim();
    var rest = secs(parts[1]) - secs(parts[0]);
    left.textContent = secs(parts[1]) ? "\u2212" + clock(rest) : "";
  }
  if (both && at && left) { new MutationObserver(times).observe(both, { childList: true, characterData: true, subtree: true }); times(); }

  var foot = $("player"), more = $("v2NpMore");
  // With all controls on the screen there is no ⋯: what it would open stays open.
  function setMore(open) { open = open || document.documentElement.dataset.controls === "full"; foot.classList.toggle("more", open); more.setAttribute("aria-expanded", String(open)); }
  if (foot && more) {
    setMore(false);
    new MutationObserver(function () { setMore(false); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-controls"] });
    more.addEventListener("click", function () { setMore(!foot.classList.contains("more")); });
    new MutationObserver(function () { if (!document.body.classList.contains("np")) { setMore(false); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }

  var head = document.querySelector("header"), find = $("v2SearchBtn"), box = $("search");
  function setSearch(open) { head.classList.toggle("searching", open); find.setAttribute("aria-expanded", String(open)); if (open) { box.focus(); } }
  if (head && find && box) {
    // Closing clears the search. The box does not close by itself: a list that jumps up under the finger makes the next tap miss.
    find.addEventListener("click", function () {
      var open = !head.classList.contains("searching");
      if (!open && box.value) { box.value = ""; box.dispatchEvent(new Event("input", { bubbles: true })); }
      setSearch(open);
    });
    var shown = function () { if (box.value) { head.classList.add("searching"); find.setAttribute("aria-expanded", "true"); } };
    shown(); setTimeout(shown, 2500);                       // the player puts the last search back a moment after it starts
  }
})();
