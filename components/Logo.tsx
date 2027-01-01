/** The gift box mark. Its two colours come from the theme (globals.css). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="24 22 262 210" className={className} aria-hidden>
      <g transform="rotate(-4.5 135 145)" strokeLinejoin="round">
        <rect x="54" y="139" width="162" height="79" rx="13" fill="none" stroke="var(--logo)" strokeWidth="12" />
        <rect x="36" y="92" width="198" height="47" rx="14" fill="none" stroke="var(--logo)" strokeWidth="12" />
        <path fill="var(--logo)" d="M116 90h38v130h-38z" />
        <path fill="var(--logo)" fillRule="evenodd" d="M135 94C129 62 107 37 80 36C56 35 49 58 59 74C70 91 100 92 135 94ZM128 83C120 65 104 57 91 59C80 61 80 71 90 76C101 82 114 82 128 83Z" />
        <path fill="var(--logo)" fillRule="evenodd" d="M135 94C141 62 163 37 190 36C214 35 221 58 211 74C200 91 170 92 135 94ZM142 83C150 65 166 57 179 59C190 61 190 71 180 76C169 82 156 82 142 83Z" />
      </g>
      <g fill="none" stroke="var(--logo-spark)" strokeWidth="13" strokeLinecap="round">
        <path d="M240 36l-7 24M273 58l-20 14" />
      </g>
    </svg>
  );
}

/** Ribbon bow icon, in the same line style as the lucide icons. */
export function Bow({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 8C7 5 3 3.5 2.5 5.5v6C3 13.500 7 12 10 10zM14 8c3-3 7-4.500 7.500-2.500v6C21 13.500 17 12 14 10z" />
      <rect x="10" y="7" width="4" height="4.500" rx="1.200" />
      <path d="M10.500 11.500 6 20l3-.8 1.500 2L12 14l1.500 7.200 1.500-2 3 .8-4.500-8.500" />
    </svg>
  );
}
