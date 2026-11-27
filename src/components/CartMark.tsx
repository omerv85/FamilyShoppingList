// The app's shopping-cart mark (same drawing as the app icon, see scripts/make-icons.mjs).
export function CartMark({ size = 30, color = "#fff" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 3.5h2.8l2.6 12h11.7L21 6.5H5" strokeWidth="2" />
      <path d="M6.9 15.5l-.7 2.7H19" strokeWidth="2" />
      <path d="M5.85 11h13.95M10.2 6.5l.6 9M15.3 6.5l-.4 9" strokeWidth="1.2" />
      <circle cx="8.2" cy="20.8" r="1.7" fill={color} stroke="none" />
      <circle cx="17.2" cy="20.8" r="1.7" fill={color} stroke="none" />
    </svg>
  );
}
