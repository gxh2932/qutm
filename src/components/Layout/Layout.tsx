import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import { error, info } from "@tauri-apps/plugin-log";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { WidgetBase } from "../WidgetBase";
import {
  areaRevision,
  initLayoutTracker,
  layouts,
  layoutZone,
  stopLayoutTracker,
} from "./LayoutState";
import { createPersistedSignal } from "@/lib/CreatePersistedSignal";
import { dev } from "../Settings/Settings";
import { invoke } from "@tauri-apps/api/core";
import { passthrough } from "@/lib/Passthrough";
import { showOverlay } from "@/lib/ShowOverlay";
import { Trail, StableMatch, match, oriented, strength, type Point, type Fit } from "./Match";
import { references } from "./References";
import { LayoutEditor, LayoutEditorSettings } from "./LayoutEditor";

export const [showLayout, setShowLayout, hydrateLayout] = createPersistedSignal(
  "showLayout",
  false,
  true,
);

export const [visual, setVisual, hydrateVisual] = createPersistedSignal(
  "visualMatch", false, false,
);

export const pct = (n: number) => `${n * 100}%`;

export function Layout() {
  const [layoutIndex, setLayoutIndex] = createSignal(0);
  const zoneLayouts = () => layouts[layoutZone()];
  const [manual, setManual] = createSignal(false);
  const [transform, setTransform] = createSignal(0);
  const [result, setResult] = createSignal<Fit | undefined>(undefined);
  const [status, setStatus] = createSignal("Open the Tab map");
  const baseCount = () => zoneLayouts()?.length ?? 0;
  const choices = () => {
    const base = zoneLayouts() ?? [];
    return dev() ? base : [...base, ...references(layoutZone())];
  };
  const count = () => choices().length;
  const active = () => visual() && !dev() && !manual();
  const index = () => active() && result() ? result()!.index : layoutIndex();
  const pose = () => dev() ? 0 : active() ? result()?.transform ?? 0 : transform();
  const layout = () => {
    const current = choices()[index()];
    return current && oriented(current, pose());
  };
  let stable = new StableMatch();
  let trail = new Trail();
  let revision = 0;
  const reset = () => {
    revision++;
    stable = new StableMatch();
    trail = new Trail();
    setManual(false);
    setLayoutIndex(0);
    setTransform(0);
    setResult(undefined);
    setStatus("Open the Tab map");
  };
  createEffect(
    () => [layoutZone(), areaRevision(), baseCount(), dev(), visual()],
    () => reset(),
  );

  const scan = async () => {
    if (!active() || !showOverlay() || !passthrough() || !count() ||
        !layoutZone() || layoutZone().endsWith("_town")) return;
    const epoch = revision;
    try {
      const marks = await invoke<Point[]>("scan_map");
      if (epoch !== revision || !active() || !passthrough() || !showOverlay()) return;
      const candidate = match(choices(), trail.update(marks));
      const prev = stable.current;
      const next = stable.observe(candidate);
      if (next && (prev?.index !== next.index || prev.transform !== next.transform)) {
        void info("Visual layout selected with " + next.count + " landmarks");
      }
      setResult(next);
      setStatus(candidate ? "Checking fit…" : marks.length < 2
        ? "Open Tab · need landmarks" : "Ambiguous · reference only");
    } catch (e) {
      if (epoch !== revision) return;
      stable.observe();
      setStatus(String(e) === "unfocused" ? "Waiting for game focus"
        : String(e) === "unsupported" ? "Needs Linux Steam on X11/XWayland"
        : "Capture unavailable");
    }
  };

  const turn = (mirror: boolean) => {
    revision++;
    const t = pose();
    setLayoutIndex(index());
    setTransform(mirror ? (4 - t % 4) % 4 + (t < 4 ? 4 : 0)
      : (t + 1) % 4 + (t >= 4 ? 4 : 0));
    setManual(true);
  };

  const label = () => {
    const found = result();
    if (manual()) return "Manual reference";
    if (!visual()) return "Reference only";
    if (layoutZone().endsWith("_town")) return "Town · reference only";
    if (!found) return status();
    return strength(found) + " · " + found.count + " landmarks";
  };

  onSettled(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    initLayoutTracker();
    const poll = async () => {
      await scan();
      if (!disposed) timer = window.setTimeout(poll, 1700);
    };
    let timer = window.setTimeout(poll, 900);

    getCurrentWindow()
      .onCloseRequested(async () => {
        await stopLayoutTracker();
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((e) => error(String(e)));

    return () => {
      disposed = true;
      revision++;
      window.clearTimeout(timer);
      unlisten?.();
      void stopLayoutTracker();
    };
  });

  const step = (delta: number) => {
    const next = index() + delta;
    if (next < 0 || next >= count()) return;
    revision++;
    setLayoutIndex(next);
    if (!dev()) setManual(true);
    setTransform(0);
  };

  return (
    <Show when={count() > 0 || dev()}>
      <WidgetBase
        id="layout"
        name="layout"
        defaultPos={{ x: 1375, y: 5 }}
        defaultWidth={260}
        defaultTransparency={25}
        transparencySlider
        extraPanel
        extraChildren={
          <LayoutEditor
            layout={layout}
            zoneLayouts={zoneLayouts}
            layoutIndex={layoutIndex}
            setLayoutIndex={setLayoutIndex}
            count={count}
            step={step}
          />
        }
      >
        <div id="layout-points" class="flex flex-col gap-2 p-2">
          <div class="relative mx-auto h-60 w-60 overflow-hidden">
            <svg
              class="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <For each={layout()?.lines} keyed={false}>
                {(line) => {
                  const ends = () => {
                    const icons = layout()?.icons;
                    const from = icons?.[line().fromIconId];
                    const to = icons?.[line().toIconId];
                    return from && to ? { from, to } : undefined;
                  };
                  return (
                    <Show when={ends()}>
                      {(e) => (
                        <line
                          x1={pct(e().from.x)}
                          y1={pct(e().from.y)}
                          x2={pct(e().to.x)}
                          y2={pct(e().to.y)}
                          stroke="rgba(255,255,255,0.45)"
                          stroke-width="1"
                          stroke-linecap="round"
                        />
                      )}
                    </Show>
                  );
                }}
              </For>
            </svg>

            <For each={layout()?.icons} keyed={false}>
              {(icon) => (
                <div
                  class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left: pct(icon().x), top: pct(icon().y) }}
                >
                  <div class="relative">
                    <img
                      src={
                        new URL(
                          `../../assets/icons/${icon().id}.webp`,
                          import.meta.url,
                        ).href
                      }
                      alt={icon().label ?? ""}
                      title={icon().label}
                      draggable="false"
                      class="pointer-events-auto h-5 w-5 drop-shadow-md select-none"
                    />
                    <Show when={icon().label}>
                      <span class="absolute left-1/2 top-full -mt-0.5 -translate-x-1/2 whitespace-nowrap text-[9px] font-medium text-white/80 select-none [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
                        {icon().label}
                      </span>
                    </Show>
                  </div>
                </div>
              )}
            </For>
          </div>

          <Show when={dev()}>
            <LayoutEditorSettings />
          </Show>

          <Show when={!dev()}>
            <div class="flex items-center justify-center gap-1.5 text-[11px] font-medium text-white/90">
              <span class={["size-1.5 rounded-full", {
                "bg-success": active() && (result()?.count ?? 0) >= 3,
                "bg-warning": active() && (result()?.count ?? 0) < 3,
                "bg-base-content/60": !active(),
              }]} />
              {label()}
              <Show when={index() >= baseCount()}> · T{index() - baseCount() + 1}</Show>
            </div>
            <Show when={!passthrough()}>
              <div class="flex justify-center gap-1">
                <button type="button" class="btn btn-xs btn-soft"
                  title="Analyze visible PoE 2 map icons locally while the game is focused"
                  onClick={() => { if (manual() && visual()) reset(); else void setVisual(!visual()); }}>
                  {manual() && visual() ? "Resume auto" : visual() ? "Stop auto" : "Start auto"}
                </button>
                <button type="button" class="btn btn-xs btn-soft" onClick={() => turn(false)}>Rotate</button>
                <button type="button" class="btn btn-xs btn-soft" onClick={() => turn(true)}>Mirror</button>
              </div>
              <p class="text-center text-[10px] text-base-content/75">
                {visual() ? "Local game-window matching · estimates only" : "Auto uses visible Steam window pixels"}
              </p>
            </Show>
          </Show>

          <Show when={count() > 1 && !passthrough()}>
            <div
              id="layout-changer"
              class="mx-auto flex items-center gap-1 rounded-full bg-base-200/50 p-0.5 ring-1 ring-inset ring-base-content/15"
            >
              <button
                type="button"
                aria-label="Previous layout"
                class="grid h-6 w-6 place-items-center rounded-full text-base-content/70 transition hover:bg-base-content/15 hover:text-base-content active:scale-90"
                onClick={() => step(-1)}
              >
                <Chevron dir="left" />
              </button>
              <span class="min-w-10 text-center text-[11px] font-medium tabular-nums text-base-content/80 select-none">
                {index() + 1} / {count()}
              </span>
              <button
                type="button"
                aria-label="Next layout"
                class="grid h-6 w-6 place-items-center rounded-full text-base-content/70 transition hover:bg-base-content/15 hover:text-text-base-content active:scale-90"
                onClick={() => step(1)}
              >
                <Chevron dir="right" />
              </button>
            </div>
          </Show>
        </div>
      </WidgetBase>
    </Show>
  );
}

export function Chevron(props: { dir: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 16 16"
      class="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path
        d={
          props.dir === "left"
            ? "M10 3.5 5.5 8l4.5 4.5"
            : "M6 3.5 10.5 8 6 12.5"
        }
      />
    </svg>
  );
}
