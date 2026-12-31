// data-tip 用于操作提示。data-help 表示点按只切换说明。
(() => {
  const tip = document.createElement("div");
  tip.id = "mux-tooltip";
  tip.setAttribute("role", "tooltip");
  const owner = (event) =>
    event
      .composedPath()
      .find(
        (el) => el instanceof HTMLElement && el.matches("[data-tip], .icon-btn[aria-label]:not([title])"),
      );
  let active, timer, pinned, longPress;
  function hide() {
    clearTimeout(timer);
    if (active?.getAttribute("aria-describedby") === tip.id) active.removeAttribute("aria-describedby");
    tip.remove();
    active = pinned = null;
  }
  function show(el, pin = false) {
    hide();
    const text = el.dataset.tip || el.getAttribute("aria-label");
    if (!text || !el.isConnected || !el.getClientRects().length) return;
    active = el;
    pinned = pin;
    tip.textContent = text;
    if (!el.hasAttribute("aria-describedby") && text !== el.getAttribute("aria-label")) {
      el.setAttribute("aria-describedby", tip.id);
    }
    // 提示位于滚动容器外。模态框内的提示仍留在当前顶层。
    (el.closest("dialog[open]") || document.body).append(tip);
    const rect = el.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const x = Math.max(8, Math.min(innerWidth - width - 8, rect.left + (rect.width - width) / 2));
    const y = rect.bottom + height + 16 <= innerHeight ? rect.bottom + 8 : rect.top - height - 8;
    tip.style.left = Math.round(x) + "px";
    tip.style.top = Math.max(8, Math.round(y)) + "px";
  }
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch" || pinned) return;
    clearTimeout(timer);
    if (event.target === tip) return;
    const el = owner(event);
    if (el && active === el) return;
    if (el) {
      hide();
      timer = setTimeout(() => show(el), 300);
    } else if (active) timer = setTimeout(hide, 120);
  });
  document.addEventListener("pointerout", (event) => {
    if (event.pointerType === "touch" || pinned) return;
    clearTimeout(timer);
    timer = setTimeout(hide, 120);
  });
  document.addEventListener("focusin", (event) => {
    const el = owner(event);
    if (el?.matches(":focus-visible")) show(el);
  });
  document.addEventListener("focusout", (event) => {
    if (active === owner(event)) hide();
  });
  document.addEventListener(
    "pointerdown",
    (event) => {
      const el = owner(event);
      longPress = null;
      if (pinned && el === active && el.hasAttribute("data-help")) return;
      hide();
      if (event.pointerType === "touch" && el?.matches("button:not([data-help])")) {
        timer = setTimeout(() => {
          longPress = el;
          show(el, true);
        }, 500);
      }
    },
    true,
  );
  for (const type of ["pointerup", "pointercancel"]) {
    document.addEventListener(type, () => clearTimeout(timer), true);
  }
  document.addEventListener(
    "click",
    (event) => {
      const el = owner(event);
      if (el && longPress === el && event.detail) {
        longPress = null;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (el?.hasAttribute("data-help") && !(pinned && el === active)) show(el, true);
      else hide();
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || !active) return;
      if (pinned) {
        event.preventDefault();
        event.stopPropagation();
      }
      hide();
    },
    true,
  );
  document.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  window.addEventListener("blur", hide);
})();
