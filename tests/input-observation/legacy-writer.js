// 旧版写入逻辑，仅供本机对照测试使用。
function check(ok, reason) {
  if (!ok) throw Error(reason);
}
function value(node) {
  return node instanceof HTMLInputElement ? node.value : node.textContent;
}
function insert(node, text, site, validate) {
  node.focus({ preventScroll: true });
  check(document.activeElement === node, "无法确认编辑焦点。");
  validate();
  if (node instanceof HTMLInputElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    check(setter, "此浏览器不支持单行输入。");
    setter.call(node, text);
    node.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
  } else {
    // 只替换已核对的空段落占位，保留编辑器自己的输入和撤销机制。
    const range = document.createRange();
    range.selectNodeContents(site === "heybox" ? node.firstElementChild : node);
    const selection = window.getSelection();
    check(selection, "无法定位空段落。");
    selection.removeAllRanges();
    selection.addRange(range);
    check(
      selection.anchorNode && node.contains(selection.anchorNode) && document.activeElement === node,
      "焦点已变化。",
    );
    validate();
    check(document.execCommand("insertText", false, text), "编辑器拒绝写入。");
  }
  check(value(node) === text, "编辑器没有保留预期内容。");
}
