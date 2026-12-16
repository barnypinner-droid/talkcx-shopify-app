(function () {
  var root = document.getElementById("talkcx-chat-root");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "1";
  var endpoint = root.dataset.endpoint || "/apps/talkcx/chat";
  var conversationId = sessionStorage.getItem("tcx-conv") || "";
  var busy = false;

  fetch(endpoint, { credentials: "same-origin" })
    .then(function (r) { return r.ok ? r.json() : { enabled: false }; })
    .then(function (s) { if (s && s.enabled) build(); })
    .catch(function () {});

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function build() {
    root.style.setProperty("--tcx-accent", root.dataset.accent || "#111");
    root.classList.add(root.dataset.position === "left" ? "tcx-left" : "tcx-right");
    var panel = el("div", "tcx-panel");
    var head = el("div", "tcx-head");
    head.appendChild(el("span", "", root.dataset.title || "Ask us anything"));
    var close = el("button", "", "×");
    close.setAttribute("aria-label", "Close chat");
    head.appendChild(close);
    var log = el("div", "tcx-log");
    log.setAttribute("aria-live", "polite");
    var form = el("form", "tcx-form");
    var input = el("input");
    input.placeholder = "Type your message";
    input.maxLength = 1000;
    input.setAttribute("aria-label", "Message");
    var send = el("button", "", "Send");
    send.type = "submit";
    form.appendChild(input);
    form.appendChild(send);
    panel.appendChild(head);
    panel.appendChild(log);
    panel.appendChild(form);
    panel.appendChild(el("div", "tcx-foot", "AI assistant by TalkCX"));
    var launch = el("button", "tcx-launch", root.dataset.buttonLabel || "Chat with us");
    root.appendChild(panel);
    root.appendChild(launch);

    function add(text, who) {
      log.appendChild(el("div", "tcx-msg " + (who === "me" ? "tcx-me" : "tcx-bot"), text));
      log.scrollTop = log.scrollHeight;
    }

    function post(message) {
      busy = true;
      var typing = el("div", "tcx-msg tcx-bot", "…");
      log.appendChild(typing);
      return fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversationId, message: message }),
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          typing.remove();
          if (d.error) { add(d.error, "bot"); return; }
          conversationId = d.ended ? "" : d.conversationId;
          sessionStorage.setItem("tcx-conv", conversationId);
          add(d.reply, "bot");
        })
        .catch(function () { typing.remove(); add("Sorry, something went wrong. Please try again.", "bot"); })
        .finally(function () { busy = false; });
    }

    launch.addEventListener("click", function () {
      root.classList.toggle("tcx-open");
      if (root.classList.contains("tcx-open")) {
        input.focus();
        if (!log.childNodes.length) {
          conversationId = "";
          post("");
        }
      }
    });
    close.addEventListener("click", function () { root.classList.remove("tcx-open"); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text || busy) return;
      input.value = "";
      add(text, "me");
      post(text);
    });
  }
})();
