// Loaded only on /playground. Syncs a transparent <textarea id="source"> with
// a gotreesitter-highlighted <pre id="source-highlight"> via POST /__actions/highlight.
(function () {
  const ta = document.getElementById("source") || document.getElementById("source-editor");
  const pre = document.getElementById("source-highlight");
  const csrfEl = document.querySelector('input[name="_kd_csrf"]');
  const presetSel = document.getElementById("preset-select");

  if (presetSel) {
    presetSel.addEventListener("change", function () {
      window.location.href = "/playground?preset=" + encodeURIComponent(presetSel.value);
    });
  }

  if (!ta || !pre) return;

  let timer = null;
  let ctrl = null;

  function syncScroll() {
    pre.scrollTop = ta.scrollTop;
    pre.scrollLeft = ta.scrollLeft;
  }

  function escapeHTML(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function withTrailingNewline(html, raw) {
    return raw.endsWith("\n") ? html + "\n " : html;
  }

  async function refreshHighlight() {
    syncScroll();
    if (!csrfEl || !csrfEl.value) {
      const codeEl = pre.querySelector("code") || pre;
      codeEl.textContent = ta.value + (ta.value.endsWith("\n") ? "\n " : "");
      return;
    }
    if (ctrl) ctrl.abort();
    ctrl = new AbortController();
    try {
      const resp = await fetch("/__actions/highlight", {
        method: "POST",
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-CSRF-Token": csrfEl.value,
        },
        body: ta.value.slice(0, 8192),
        signal: ctrl.signal,
      });
      if (!resp.ok) return;
      const html = await resp.text();
      const codeEl = pre.querySelector("code") || pre;
      codeEl.innerHTML = withTrailingNewline(html, ta.value);
      syncScroll();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      const codeEl = pre.querySelector("code") || pre;
      codeEl.innerHTML = withTrailingNewline(escapeHTML(ta.value), ta.value);
      syncScroll();
    }
  }

  function schedule() {
    syncScroll();
    if (timer) clearTimeout(timer);
    timer = setTimeout(refreshHighlight, 140);
  }

  ta.addEventListener("input", schedule);
  ta.addEventListener("scroll", syncScroll);
  ta.addEventListener("keydown", function (e) {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      ta.value = ta.value.slice(0, start) + "    " + ta.value.slice(end);
      ta.selectionStart = ta.selectionEnd = start + 4;
      schedule();
    }
  });
})();
