// 仅在本机一次性过渡页运行。分组失败也不会阻塞页面跳转。
if (window === window.top && /^\/post-mux-group\/[a-f0-9]{48}$/.test(location.pathname)) {
  chrome.runtime.sendMessage("group-fill-tab").catch(() => {});
}
