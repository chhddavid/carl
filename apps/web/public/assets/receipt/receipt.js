/* carl cost receipt. Auto-mounts on every [data-receipt] element. No dependencies. */
(function () {
  "use strict";

  var script = document.currentScript;
  var base = script && script.src ? script.src : location.href;
  var SPRITE_CARL = new URL("../px/carl-open.png", base).href;
  var SPRITE_COIN = new URL("../px/coin.png", base).href;

  // Claude Sonnet list price: $3 per 1M input tokens, $15 per 1M output tokens.
  function modelCost(tokIn, tokOut) {
    return (tokIn * 3 + tokOut * 15) / 1e6;
  }

  // Viktor figures come only from their own published pages, the same ones the homepage cites
  // (viktor.com/pricing, viktor.com/academy/credits-and-billing): $2.50 per 1,000 credits, the team
  // plan is 40,000 credits for $100 a month, and complex workflows use 500 to 1,500 credits. Their
  // guide puts "complex research" with the large tasks, so both jobs land in that range.
  // Viktor does not publish its margin, so the model cost is our estimate: price / (1 + margin),
  // for a margin of 50% to 150%.
  var VIKTOR = { from: 40000, low: 500, high: 1500, perK: 2.5, marginLow: 0.5, marginHigh: 1.5 };
  function vMoney(credits) {
    return (credits / 1000) * VIKTOR.perK;
  }
  var V_LOW = vMoney(VIKTOR.low), // $1.25
    V_HIGH = vMoney(VIKTOR.high), // $3.75
    V_MODEL_LOW = V_LOW / (1 + VIKTOR.marginHigh), // $0.50
    V_MODEL_HIGH = V_HIGH / (1 + VIKTOR.marginLow); // $2.50
  function range(a, b) {
    return "$" + a.toFixed(2) + " to $" + b.toFixed(2);
  }
  var V_TOTAL = range(V_LOW, V_HIGH),
    V_MODEL = range(V_MODEL_LOW, V_MODEL_HIGH);

  // A generic credit plan for the hosted and own key tabs.
  var CREDITS_FROM = 1000;

  // The two jobs the receipt can show. server = coding server time at cost, 0 when the job never
  // starts one. burn = credits a typical credit plan takes for it.
  var JOBS = {
    bug: {
      req: '<span class="cr-at">@carl</span> fix this bug: <span class="cr-link">issue #214</span>',
      steps: ["reading issue #214", "editing 2 files", "opened pull request #215"],
      tokIn: 18000,
      tokOut: 1400,
      tokText: "18,000 in / 1,400 out",
      server: 0.01,
      burn: 250,
      what: "fix a bug, open a pull request",
      vTask: "complex workflow",
      vSubK: "their example",
      vSub: "a website change, ready to review",
    },
    research: {
      req: '<span class="cr-at">@carl</span> research what our 3 closest competitors charge. cite sources.',
      steps: ["searching the web", "reading 8 pages", "posted a summary with 8 sources"],
      tokIn: 96000,
      tokOut: 3200,
      tokText: "96,000 in / 3,200 out",
      server: 0,
      burn: 500,
      what: "research with sources",
      vTask: "complex research",
      vSubK: "their guide",
      vSub: "a large task",
    },
  };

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
    hid3: 6300,
    shrug: 6600,
    final: 6900,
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

  var Q = '<i class="cr-q">?</i>';
  // data-t: when the line prints (a key of T). data-m: which tabs show it (carl = hosted and own).
  var HTML =
    '<p class="cr-sr" data-sr></p>' +
    '<div class="cr-frame">' +
    '<div class="cr-stage">' +
    '<div class="cr-head">' +
    '<p class="cr-kicker">one task, two ways to pay</p>' +
    '<p class="cr-title">the receipt carl posts after every task, next to a typical credit bill.</p>' +
    "</div>" +
    '<div class="cr-toggle cr-jobs" role="group" aria-label="pick a job">' +
    '<button type="button" data-job="bug" aria-pressed="true">fix a bug</button>' +
    '<button type="button" data-job="research" aria-pressed="false">research with sources</button>' +
    "</div>" +
    '<div class="cr-task">' +
    '<div class="cr-msg">' +
    '<span class="cr-av cr-av-r">R</span>' +
    '<div><p class="cr-who">rafa <time>9:02 am</time></p>' +
    "<p data-req></p></div>" +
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
    '<div class="cr-toggle cr-modes" role="group" aria-label="compare the cost of this task">' +
    '<button type="button" data-mode="hosted" aria-pressed="true">hosted</button>' +
    '<button type="button" data-mode="own" aria-pressed="false">your own key</button>' +
    '<button type="button" data-mode="viktor" aria-pressed="false">viktor</button>' +
    "</div>" +
    '<div class="cr-cols">' +
    '<div class="cr-col">' +
    '<p class="cr-col-h" data-m="carl"><img src="' +
    SPRITE_CARL +
    '" alt="" width="16" height="17">carl receipt, in the thread</p>' +
    '<p class="cr-col-h" data-m="viktor">viktor, this task: their own estimate</p>' +
    '<div class="cr-paper">' +
    // carl receipt
    '<p class="cr-row cr-anim" data-m="carl" data-t="model"><span>model</span><span>claude sonnet</span></p>' +
    '<p class="cr-row cr-row-sub cr-anim" data-m="carl" data-t="tokens"><span>tokens</span><span data-v="tok">18,000 in / 1,400 out</span></p>' +
    '<p class="cr-row cr-row-cost cr-anim" data-m="carl" data-t="cost"><span>model cost</span><span data-v="cost">$0.000</span></p>' +
    '<p class="cr-row cr-row-server cr-anim" data-m="carl" data-t="server"><span>coding server</span><span data-v="server">$0.010</span></p>' +
    '<p class="cr-row cr-row-fee cr-anim" data-m="carl" data-t="fee"><span>carl fee<b class="cr-fee-badge" data-v="pct">20%</b></span><span data-v="fee">$0.000</span></p>' +
    // viktor, their own published estimate
    '<p class="cr-row cr-anim" data-m="viktor" data-t="model"><span>task</span><span data-v="vtask">complex workflow</span></p>' +
    '<p class="cr-row cr-row-sub cr-row-wrap cr-anim" data-m="viktor" data-t="tokens"><span data-v="vsubk">their example</span><span data-v="vsub">a website change, ready to review</span></p>' +
    '<p class="cr-row cr-row-cost cr-anim" data-m="viktor" data-t="cost"><span>credits</span><span>' +
    fmt(VIKTOR.low) +
    " to " +
    fmt(VIKTOR.high) +
    "</span></p>" +
    '<p class="cr-row cr-row-server cr-anim" data-m="viktor" data-t="server"><span>price</span><span>$2.50 per 1,000</span></p>' +
    '<p class="cr-row cr-row-est cr-anim" data-m="viktor" data-t="fee"><span>ai model cost</span><span>est. ' +
    V_MODEL +
    "</span></p>" +
    '<p class="cr-row cr-row-sub cr-row-wrap cr-anim" data-m="viktor" data-t="fee"><span></span><span>if viktor\'s margin is 50% to 150%</span></p>' +
    '<div class="cr-rule cr-anim" data-t="rule"></div>' +
    '<p class="cr-row cr-row-total cr-anim" data-t="total"><span>total</span><span class="cr-total" data-v="total">$0.09</span></p>' +
    '<p class="cr-note cr-anim" data-t="note" data-v="note"></p>' +
    "</div>" +
    "</div>" +
    '<div class="cr-col">' +
    '<p class="cr-col-h" data-m="carl">a typical credit plan</p>' +
    '<p class="cr-col-h" data-m="viktor">viktor team plan, $100 a month</p>' +
    '<div class="cr-credits">' +
    '<div class="cr-bal"><img src="' +
    SPRITE_COIN +
    '" alt="" width="22" height="22"><span class="cr-bal-n" data-v="bal">1,000</span><span class="cr-bal-u">credits left</span></div>' +
    '<div class="cr-meter"><i data-v="meter"></i></div>' +
    '<p class="cr-burn cr-anim" data-t="burn"><span data-v="burnk">this task</span><b data-v="burn">-0 credits</b></p>' +
    '<div class="cr-hidden">' +
    '<p class="cr-hid cr-anim" data-m="carl" data-t="hid1"><span>ai model cost</span><span>not shown' +
    Q +
    "</span></p>" +
    '<p class="cr-hid cr-anim" data-m="carl" data-t="hid2"><span>price per credit</span><span>not shown' +
    Q +
    "</span></p>" +
    '<p class="cr-hid cr-hid-known cr-anim" data-m="viktor" data-t="hid1"><span>their estimate</span><span>' +
    fmt(VIKTOR.low) +
    " to " +
    fmt(VIKTOR.high) +
    " credits</span></p>" +
    '<p class="cr-hid cr-hid-known cr-anim" data-m="viktor" data-t="hid2"><span>price per credit</span><span>$2.50 per 1,000</span></p>' +
    '<p class="cr-hid cr-hid-known cr-anim" data-m="viktor" data-t="hid3"><span>ai model cost, est.</span><span>' +
    V_MODEL +
    "</span></p>" +
    "</div>" +
    '<p class="cr-shrug cr-anim" data-m="carl" data-t="shrug">you see a number go down. not what the task cost.</p>' +
    '<p class="cr-shrug cr-anim" data-m="viktor" data-t="shrug">viktor does not publish an exact cost per task, so this is their own estimate.</p>' +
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
    var timed = Array.prototype.slice.call(root.querySelectorAll("[data-t]"));
    var v = {};
    root.querySelectorAll("[data-v]").forEach(function (el) {
      v[el.getAttribute("data-v")] = el;
    });
    var carlMsg = q("[data-carl]"),
      status = q("[data-status]"),
      sr = q("[data-sr]"),
      req = q("[data-req]"),
      cols = q(".cr-cols");
    var modeButtons = root.querySelectorAll("[data-mode]");
    var jobButtons = root.querySelectorAll("[data-job]");

    var mode = "hosted";
    var job = "bug";
    function cur() {
      return JOBS[job];
    }
    function costOf() {
      return modelCost(cur().tokIn, cur().tokOut);
    }
    function hostedTotal() {
      return (costOf() + cur().server) * 1.2;
    }
    function rate() {
      return mode === "own" ? 0 : 0.2;
    }
    // the "carl, this task" card under the receipt follows the picked job
    function syncCompare() {
      var el = document.querySelector("[data-vs-carl]");
      if (el) el.textContent = money(hostedTotal(), 3);
    }

    function setSr() {
      var J = cur(),
        COST = costOf(),
        fee = (COST + J.server) * 0.2;
      var tok = J.tokText.replace(" / ", " and ");
      var credits =
        " A typical credit plan for the same task: minus " +
        fmt(J.burn) +
        " credits, AI model cost not shown, price per credit not shown.";
      var text;
      if (mode === "viktor") {
        text =
          "Viktor, the same task, their own estimate: a " +
          J.vTask +
          ", " +
          fmt(VIKTOR.low) +
          " to " +
          fmt(VIKTOR.high) +
          " credits at $2.50 per 1,000 credits, so " +
          V_TOTAL +
          ". AI model cost estimated at " +
          V_MODEL +
          " if Viktor's margin is 50% to 150%. Source: viktor.com/pricing and viktor.com/academy/credits-and-billing.";
      } else if (mode === "own") {
        text =
          "Carl receipt, your own AI key: model Claude Sonnet, " +
          tok +
          ", model cost $" +
          COST.toFixed(3) +
          " paid to your AI provider, " +
          (J.server ? "coding server included" : "no coding server needed") +
          ", Carl fee $0." +
          credits;
      } else {
        text =
          "Carl receipt, hosted: model Claude Sonnet, " +
          tok +
          ", model cost $" +
          COST.toFixed(3) +
          ", " +
          (J.server ? "coding server $" + J.server.toFixed(3) : "no coding server needed") +
          ", Carl fee 20% $" +
          fee.toFixed(3) +
          ", total $" +
          hostedTotal().toFixed(3) +
          "." +
          credits;
      }
      sr.textContent = "Job: " + J.what + ". " + text;
    }

    function on(el, yes) {
      el.classList.toggle("on", !!yes);
    }

    function render(t) {
      var r = rate();
      var viktor = mode === "viktor";
      var J = cur(),
        COST = costOf(),
        SERVER = J.server;
      // carl reply
      carlMsg.style.opacity = t >= T.carl ? "1" : "0";
      carlMsg.style.transform = t >= T.carl ? "none" : "translateY(6px)";
      root.setAttribute("data-working", t >= T.done ? "done" : "busy");
      status.textContent = t >= T.done ? J.steps[2] : t >= T.edit ? J.steps[1] : J.steps[0];

      // lines print one by one
      timed.forEach(function (el) {
        on(el, t >= T[el.getAttribute("data-t")]);
      });

      // receipt
      var c = COST * ease((t - T.cost) / (T.costEnd - T.cost));
      var own = r === 0;
      var f = (COST + SERVER) * r * ease((t - T.fee) / (T.feeEnd - T.fee));
      v.cost.textContent = money(c, 3);
      v.server.textContent = !SERVER ? "not needed" : own ? "included" : money(SERVER, 3);
      v.pct.textContent = Math.round(r * 100) + "%";
      v.fee.textContent = r === 0 ? "$0" : money(f, 3);
      // hosted: (model + server) x 1.2. own key: model cost goes to your provider, server included, $0 on top.
      var total = own ? COST : (COST + SERVER) * (1 + r);
      v.total.textContent = viktor ? V_TOTAL : money(total, 3);
      v.note.textContent = viktor
        ? "viktor's own estimate at $2.50 per 1,000 credits. from viktor.com/pricing and viktor.com/academy/credits-and-billing. viktor's margin is not public: the model cost is the price / (1 + margin), for a margin of 50% to 150%."
        : own
          ? "your own key: the model cost goes to your ai provider." +
            (SERVER ? " server time is included." : "") +
            " carl adds $0 on top."
          : "total = (model + server) x 1.2, on every task. no markup hidden inside.";

      // credits
      var from = viktor ? VIKTOR.from : CREDITS_FROM,
        burn = viktor ? VIKTOR.high : J.burn;
      var b = burn * ease((t - T.burn) / (T.burnEnd - T.burn));
      v.bal.textContent = fmt(from - b);
      v.meter.style.transform = "scaleX(" + (from - b) / from + ")";
      v.burnk.textContent = viktor ? "this task, up to" : "this task";
      v.burn.textContent = "-" + fmt(b) + " credits";

      root.setAttribute("data-fade", t >= T.fadeOut ? "out" : "in");
    }

    // per job text that does not animate
    function setJob(j) {
      job = j;
      var J = cur();
      jobButtons.forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-job") === j ? "true" : "false");
      });
      req.innerHTML = J.req;
      v.tok.textContent = J.tokText;
      v.vtask.textContent = J.vTask;
      v.vsubk.textContent = J.vSubK;
      v.vsub.textContent = J.vSub;
      syncCompare();
    }

    function setMode(m) {
      mode = m;
      root.setAttribute("data-mode", m);
      modeButtons.forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-mode") === m ? "true" : "false");
      });
    }

    // The cards grow line by line as the receipt prints. Reserve their final height so the page
    // below never moves.
    function reserve() {
      cols.style.minHeight = "";
      root.classList.add("cr-measure");
      var h = cols.offsetHeight;
      root.classList.remove("cr-measure");
      cols.style.minHeight = h + "px";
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

    // replay from: the receipt for a new tab, the whole job for a new job
    function after(from) {
      setSr();
      if (reduce) {
        render(T.final);
      } else {
        t = from;
        render(t);
      }
      reserve();
    }
    modeButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setMode(btn.getAttribute("data-mode"));
        after(T.done);
      });
    });
    jobButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setJob(btn.getAttribute("data-job"));
        after(0);
      });
    });
    // toggles stay usable for keyboard and screen reader users even though the visual is aria-hidden
    q(".cr-stage")
      .querySelectorAll(".cr-head, .cr-task, .cr-paper, .cr-credits, .cr-col-h")
      .forEach(function (el) {
        el.setAttribute("aria-hidden", "true");
      });

    setMode(mode);
    setJob(job);
    setSr();
    render(t);
    reserve();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(reserve);
    if ("ResizeObserver" in window) {
      var lastW = 0;
      new ResizeObserver(function () {
        var w = root.clientWidth;
        if (w !== lastW) {
          lastW = w;
          reserve();
        }
      }).observe(root);
    }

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
