import { embed } from "../src";
import { served } from "./assets";
import { playground, SPEC } from "./playground";

const SITE = new URL("../", (document.currentScript as HTMLScriptElement).src);
const ASSETS = new URL("assets/", SITE).href;

type Material = { subscribe(callback: () => void): void };

function fail(view: HTMLElement, error: unknown): void {
  view.className = "tracegram-figure tracegram-error";
  view.textContent = error instanceof Error ? error.message : String(error);
}

let blocks = 0;

function listing(code: HTMLElement): HTMLElement {
  const id = `tracegram-spec-${(blocks += 1)}`;
  const button = Object.assign(document.createElement("button"), { className: "md-code__button", title: "Copy to clipboard" });
  button.dataset.clipboardTarget = `#${id} > code`;
  button.dataset.mdType = "copy";
  const nav = Object.assign(document.createElement("nav"), { className: "md-code__nav" });
  nav.append(button);
  const pre = Object.assign(document.createElement("pre"), { id });
  pre.append(nav, code);
  const highlight = Object.assign(document.createElement("div"), { className: "highlight" });
  highlight.append(pre);
  return highlight;
}

function toggle(highlight: HTMLElement): HTMLElement {
  const button = Object.assign(document.createElement("button"), { type: "button", className: "tracegram-toggle", textContent: "Spec" });
  button.setAttribute("aria-expanded", "false");
  highlight.hidden = true;
  button.addEventListener("click", () => {
    highlight.hidden = !highlight.hidden;
    button.setAttribute("aria-expanded", String(!highlight.hidden));
  });
  return button;
}

function opener(source: string): HTMLElement {
  const href = `${new URL("playground/", SITE).href}${SPEC}${encodeURIComponent(source)}`;
  return Object.assign(document.createElement("a"), { className: "tracegram-toggle tracegram-open", href, textContent: "Playground" });
}

function mount(block: HTMLElement): void {
  const source = block.textContent?.trim() ?? "";
  const view = Object.assign(document.createElement("div"), { className: "tracegram-figure" });
  const code = Object.assign(document.createElement("code"), { textContent: source });
  const highlight = listing(code);
  const figure = Object.assign(document.createElement("div"), { className: "tracegram-block" });
  const actions = Object.assign(document.createElement("div"), { className: "tracegram-actions" });
  actions.append(toggle(highlight), opener(source));
  figure.append(view, actions, highlight);
  block.replaceWith(figure);
  try {
    const spec = JSON.parse(source);
    code.textContent = JSON.stringify(spec, null, 2);
    embed(view, served({ width: "container", ...spec }, ASSETS)).catch((error) => fail(view, error));
  } catch (error) {
    fail(view, error);
  }
}

const mountAll = () => {
  document.querySelectorAll<HTMLElement>("div.tracegram-spec").forEach(mount);
  document.querySelectorAll<HTMLElement>("div.tracegram-playground").forEach((root) => void playground(root, ASSETS));
};
const material = (window as unknown as { document$?: Material }).document$;

if (material) material.subscribe(mountAll);
else document.addEventListener("DOMContentLoaded", mountAll);
