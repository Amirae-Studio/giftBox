import { Gift, Sparkle, Star } from "lucide-react";

/** A small wrapped present, drawn with the theme's --deco colours. */
function Present({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className}>
      <path fill="var(--deco-1)" d="M34 90 100 122 101 196 42 160Z" />
      <path fill="var(--deco-2)" d="M100 122 176 97 169 167 101 196Z" />
      <path fill="var(--deco-4)" d="M60 103 77 111 80 184 65 175ZM129 113 146 107 142 178 127 185Z" />
      <path fill="var(--deco-3)" d="M20 62 110 42 188 70 100 98Z" />
      <path fill="var(--deco-1)" d="M20 62 100 98 100 125 23 89Z" />
      <path fill="var(--deco-2)" d="M100 98 188 70 186 95 100 125Z" />
      <path fill="var(--deco-4)" d="M56 79 74 87 75 113 58 105ZM132 88 149 82 148 108 131 114ZM56 79 143 52 162 60 74 87ZM62 52 82 48 149 82 132 88Z" />
      <path
        fill="none"
        stroke="var(--deco-4)"
        strokeWidth="9"
        strokeLinejoin="round"
        d="M104 62C84 58 58 42 66 28C75 15 98 38 104 62ZM104 62C108 36 128 10 140 21C150 33 126 56 104 62ZM104 62 78 74M104 62 134 70"
      />
    </svg>
  );
}

const GIFTS = ["left-[35%] top-[20%] size-16 rotate-6", "right-[18%] top-[36%] size-14 -rotate-3", "left-[33%] bottom-[2%] size-16 -rotate-6"];
const STARS = ["left-[30%] top-[28%] size-9 -rotate-12", "right-[2%] bottom-[17%] size-11 rotate-12"];
const SPARKLES = ["left-[49%] top-[17%] size-5 text-gold", "left-[34%] top-[42%] size-6", "right-[30%] top-[25%] size-6", "right-[9%] bottom-[30%] size-5", "left-[37%] bottom-[14%] size-5"];

/** Soft waves, presents and sparkles behind the 3D view. */
export function Backdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <svg viewBox="0 0 1600 900" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path fill="var(--wave-1)" d="M0 0H760C720 150 640 290 470 330C290 372 120 330 0 420Z" />
        <path fill="var(--wave-2)" d="M940 330C980 170 1120 90 1270 110C1430 130 1500 40 1600 60V620C1470 560 1360 640 1210 560C1080 490 910 460 940 330Z" />
        <path fill="var(--wave-1)" d="M0 900V690C160 640 300 720 430 790C540 850 640 850 720 900Z" />
      </svg>
      <div className="text-(--deco-line) max-md:opacity-60">
        {GIFTS.map((c) => (
          <Gift key={c} strokeWidth={1.4} className={`absolute max-md:hidden ${c}`} />
        ))}
        {STARS.map((c) => (
          <Star key={c} strokeWidth={1.6} className={`absolute max-md:hidden ${c}`} />
        ))}
        {SPARKLES.map((c) => (
          <Sparkle key={c} strokeWidth={0} fill="currentColor" className={`absolute ${c}`} />
        ))}
      </div>
      <Present className="absolute right-[17%] top-[13%] w-[11%] min-w-24 rotate-6 opacity-80 max-lg:right-[6%]" />
      <Present className="absolute -bottom-[6%] -left-[3%] w-[14%] rotate-12 blur-[6px] max-md:hidden" />
    </div>
  );
}
