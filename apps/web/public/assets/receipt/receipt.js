/* carl cost receipt. Auto-mounts on every [data-receipt] element. No dependencies. */
(function () {
  "use strict";

  var script = document.currentScript;
  var base = script && script.src ? script.src : location.href;
  var SPRITE_CARL = new URL("../px/carl-open.png", base).href;
  var SPRITE_COIN = new URL("../px/coin.png", base).href;

  // Claude Sonnet list price: $3 per 1M input tokens, $15 per 1M output tokens.
  var TOK_IN = 18000,
    TOK_OUT = 1400;
  var COST = (TOK_IN * 3 + TOK_OUT * 15) / 1e6; // 0.075
  // coding server time (cloudflare container), at cost
  var SERVER = 0.01;
  var CREDITS_FROM = 1000,
    CREDITS_BURN = 250;

  // timeline (ms)
  var T = {
    carl: 700,
    edit: 1500,
    done: 2300,
    model: 2700,
    tokens: 3150,
    cost: 3600,
    costEnd: 4400,
    server: 4550,
    fee: 4950,
    feeEnd: 5550,
    rule: 5750,
    total: 6100,
    note: 6500,
    burn: 2700,
    burnEnd: 5400,
    hid1: 5600,
    hid2: 6000,
    shrug: 6500,
    final: 6800,
    fadeOut: 10900,
    loop: 11900,
  };

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }
  function ease(x) {
    x = clamp01(x);
    return 1 - Math.pow(1 - x, 3);
  }
  function money(v, d) {
    return "$" + v.toFixed(d);
  }
  function fmt(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  var HTML =
    '<p class="cr-sr" data-sr></p>' +
    '<div class="cr-frame">' +
    '<div class="cr-stage">' +
    '<div class="cr-head">' +
    '<p class="cr-kicker">one task, two ways to pay</p>' +
    '<p class="cr-title">the receipt carl posts after every task, next to a typical credit bill.</p>' +
    "</div>" +
    '<div class="cr-task">' +
    '<div class="cr-msg">' +
    '<span class="cr-av cr-av-r">R</span>' +
    '<div><p class="cr-who">rafa <time>9:02 am</time></p>' +
    '<p><span class="cr-at">@carl</span> fix this bug: <span class="cr-link">issue #214</span></p></div>' +
    "</div>" +
    '<div class="cr-msg cr-carl-msg" data-carl>' +
    '<span class="cr-av cr-av-c"><img src="' +
    SPRITE_CARL +
    '" alt="" width="22" height="23"></span>' +
    '<div><p class="cr-who">carl <em>APP</em> <time>9:02 am</time></p>' +
    '<p class="cr-status"><span class="cr-check"><svg viewBox="0 0 10 10"><path d="M1.5 5.2 4 7.6 8.6 2.6" fill="none" stroke="#fff" stroke-width="1.8"/></svg></span>' +
    '<b data-status>reading issue #214</b><span class="cr-dots"><i></i><i></i><i></i></span></p></div>' +
    "</div>" +
    "</div>" +
    '<div class="cr-cols">' +
    '<div class="cr-col">' +
    '<p class="cr-col-h"><img src="' +
    SPRITE_CARL +
    '" alt="" width="16" height="17">carl receipt, in the thread</p>' +
    '<div class="cr-paper">' +
    '<p class="cr-row" data-r="model"><span>model</span><span>claude sonnet</span></p>' +
    '<p class="cr-row cr-row-sub" data-r="tokens"><span>tokens</span><span>18,000 in / 1,400 out</span></p>' +
    '<p class="cr-row cr-row-cost" data-r="cost"><span>model cost</span><span data-v="cost">$0.000</span></p>' +
    '<p class="cr-row cr-row-server" data-r="server"><span>coding server</span><span data-v="server">$0.010</span></p>' +
    '<p class="cr-row cr-row-fee" data-r="fee"><span>carl fee<b class="cr-fee-badge" data-v="pct">20%</b></span><span data-v="fee">$0.000</span></p>' +
    '<div class="cr-rule" data-r="rule"></div>' +
    '<p class="cr-row cr-row-total" data-r="total"><span>total</span><span class="cr-total" data-v="total">$0.09</span></p>' +
    '<p class="cr-note" data-r="note" data-v="note"></p>' +
    "</div>" +
    '<div class="cr-toggle" role="group" aria-label="how you run carl">' +
    '<button type="button" data-mode="hosted" aria-pressed="true">hosted</button>' +
    '<button type="button" data-mode="own" aria-pressed="false">your own key</button>' +
    "</div>" +
    "</div>" +
    '<div class="cr-col">' +
    '<p class="cr-col-h">a typical credit plan</p>' +
    '<div class="cr-credits">' +
    '<div><div class="cr-bal"><img src="' +
    SPRITE_COIN +
    '" alt="" width="22" height="22"><span class="cr-bal-n" data-v="bal">1,000</span><span class="cr-bal-u">credits left</span></div></div>' +
    '<div class="cr-meter"><i data-v="meter"></i></div>' +
    '<p class="cr-burn" data-r="burn"><span>this task</span><b data-v="burn">-0 credits</b></p>' +
    '<div class="cr-hidden">' +
    '<p class="cr-hid" data-r="hid1"><span>ai model cost</span><span>not shown<i class="cr-q">?</i></span></p>' +
    '<p class="cr-hid" data-r="hid2"><span>price per credit</span><span>not shown<i class="cr-q">?</i></span></p>' +
    "</div>" +
    '<p class="cr-shrug" data-r="shrug">you see a number go down. not what the task cost.</p>' +
    "</div>" +
    "</div>" +
    "</div>" +
    "</div>" +
    "</div>";

  function mount(root) {
    if (root.__crMounted) return;
    root.__crMounted = true;
    root.innerHTML = HTML;

    var q = function (s) {
      return root.querySelector(s);
    };
    var rows = {};
    root.querySelectorAll("[data-r]").forEach(function (el) {
      rows[el.getAttribute("data-r")] = el;
    });
    var v = {};
    root.querySelectorAll("[data-v]").forEach(function (el) {
      v[el.getAttribute("data-v")] = el;
    });
    var carlMsg = q("[data-carl]"),
      status = q("[data-status]"),
      sr = q("[data-sr]");
    var buttons = root.querySelectorAll("[data-mode]");

    var mode = "hosted";
    function rate() {
      return mode === "own" ? 0 : 0.2;
    }

    function setSr() {
      var fee = (COST + SERVER) * 0.2;
      sr.textContent =
        mode === "own"
          ? "Carl receipt, your own AI key: model Claude Sonnet, 18,000 tokens in and 1,400 out, model cost $0.075 paid to your AI provider, coding server included, Carl fee $0. A typical credit plan for the same task: minus 250 credits, AI model cost not shown, price per credit not shown."
          : "Carl receipt, hosted: model Claude Sonnet, 18,000 tokens in and 1,400 out, model cost $0.075, coding server $0.010, Carl fee 20% $" +
            fee.toFixed(3) +
            ", total $" +
            ((COST + SERVER) * 1.2).toFixed(3) +
            ". A typical credit plan for the same task: minus 250 credits, AI model cost not shown, price per credit not shown.";
    }

    function on(el, yes) {
      el.classList.toggle("on", !!yes);
    }

    function render(t) {
      var r = rate();
      // carl reply
      carlMsg.style.opacity = t >= T.carl ? "1" : "0";
      carlMsg.style.transform = t >= T.carl ? "none" : "translateY(6px)";
      root.setAttribute("data-working", t >= T.done ? "done" : "busy");
      status.textContent =
        t >= T.done
          ? "opened pull request #215"
          : t >= T.edit
            ? "editing 2 files"
            : "reading issue #214";

      // receipt
      on(rows.model, t >= T.model);
      on(rows.tokens, t >= T.tokens);
      on(rows.cost, t >= T.cost);
      on(rows.server, t >= T.server);
      on(rows.fee, t >= T.fee);
      on(rows.rule, t >= T.rule);
      on(rows.total, t >= T.total);
      on(rows.note, t >= T.note);
      var c = COST * ease((t - T.cost) / (T.costEnd - T.cost));
      var own = r === 0;
      var f = (COST + SERVER) * r * ease((t - T.fee) / (T.feeEnd - T.fee));
      v.cost.textContent = money(c, 3);
      v.server.textContent = own ? "included" : money(SERVER, 3);
      v.pct.textContent = Math.round(r * 100) + "%";
      v.fee.textContent = r === 0 ? "$0" : money(f, 3);
      // hosted: (model + server) x 1.2. own key: model cost goes to your provider, server included, $0 on top.
      var total = own ? COST : (COST + SERVER) * (1 + r);
      v.total.textContent = money(total, 3);
      v.note.textContent = own
        ? "your own key: the model cost goes to your ai provider. server time is included. carl adds $0 on top."
        : "total = (model + server) x 1.2, on every task. no markup hidden inside.";

      // credits
      var b = CREDITS_BURN * ease((t - T.burn) / (T.burnEnd - T.burn));
      v.bal.textContent = fmt(CREDITS_FROM - b);
      v.meter.style.transform = "scaleX(" + (CREDITS_FROM - b) / CREDITS_FROM + ")";
      v.burn.textContent = "-" + fmt(b) + " credits";
      on(rows.burn, t >= T.burn);
      on(rows.hid1, t >= T.hid1);
      on(rows.hid2, t >= T.hid2);
      on(rows.shrug, t >= T.shrug);

      root.setAttribute("data-fade", t >= T.fadeOut ? "out" : "in");
    }

    // playback
    var t = reduce ? T.final : 0,
      last = 0,
      visible = false,
      raf = 0;
    function frame(now) {
      raf = 0;
      if (!visible || reduce) return;
      var dt = last ? Math.min(now - last, 100) : 0;
      last = now;
      if (!document.hidden) t += dt;
      if (t >= T.loop) t = 0;
      render(t);
      raf = requestAnimationFrame(frame);
    }
    function play() {
      if (!raf && !reduce) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.getAttribute("data-mode");
        buttons.forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        setSr();
        if (reduce) {
          render(T.final);
          return;
        }
        t = T.done; // reprint the receipt in the new mode
        render(t);
      });
    });
    // toggle stays usable for keyboard and screen reader users even though the visual is aria-hidden
    q(".cr-stage")
      .querySelectorAll(".cr-head, .cr-task, .cr-paper, .cr-credits, .cr-col-h")
      .forEach(function (el) {
        el.setAttribute("aria-hidden", "true");
      });

    setSr();
    render(t);

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        function (entries) {
          entries.forEach(function (e) {
            visible = e.isIntersecting;
            visible ? play() : stop();
          });
        },
        { threshold: 0.15 },
      ).observe(root);
    } else {
      visible = true;
      play();
    }

    root.__crDebug = {
      seek: function (ms) {
        stop();
        visible = false;
        t = ms;
        render(ms);
      },
      T: T,
    };
  }

  function init() {
    document.querySelectorAll("[data-receipt]").forEach(mount);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
