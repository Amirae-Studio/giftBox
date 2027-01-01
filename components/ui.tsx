import { useId, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { SWATCHES } from "@/lib/designs";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({
  primary,
  gold,
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; gold?: boolean }) {
  return <button type="button" {...p} className={cx("btn", primary && "btn-primary", gold && "btn-gold", className)} />;
}

export function IconButton({
  label,
  className,
  on,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; on?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      {...p}
      className={cx("icon-btn", on && "bg-accent-soft text-accent", className)}
    />
  );
}

export function Group({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mb-4 border-b border-line pb-4 last:mb-0 last:border-b-0 last:pb-1">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold leading-tight text-ink">{title}</h3>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
      {note && <p className="mt-2.5 text-[12px] leading-relaxed text-ink-2">{note}</p>}
    </section>
  );
}

const TICKS = Array.from({ length: 13 }, (_, i) => i);

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  show,
  onChange,
  reset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  show?: (v: number) => string;
  onChange: (v: number) => void;
  reset?: number;
}) {
  const id = useId();
  const [digits, unit] = splitUnit(show ? show(value) : String(value));
  const pct = Math.min(1, Math.max(0, (value - min) / (max - min || 1)));
  const canReset = reset !== undefined && reset !== value;
  return (
    <div className="ruler-card">
      <div className="ruler-head">
        <label htmlFor={id}>{label}</label>
        <div className="ruler-readout">
          {reset !== undefined && (
            <button
              type="button"
              disabled={!canReset}
              aria-label={`Reset ${label.toLowerCase()}`}
              title="Reset to default"
              onClick={() => onChange(reset)}
              className="grid size-5 place-items-center rounded-md text-ink-3 transition-colors hover:bg-sunk hover:text-accent disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-ink-3"
            >
              <RotateCcw size={11.5} strokeWidth={2.2} />
            </button>
          )}
          <span className="ruler-head-val font-num tabular-nums" data-dirty={canReset || undefined}>
            <span>{digits}</span>
            {unit && <span className="font-sans text-[10px] font-medium text-ink-2">{unit}</span>}
          </span>
        </div>
      </div>

      <div
        className="ruler"
        style={{ "--p": pct } as CSSProperties}
        onDoubleClick={() => {
          if (reset !== undefined) onChange(reset);
        }}
        title={reset !== undefined ? "Drag to adjust · Double-click to reset" : undefined}
      >
        <span className="ruler-fill" aria-hidden />
        <span className="ruler-ticks" aria-hidden>
          {TICKS.map((t) => (
            <i key={t} data-major={t % 2 === 0 || undefined} data-mid={t === 6 || undefined} />
          ))}
        </span>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={`${digits} ${unit}`}
          onChange={(e) => onChange(+e.target.value)}
        />
      </div>
    </div>
  );
}

const splitUnit = (s: string) => {
  const m = /^([-\d.]+)\s*(.*)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ""];
};

export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { v: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl border border-line bg-sunk p-1">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          title={o.title}
          aria-label={o.title}
          aria-pressed={o.v === value}
          onClick={() => onChange(o.v)}
          className={cx(
            "flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold transition-all",
            o.v === value
              ? "bg-raised text-ink shadow-soft"
              : "text-ink-2 hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex h-12 cursor-pointer items-center justify-between text-[13px] font-medium text-ink transition-colors hover:text-accent">
      {label}
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** The box's own colours as tactile filament spool dots. */
export function ColourDots({
  colors,
  value,
  onChange,
  size = "size-8",
}: {
  colors: string[];
  value: number;
  onChange: (i: number) => void;
  size?: string;
}) {
  return (
    <div role="group" aria-label="Colour" className="flex items-center gap-2 p-0.5">
      {colors.map((c, i) => (
        <button
          key={i}
          type="button"
          aria-label={i ? `Colour ${i + 1}` : "Box colour (cut out)"}
          title={i ? `Colour ${i + 1}` : "Box colour (cut out)"}
          aria-pressed={i === value}
          onClick={() => onChange(i)}
          className={cx(
            size,
            "spool transition-transform hover:scale-110",
            i === value && "ring-2 ring-accent ring-offset-2 ring-offset-panel-solid",
          )}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );
}

export function Swatches({ value, onPick }: { value: string; onPick: (hex: string) => void }) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {SWATCHES.map((s) => (
        <button
          key={s.hex}
          type="button"
          title={s.name}
          aria-label={s.name}
          aria-pressed={s.hex === value}
          onClick={() => onPick(s.hex)}
          className={cx(
            "aspect-square rounded-full border border-black/15 transition-transform hover:scale-110 dark:border-white/20",
            s.hex === value && "ring-2 ring-accent ring-offset-2 ring-offset-panel-solid scale-105",
          )}
          style={{ background: s.hex }}
        />
      ))}
    </div>
  );
}
