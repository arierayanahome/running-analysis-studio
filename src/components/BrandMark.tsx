/** Logo Road To 40: lintasan + angka 40. Sederhana, terbaca di ukuran kecil. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Road To 40">
      <rect width="64" height="64" rx="16" fill="#11161d" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="#2f3a48" />
      <path d="M10 46 C 22 46, 26 18, 54 18" fill="none" stroke="#d7ff3a" strokeWidth="5" strokeLinecap="round" />
      <text
        x="33"
        y="50"
        fill="#e8edf3"
        fontFamily="Roboto, system-ui, sans-serif"
        fontSize="22"
        fontWeight="800"
        letterSpacing="-1"
      >
        40
      </text>
    </svg>
  )
}
