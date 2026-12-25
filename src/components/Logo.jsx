/// Efe Spor Takip logosu: OLED siyah zemin + kalın lime E (orta kol parlak).
/// Kaynak: assets/logo.svg — geometri birebir aynı.
export default function Logo({ size = 44, rounded = true, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" className={className}
      role="img" aria-label="Efe Spor Takip logosu">
      <rect width="512" height="512" rx={rounded ? 112 : 0} fill="#060708" />
      <g fill="#A3E635">
        <rect x="136" y="126" width="59" height="260" rx="15" />
        <rect x="136" y="126" width="240" height="59" rx="15" />
        <rect x="136" y="327" width="240" height="59" rx="15" />
      </g>
      <rect x="136" y="227" width="195" height="59" rx="15" fill="#D9F99D" />
    </svg>
  );
}
