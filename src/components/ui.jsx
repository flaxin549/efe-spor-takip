import { Minus, Plus } from "lucide-react";

export function Ring({ value, max, color = "#A3E635", size = 72, stroke = 7, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.6s cubic-bezier(0.22,1,0.36,1)" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-1">{children}</div>
    </div>
  );
}

export function Bar({ value, max, color = "#A3E635", height = 8 }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const over = max > 0 && value > max;
  return (
    <div className="w-full rounded-full bg-white/[0.07] overflow-hidden" style={{ height }}>
      <div className="h-full rounded-full" style={{
        width: `${pct}%`, background: over ? "#FB7185" : color,
        transition: "width 0.5s cubic-bezier(0.22,1,0.36,1)",
      }} />
    </div>
  );
}

export function SectionTitle({ icon: Icon, children, right }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-extrabold text-[15px] flex items-center gap-2">
        {Icon && <Icon className="w-4.5 h-4.5 text-lime" size={18} />}{children}
      </h3>
      {right}
    </div>
  );
}

/// Büyük dokunma alanlı stepper: − değer +
export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, decimals = 0, suffix = "", accent = false }) {
  const fmt = (v) => (decimals ? Number(v).toFixed(decimals).replace(/\.?0+$/, "") : Math.round(Number(v) || 0));
  const bump = (dir) => {
    const next = Math.min(max, Math.max(min, (Number(value) || 0) + dir * step));
    onChange(decimals ? Math.round(next * 100) / 100 : Math.round(next));
  };
  return (
    <div className={`flex items-stretch rounded-2xl border overflow-hidden ${accent ? "border-lime/40 bg-lime/[0.07]" : "border-line bg-oled/70"}`}>
      <button type="button" aria-label="Azalt" onClick={() => bump(-1)}
        className="min-w-[44px] min-h-[48px] flex items-center justify-center text-slate-300 active:bg-white/10">
        <Minus size={18} />
      </button>
      <input
        type="number" inputMode="decimal" value={value}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        onBlur={(e) => { const v = Number(e.target.value); onChange(isNaN(v) ? min : Math.min(max, Math.max(min, v))); }}
        className="w-full min-w-0 bg-transparent text-center font-extrabold text-[15px] tabular-nums outline-none"
        aria-label={suffix || "değer"}
      />
      <button type="button" aria-label="Artır" onClick={() => bump(1)}
        className="min-w-[44px] min-h-[48px] flex items-center justify-center text-lime active:bg-lime/15">
        <Plus size={18} />
      </button>
      {suffix && <span className="hidden">{suffix}</span>}
      <span className="sr-only">{fmt(value)}{suffix}</span>
    </div>
  );
}

/// Kilo mini grafiği (SVG sparkline)
export function Sparkline({ points, height = 56, color = "#A3E635", targetKg = null }) {
  const vals = (points || []).map((p) => Number(p.kg)).filter((v) => v > 0);
  if (vals.length < 2) {
    return <div className="flex items-center justify-center text-xs text-slate-500" style={{ height }}>Grafik için en az 2 kilo kaydı lazım</div>;
  }
  const all = targetKg ? [...vals, targetKg] : vals;
  const min = Math.min(...all) - 0.4, max = Math.max(...all) + 0.4;
  const W = 320, H = height, pad = 6;
  const x = (i) => pad + (i / (vals.length - 1)) * (W - pad * 2);
  const y = (v) => H - pad - ((v - min) / (max - min)) * (H - pad * 2);
  const line = vals.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `${pad},${H} ${line} ${W - pad},${H}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} preserveAspectRatio="none">
      <polygon points={area} fill={color} opacity="0.12" />
      {targetKg && (
        <line x1={pad} x2={W - pad} y1={y(targetKg)} y2={y(targetKg)} stroke="#38BDF8" strokeWidth="1.2" strokeDasharray="5 4" opacity="0.8" />
      )}
      <polyline points={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(vals.length - 1)} cy={y(vals[vals.length - 1])} r="4" fill={color} stroke="#060708" strokeWidth="2" />
    </svg>
  );
}

export const TONE = {
  lime: "border-lime/30 bg-lime/[0.07] text-lime",
  amber: "border-amber-400/30 bg-amber-400/[0.07] text-amber-300",
  rose: "border-rose-400/30 bg-rose-400/[0.07] text-rose-300",
  sky: "border-sky-400/30 bg-sky-400/[0.07] text-sky-300",
  violet: "border-violet-400/30 bg-violet-400/[0.07] text-violet-300",
};
