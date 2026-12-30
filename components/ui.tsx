import { useId, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { SWATCHES } from "@/lib/designs";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ primary, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" {...p} className={cx("btn", primary && "btn-primary", className)} />;
}
export function IconButton({ label, className, on, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; on?: boolean }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={on} {...p} className={cx("icon-btn", on && "bg-accent-soft text-accent", className)} />;
}

export function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-7 last:mb-1">
      <h3 className="mb-3 text-[15px] font-bold">{title}</h3>
      {children}
      {note && <p className="mt-2.5 text-sm leading-snug text-ink-2">{note}</p>}
    </section>
  );
}

export function Slider({ label, value, min, max, step = 1, show, onChange, reset }: {
  label: string; value: number; min: number; max: number; step?: number; show?: (v: number) => string; onChange: (v: number) => void; reset?: number;
}) {
  const id = useId();
  const [digits, unit] = splitUnit(show ? show(value) : String(value));
  return (
    <div className="mb-2.5 flex items-center gap-1 last:mb-0">
      <div className="ruler">
        <label htmlFor={id} className="shrink-0 pr-1.5 font-medium text-ink-2">{label}</label>
        <div className="ruler-track" style={{ "--p": Math.min(1, Math.max(0, (value - min) / (max - min))) } as CSSProperties}>
          <span className="ruler-ticks" aria-hidden>{TICKS.map((t) => <i key={t} />)}</span>
          <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={`${digits} ${unit}`} onChange={(e) => onChange(+e.target.value)} />
        </div>
        <span className="min-w-15 shrink-0 pl-1.5 text-right font-num text-[13px] font-bold tabular-nums">{digits}{unit && <span className="ml-1 font-sans text-[12px] font-medium text-ink-2">{unit}</span>}</span>
      </div>
      {reset !== undefined && <button type="button" disabled={reset === value} aria-label={`Reset ${label.toLowerCase()}`} title="Reset" onClick={() => onChange(reset)} className="icon-btn min-w-9! text-accent disabled:text-ink-2"><RotateCcw size={15} /></button>}
    </div>
  );
}
const TICKS = [0, 1, 2, 3, 4, 5, 6];
const splitUnit = (s: string) => { const m = /^([-\d.]+)\s*(.*)$/.exec(s); return m ? [m[1], m[2]] : [s, ""]; };

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-2xl bg-sunk p-1">
      {options.map((o) => (
        <button key={o.v} type="button" title={o.title} aria-label={o.title} aria-pressed={o.v === value} onClick={() => onChange(o.v)}
          className={cx("flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold", o.v === value ? "bg-accent text-panel" : "text-ink-2 hover:text-ink")}>{o.label}</button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex h-13 cursor-pointer items-center justify-between text-[13px] font-medium">
      {label}
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** The box's own colours as dots. */
export function ColourDots({ colors, value, onChange, size = "size-9" }: { colors: string[]; value: number; onChange: (i: number) => void; size?: string }) {
  return (
    <div role="group" aria-label="Colour" className="flex gap-2.5 p-1">
      {colors.map((c, i) => (
        <button key={i} type="button" aria-label={i ? `Colour ${i + 1}` : "Box colour (cut out)"} title={i ? `Colour ${i + 1}` : "Box colour (cut out)"} aria-pressed={i === value} onClick={() => onChange(i)}
          className={cx(size, "spool", i === value && "ring-3 ring-accent ring-offset-2 ring-offset-panel")} style={{ backgroundColor: c }} />
      ))}
    </div>
  );
}

export function Swatches({ value, onPick }: { value: string; onPick: (hex: string) => void }) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {SWATCHES.map((s) => (
        <button key={s.hex} type="button" title={s.name} aria-label={s.name} aria-pressed={s.hex === value} onClick={() => onPick(s.hex)}
          className={cx("aspect-square rounded-xl border border-black/15", s.hex === value && "ring-2 ring-accent ring-offset-2 ring-offset-panel")} style={{ background: s.hex }} />
      ))}
    </div>
  );
}
