import { useState } from "react";
import { Check, FileUp, Plus, BookmarkPlus, Layers, Trash2 } from "lucide-react";
import type { PlatformProfile } from "@post-mux/platforms/src/render.ts";
import { Dialog } from "../dialog.tsx";
import { platformName } from "./destination.ts";
import { Logo } from "./logo.tsx";
import type { Preset } from "./state.ts";

type Props = {
  options: PlatformProfile[];
  active: string[];
  presets: Preset[];
  save: (items: Preset[]) => void;
  apply: (ids: string[]) => void;
  custom: () => void;
  importFile: () => void;
  close: () => void;
};

export function Presets({ options, active, presets, save, apply, custom, importFile, close }: Props) {
  const [selected, setSelected] = useState(active);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState("");
  const all = selected.length === options.length;
  const removed = active.filter(id => !selected.includes(id)).length;
  const added = selected.filter(id => !active.includes(id)).length;
  const duplicate = presets.some(p => p.name === name.trim());
  return (
    <Dialog title={active.length ? "管理平台" : "添加平台预设"} close={close} focusInput={false}>
      {!!presets.length && <div className="pm-combos">
        {presets.map(p => {
          const available = p.ids.every(id => options.some(o => o.id === id));
          const missing = p.ids.filter(id => !active.includes(id)).length;
          return <div key={p.name}>
            {removing === p.name ? <>
              <span>删除组合「{p.name}」？</span>
              <button onClick={() => setRemoving("")}>取消</button>
              <button onClick={() => { save(presets.filter(item => item !== p)); setRemoving(""); }}>确认删除</button>
            </> : <>
              <button disabled={!available || !missing} onClick={() => apply([...new Set([...active, ...selected, ...p.ids])])}>
                <Layers /><b>{p.name}</b>
                <small>{!available ? "含已归档平台" : !missing ? "已添加" : "添加 " + missing + " 个平台"}</small>
              </button>
              <button aria-label={"删除组合 " + p.name} onClick={() => setRemoving(p.name)}><Trash2 /></button>
            </>}
          </div>;
        })}
      </div>}
      <div className="pm-preset-head">
        <span aria-live="polite">已选 {selected.length} / {options.length}</span>
        <button onClick={() => setSelected(all ? [] : options.map(p => p.id))}>
          {all ? "取消全选" : "全选"}
        </button>
      </div>
      <div className="pm-presets">
        {options.map(({ id, name }) => {
          const picked = selected.includes(id);
          return (
            <button key={id} aria-pressed={picked}
              onClick={() => setSelected(picked ? selected.filter(v => v !== id) : [...selected, id])}>
              <Logo id={id} />
              <span>{platformName(id, name)}</span>
              {picked && <Check aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="pm-preset-links">
        <button onClick={custom}><Plus />自定义平台</button>
        <button onClick={importFile}><FileUp />导入配置</button>
      </div>
      <div className="pm-save-combo">
        <input aria-label="组合名称" placeholder="组合名称（可选）" maxLength={40} value={name}
          onChange={e => setName(e.target.value)} />
        <button disabled={!selected.length || !name.trim() || duplicate} onClick={() => {
          save([...presets, { name: name.trim(), ids: selected }]);
          setName("");
        }}><BookmarkPlus />保存组合</button>
      </div>
      <p>{duplicate ? "组合名称已存在。" : "组合仅保存平台列表，可在其他项目中复用。"}</p>
      {removed > 0 && <p role="status">将从本项目隐藏 {removed} 个平台，重新添加可恢复稿件和记录。</p>}
      <footer>
        <button className="secondary" onClick={close}>取消</button>
        <button className="primary" disabled={!added && !removed} onClick={() => apply(selected)}>
          {removed ? "应用更改" : added ? "添加 " + added + " 个平台" : "添加"}
        </button>
      </footer>
    </Dialog>
  );
}
