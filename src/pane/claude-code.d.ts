declare module "claude-code" {
  type Child = Element | string | number | false | null | undefined | Child[];
  type Component = (props: Record<string, unknown>) => Element;
  export interface Element {
    readonly type: unknown;
  }

  export type Timer = { cancel(): void };
  export type Engine = {
    session: { info(): Promise<{ transcriptPath: string }>; root(): Promise<string> };
    fs: {
      stat(path: string): Promise<{ size: number; mtimeMs: number }>;
      list(path: string): Promise<{ name: string }[]>;
      read(path: string, options: { as: "bytes"; offset: number; length: number }): Promise<{ base64: string }>;
    };
    clock: { now(): Promise<number>; every(ms: number, run: () => void): Timer };
    command: { register(command: { name: string; description: string; argumentHint?: string; immediate?: true }): Promise<unknown> };
    ui: {
      open(pane: { id: string; title: string; columns?: number; rows?: number }): Promise<unknown>;
      invalidate(event: "ui.render"): void;
      resolve(event: PaneEvent): Record<"Box" | "Text" | "Button" | "Input", Component>;
    };
  };

  export type PaneEvent = { props: { bodyColumns: number; scroll: { bodyRows: number } } };
  type Next<E> = (event: E) => Promise<unknown>;
  type Hook<E> = ($: Engine, event: E, next: Next<E>) => unknown;

  export interface On {
    (event: "session.start", hook: Hook<object>): void;
    (event: "command.run", matcher: { command: string }, hook: Hook<{ args: string }>): void;
    (event: "ui.close", matcher: { id: string }, hook: Hook<{ id: string }>): void;
    (event: "ui.scroll", matcher: { requestId: string }, hook: Hook<{ by: number }>): void;
    (event: "ui.render", matcher: { component: "Pane"; requestId: string }, hook: Hook<PaneEvent>): void;
  }

  global {
    function h(type: Component, props: Record<string, unknown> | null, ...children: Child[]): Element;
    interface Uint8ArrayConstructor {
      fromBase64(text: string): Uint8Array;
    }
  }
}
