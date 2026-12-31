import { Copy, MousePointerClick } from "lucide-react";

export type Method = "manual" | "assist";

export function MethodSwitch({ label, value, change, disabled, manualOnly }: {
  label: string;
  value: Method | undefined;
  change: (value: Method) => void;
  disabled?: boolean;
  manualOnly?: boolean;
}) {
  return (
    <div className="q-method" role="group" aria-label={label}>
      <button type="button" disabled={disabled} aria-pressed={value === "manual"} onClick={() => change("manual")}>
        <Copy />手动复制
      </button>
      <button type="button" disabled={disabled || manualOnly} aria-pressed={value === "assist"}
        data-tip={manualOnly ? "该目标不支持 UIA 辅助填写" : "UIA 辅助填写"}
        onClick={() => change("assist")}>
        <MousePointerClick />UIA
      </button>
    </div>
  );
}
