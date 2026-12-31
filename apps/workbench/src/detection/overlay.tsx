import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Crosshair, X } from "lucide-react";
import { fieldNames, type Field, type Ranked, type ScanGroup } from "@post-mux/core/src/fields.ts";

export type Target = { key: string; field: Field };
export type Picking = { field: Field; options: Ranked[] };
type Props = {
  group: ScanGroup;
  focus: Target | null;
  picking: Picking | null;
  finish: (choice: Ranked | null) => void;
};

export function Overlay({ group, focus, picking, finish }: Props) {
  const [hover, setHover] = useState<Ranked | null>(null);
  const [miss, setMiss] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = picking ? (hover ? { field: picking.field, key: hover.candidate.key } : null) : focus;
  const element = active ? group.nodes.get(active.key) : undefined;
  useLayoutEffect(() => {
    const marker = box.current;
    if (!marker || !element) return;
    function position() {
      if (!marker || !element) return;
      const rect = element.getBoundingClientRect();
      marker.hidden = !element.isConnected || !rect.width || !rect.height;
      Object.assign(marker.style, {
        left: rect.left - 3 + "px",
        top: rect.top - 3 + "px",
        width: rect.width + 6 + "px",
        height: rect.height + 6 + "px",
      });
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(element);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [element]);
  useEffect(() => {
    if (!picking) {
      setHover(null);
      setMiss(false);
      return;
    }
    function shield(e: Event) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e instanceof KeyboardEvent && e.key === "Escape") finish(null);
    }
    const events = ["keydown", "beforeinput", "paste", "cut", "drop"];
    events.forEach((type) => window.addEventListener(type, shield, true));
    return () => events.forEach((type) => window.removeEventListener(type, shield, true));
  }, [picking, finish]);

  function hit(x: number, y: number) {
    return (
      picking?.options.find(({ candidate }) => {
        const node = group.nodes.get(candidate.key);
        if (!node?.isConnected) return false;
        const rect = node.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          x >= rect.left &&
          x <= rect.right &&
          y >= rect.top &&
          y <= rect.bottom
        );
      }) ?? null
    );
  }
  return (
    <>
      {picking && (
        <div
          className="shield"
          data-pick={picking.field}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onPointerMove={(e) => setHover(hit(e.clientX, e.clientY))}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const choice = hit(e.clientX, e.clientY);
            if (choice) finish(choice);
            else setMiss(true);
          }}
        >
          <div className="pick-help" onClick={(e) => e.stopPropagation()}>
            <Crosshair size={18} />
            <span>{miss ? "请选择兼容的控件" : "点选页面上的「" + fieldNames[picking.field] + "」"}</span>
            <button onClick={() => finish(null)}>
              <X size={14} />
              取消 · Esc
            </button>
          </div>
        </div>
      )}
      {active && (
        <div className="marker" ref={box} aria-hidden="true">
          <span>{fieldNames[active.field]}</span>
        </div>
      )}
    </>
  );
}
