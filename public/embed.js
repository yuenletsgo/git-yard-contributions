import { LOOOP_HEIGHTS } from "./card.js";

const PREFIX = "[iFrameSizer]";
const card = document.querySelector(".card");
let id;
const send = (type) => {
  card.style.minHeight = "0px";
  const fits = Math.ceil(card.getBoundingClientRect().height);
  card.style.minHeight = "";
  parent.postMessage(`${PREFIX}${id}:${LOOOP_HEIGHTS.find((h) => h >= fits) ?? fits}:${innerWidth}:${type}`, "*");
};

addEventListener("message", ({ data }) => {
  if (id !== undefined || typeof data !== "string" || !data.startsWith(PREFIX)) return;
  id = data.slice(PREFIX.length).split(":")[0];
  send("init");
  new ResizeObserver(() => send("resize")).observe(card);
});
parent.postMessage("[iFrameResizerChild]Ready", "*");
