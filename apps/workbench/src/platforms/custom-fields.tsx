import { useRef } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import custom from "@post-mux/platforms/src/editors/custom.ts";
import type { Field } from "@post-mux/platforms/src/editors/types.ts";

const names = { title: "标题", summary: "摘要", body: "正文", tags: "标签", message: "单框消息" };

type Props = { fields: readonly Field[]; change: (fields: Field[]) => void };

export function CustomFields({ fields, change }: Props) {
  const previous = useRef<readonly Field[]>(custom.fields);
  const single = fields[0] === "message";

  function move(index: number, offset: number) {
    const next = [...fields];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    change(next);
  }

  return (
    <details className="pm-custom-fields">
      <summary>
        字段与顺序 <span aria-live="polite">{fields.map((field) => names[field]).join(" → ")}</span>
      </summary>
      <div role="group" aria-label="输入框布局">
        <button
          type="button"
          aria-pressed={single}
          onClick={() => {
            if (single) return;
            previous.current = fields;
            change(["message"]);
          }}
        >
          单框消息
        </button>
        <button type="button" aria-pressed={!single} onClick={() => single && change([...previous.current])}>
          标题与正文分栏
        </button>
      </div>
      {!single && (
        <>
          <div role="group" aria-label="可选字段">
            可选字段
            {(["summary", "tags"] as const).map((field) => {
              const active = fields.includes(field);
              return (
                <button
                  key={field}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    change(active ? fields.filter((item) => item !== field) : [...fields, field])
                  }
                >
                  {names[field]}
                </button>
              );
            })}
          </div>
          <ol aria-label="字段复制顺序">
            {fields.map((field, index) => (
              <li key={field}>
                {names[field]}
                <button
                  type="button"
                  className="icon-btn push"
                  disabled={index === 0}
                  aria-label={"上移" + names[field]}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={index === fields.length - 1}
                  aria-label={"下移" + names[field]}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </details>
  );
}
