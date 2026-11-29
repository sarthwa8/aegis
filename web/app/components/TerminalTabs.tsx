"use client";

// One terminal window that switches between real screenshots of Penny.
// Keeps the page short: four commands, one frame.

import { useState } from "react";
import { asset } from "@/lib/base";

export interface Shot {
  id: string;
  label: string;
  src: string;
  w: number;
  h: number;
  alt: string;
}

export function TerminalTabs({ shots }: { shots: Shot[] }) {
  const [active, setActive] = useState(0);
  const shot = shots[active];
  return (
    <figure className="term">
      <div className="term-bar">
        <span className="term-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <div className="term-tabs" role="tablist" aria-label="Penny commands">
          {shots.map((s, i) => (
            <button
              key={s.id}
              role="tab"
              id={`tab-${s.id}`}
              aria-selected={i === active}
              aria-controls={`panel-${s.id}`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                const next = (i + (e.key === "ArrowRight" ? 1 : shots.length - 1)) % shots.length;
                setActive(next);
                document.getElementById(`tab-${shots[next].id}`)?.focus();
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="term-body" role="tabpanel" id={`panel-${shot.id}`} aria-labelledby={`tab-${shot.id}`}>
        <img key={shot.id} src={asset(shot.src)} width={shot.w} height={shot.h} alt={shot.alt} />
      </div>
    </figure>
  );
}
