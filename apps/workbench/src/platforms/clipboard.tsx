import { useLayoutEffect, useRef, useState } from "react";
import { heyboxParagraphs } from "@post-mux/platforms/src/editors/heybox.ts";
import type { renderPost } from "@post-mux/platforms/src/render.ts";
import { CheckCheck, Copy } from "lucide-react";
import { Dialog } from "../dialog.tsx";

type Post = ReturnType<typeof renderPost>;
export type Part = Post["parts"][number];
export const names = { title: "标题", body: "正文", tags: "标签", summary: "摘要", message: "消息" };
export const formats = { plain: "纯文本", markdown: "Markdown 源码", rich: "富文本" };

function needsParagraphs(platform: string, part: Part) {
  return platform === "heybox" && part.field === "body" && /[\r\n]/.test(part.output.text);
}

async function write(platform: string, part: Part, plain: boolean) {
  const { output, format } = part;
  const text = format === "rich" ? output.plain : output.text;
  let html = format === "rich" ? output.html : "";
  if (
    !plain &&
    needsParagraphs(platform, part) &&
    typeof ClipboardItem === "function" &&
    typeof navigator.clipboard?.write === "function" &&
    ClipboardItem.supports?.("text/html") !== false
  ) {
    html = heyboxParagraphs(text);
  }
  if (plain || (format !== "rich" && !html)) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const item = new ClipboardItem({
    "text/plain": new Blob([text], { type: "text/plain" }),
    "text/html": new Blob([html], { type: "text/html" }),
  });
  await navigator.clipboard.write([item]);
}

function signature(part: Part) {
  return JSON.stringify([part.format, part.value, part.output.text, part.output.html]);
}

export function CopySteps({
  platform,
  post,
  revision,
  labels,
}: {
  platform: string;
  post: Post;
  revision: string;
  labels: Partial<typeof names> | undefined;
}) {
  const display = { ...names, ...labels };
  const [done, setDone] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState("");
  const [manual, setManual] = useState<Part>();
  const [pending, setPending] = useState(false);
  const serial = useRef(0);
  const parts = post.parts.filter((p) => p.output.text.trim());
  const blocked = post.problems.length > 0;
  const complete = (p: Part) => done[p.field] === signature(p);
  const next = parts.find((part) => !complete(part));

  // 切换稿件或修改内容后，迟到的写入结果不能更新进度或弹出旧稿。
  useLayoutEffect(() => {
    setPending(false);
    setFeedback("");
    setManual(undefined);
    setDone((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([key, value]) => {
          const item = parts.find((p) => p.field === key);
          return [key, item && signature(item) === value ? value : ""];
        }),
      ),
    );
    return () => {
      serial.current++;
    };
  }, [revision]);

  async function copy(part: Part, plain = false) {
    if (pending || blocked || !part.output.text.trim()) return;
    const id = ++serial.current;
    setPending(true);
    try {
      await write(platform, part, plain);
      if (id !== serial.current) return;
      setDone((prev) => ({ ...prev, [part.field]: signature(part) }));
      setFeedback("已复制" + display[part.field] + (plain ? "的纯文本版" : ""));
      setManual(undefined);
    } catch {
      if (id !== serial.current) return;
      setFeedback("未能写入剪贴板，可重试或手动复制");
      setManual(part);
    } finally {
      if (id === serial.current) setPending(false);
    }
  }
  return (
    <div className="copy-steps">
      <div role="group" aria-label="依次复制">
        {post.parts.map((part) => {
          const ok = complete(part);
          const stale = !ok && Object.hasOwn(done, part.field);
          const name = display[part.field];
          const hint = needsParagraphs(platform, part) ? "附带段落以保留空行" : formats[part.format];
          return (
            <button
              key={part.field}
              disabled={blocked || !part.output.text.trim()}
              aria-label={"复制" + names[part.field]}
              aria-disabled={pending || blocked || !part.output.text.trim()}
              data-next={next === part}
              data-done={ok}
              onClick={() => void copy(part)}
              data-tip={"复制" + name + " · " + hint + (ok ? " · 可以重新复制" : "")}
            >
              {ok ? <CheckCheck /> : <Copy />}
              {post.parts.length === 1 ? "复制" : name}
              {stale && <small>需重新复制</small>}
            </button>
          );
        })}
      </div>
      <small role="status">
        {pending
          ? "正在写入剪贴板…"
          : blocked
            ? "请先处理上方提示"
            : [
                feedback,
                next
                  ? feedback && parts.length > 1
                    ? "下一项 · " + display[next.field]
                    : ""
                  : "请到平台核对并手动发布",
              ]
                .filter(Boolean)
                .join(" · ")}
      </small>
      {manual && !blocked && (
        <Dialog title="请手动复制" close={() => setManual(undefined)}>
          <p>未能写入系统剪贴板。请选中下方内容手动复制，或关闭后重试。</p>
          {manual.format === "rich" && <p>下方是纯文本版。强调和标题样式会丢失，文字链接会展开。</p>}
          <textarea
            aria-label="待复制内容"
            rows={9}
            readOnly
            value={manual.format === "rich" ? manual.output.plain : manual.output.text}
            onFocus={(e) => e.currentTarget.select()}
          />
          <footer>
            <button className="secondary" onClick={() => setManual(undefined)}>
              返回
            </button>
            {(manual.format === "rich" || needsParagraphs(platform, manual)) && (
              <button className="primary" disabled={pending} onClick={() => void copy(manual, true)}>
                复制纯文本
              </button>
            )}
          </footer>
        </Dialog>
      )}
    </div>
  );
}
