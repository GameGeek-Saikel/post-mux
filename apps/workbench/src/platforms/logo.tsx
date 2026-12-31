import { Globe } from "lucide-react";
import afdian from "./brands/afdian.png?url";
import bilibili from "./brands/bilibili.jpeg?url";
import discord from "./brands/discord.svg?url";
import heybox from "./brands/heybox.png?url";
import patreon from "./brands/patreon.svg?url";
import qq from "./brands/qq-group.png?url";
import reddit from "./brands/reddit.png?url";
import x from "./brands/x.svg?url";
import "./logo.css";

const logos = new Map(
  Object.entries({
    afdian,
    bilibili,
    "bilibili-article": bilibili,
    discord,
    heybox,
    patreon,
    "qq-group": qq,
    reddit,
    x,
  }),
);

export function Logo({ id }: { id: string }) {
  const src = logos.get(id);
  return (
    <span className="pm-logo" data-brand={id} aria-hidden="true">
      {src ? <img src={src} alt="" draggable={false} /> : <Globe />}
    </span>
  );
}
