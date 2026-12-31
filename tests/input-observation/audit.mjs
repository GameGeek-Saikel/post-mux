// 只在本机测试控件内观测固定短句。原始时间戳、正文和剪贴板数据不写入报告。
export function auditPaste(el, sample) {
  if (
    location.hostname !== "127.0.0.1" ||
    location.pathname !== "/lab.html" ||
    !el.matches("[data-editor=A] [data-probe]")
  )
    throw Error("Expected a local lab field.");
  const controller = new AbortController();
  const listen = (node, type, handler) =>
    node.addEventListener(type, handler, { capture: true, signal: controller.signal });
  const value = () => (el.isContentEditable ? el.textContent : el.value);
  const stats = document.querySelector('[data-count="autosave"] strong');
  const others = [...el.closest("form").querySelectorAll("input,textarea,select,[contenteditable=true]")]
    .filter((n) => n !== el)
    .map((n) => [n, n.isContentEditable ? n.textContent : n.value]);
  const unchanged = () =>
    others.every(([n, v]) => n.isConnected && (n.isContentEditable ? n.textContent : n.value) === v);
  const selection = () => {
    if (!el.isContentEditable) return [el.selectionStart, el.selectionEnd];
    const sel = document.getSelection();
    if (!sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return null;
    const prefix = document.createRange();
    prefix.selectNodeContents(el);
    prefix.setEnd(range.startContainer, range.startOffset);
    return [prefix.toString().length, prefix.toString().length + range.toString().length];
  };
  const audit = {
    keyboard: {},
    selectionChanges: 0,
    scrollEvents: 0,
    clicks: 0,
    repeatSeen: false,
    editing: [],
  };
  const bucket = (ms) => (ms < 1 ? "<1" : ms < 100 ? "1–99" : "≥100");
  let start,
    previous,
    presses = 0,
    releases = 0;
  // 只汇总两键操作的时间区间，不保留每个键的时间序列。
  function chord(e) {
    if (!e.isTrusted || !(e.key === "Control" || e.key.toLowerCase() === "v")) return;
    if (e.repeat) {
      audit.repeatSeen = true;
      return;
    }
    const t = e.timeStamp;
    if (e.type === "keydown") {
      if (presses === 0) start = t;
      if (++presses === 2) audit.keyboard.downGap = bucket(t - start);
    } else if (presses === 2) {
      if (++releases === 1) previous = t;
      else if (releases === 2) {
        audit.keyboard.upGap = bucket(t - previous);
        audit.keyboard.whole = bucket(t - start);
        start = previous = undefined;
      }
    }
  }
  listen(el, "keydown", chord);
  listen(el, "keyup", chord);
  listen(el, "click", () => audit.clicks++);
  listen(el, "scroll", () => audit.scrollEvents++);
  listen(document, "selectionchange", () => {
    if (document.activeElement === el) audit.selectionChanges++;
  });
  let pasteAt, inputAt, saveAt, frameAt;
  const snapshot = () => ({
    focused: document.activeElement === el,
    visible: document.visibilityState === "visible",
    selection: selection(),
    matched: value() === sample,
  });
  listen(el, "paste", (e) => {
    if (e.clipboardData?.getData("text/plain") !== sample) return;
    pasteAt = performance.now();
    audit.before = snapshot();
    const data = e.clipboardData;
    audit.clipboard = {
      plain: data.types.includes("text/plain"),
      html: data.types.includes("text/html"),
      files: data.files.length,
    };
    audit.pasteFlags = { bubbles: e.bubbles, composed: e.composed, cancelable: e.cancelable };
    setTimeout(() => {
      audit.pasteFlags.cancelled = e.defaultPrevented;
    }, 0);
  });
  for (const type of ["beforeinput", "input"]) {
    listen(el, type, (e) => {
      if (type === "input" && inputAt === undefined) {
        inputAt = performance.now();
        audit.after = snapshot();
        requestAnimationFrame(() => {
          frameAt = performance.now();
          audit.atFrame = snapshot();
        });
      }
      audit.editing.push({
        type,
        kind: e.constructor.name,
        inputType: e.inputType ?? null,
        composing: e.isComposing ?? null,
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
        targetRanges: e.getTargetRanges?.().length ?? null,
        transfer: !!e.dataTransfer,
        dataMatches: e.data == null ? null : e.data === sample,
      });
    });
  }
  const observer = new MutationObserver(() => {
    if (saveAt === undefined && Number(stats.textContent) > 0) saveAt = performance.now();
  });
  observer.observe(stats, { childList: true, characterData: true, subtree: true });
  const elapsed = (a, b) => (a == null || b == null ? null : Math.round((b - a) * 10) / 10);
  window.finishAudit = () => {
    controller.abort();
    observer.disconnect();
    audit.pasteToInputMs = elapsed(pasteAt, inputAt);
    audit.inputToFrameMs = elapsed(inputAt, frameAt);
    audit.inputToSaveMs = elapsed(inputAt, saveAt);
    audit.unmodifiedNeighbors = unchanged();
    audit.markup = el.isContentEditable ? el.querySelectorAll("*").length : null;
    return audit;
  };
}

// 先冻结粘贴结果，再在同一个测试控件上检查浏览器编辑历史。
export async function checkHistory(el, sample) {
  const value = () => (el.isContentEditable ? el.textContent : el.value);
  if (
    location.hostname !== "127.0.0.1" ||
    location.pathname !== "/lab.html" ||
    !el.matches("[data-editor=A] [data-probe]") ||
    value() !== sample
  )
    return { skipped: true };
  const banner = document.getElementById("pm-hand-test");
  if (banner) banner.querySelector("div").textContent = "正在核对撤销与重做，请等下一步。";
  const count = () => Number(document.querySelector('[data-count="autosave"] strong').textContent);
  const events = [];
  el.addEventListener("input", (event) => events.push(event.inputType ?? null));
  const action = async (command) => {
    const initial = count();
    el.focus({ preventScroll: true });
    if (document.activeElement !== el) throw Error("Lost local field focus");
    const accepted = document.execCommand(command);
    const matched = value() === (command === "undo" ? "" : sample);
    await new Promise((resolve) => setTimeout(resolve, 870));
    return { accepted, matched, saves: count() - initial };
  };
  const undo = await action("undo");
  const redo = undo.matched ? await action("redo") : null;
  return { undo, redo, events };
}

// 只验证编辑结果和采样完整性，延迟和按键间隔没有目标值。
export function auditFailures({ audit, history, inputs, autosaves }, length) {
  const failures = [];
  const caret = (state, offset) =>
    state?.focused && state.visible && state.selection?.[0] === offset && state.selection[1] === offset;
  if (!caret(audit.before, 0) || ![audit.after, audit.atFrame].every((s) => caret(s, length) && s.matched))
    failures.push("focus, content or caret");
  if (!audit.unmodifiedNeighbors) failures.push("other form fields changed");
  if (inputs !== 1 || autosaves !== 1) failures.push("paste event counts");
  if (
    ![audit.pasteToInputMs, audit.inputToFrameMs, audit.inputToSaveMs].every(
      (ms) => Number.isFinite(ms) && ms >= 0,
    ) ||
    !["downGap", "upGap", "whole"].every((k) => audit.keyboard[k])
  )
    failures.push("incomplete timing");
  if (
    ![history.undo, history.redo].every((h) => h?.accepted && h.matched && h.saves === 1) ||
    history.events?.join(",") !== "historyUndo,historyRedo"
  )
    failures.push("undo or redo");
  return failures;
}
