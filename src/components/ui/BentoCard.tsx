import type { ReactNode } from "react";

interface BentoCardProps {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}

export function BentoCard({ title, icon, children, className = "" }: BentoCardProps) {
  return (
    <section
      className={`bento flex min-w-0 flex-col gap-3 rounded-[18px] p-4 ${className}`}
    >
      <header className="flex items-center gap-2 text-[13px] font-semibold tracking-[-0.015em] text-white/90">
        <span className="card-icon">{icon}</span>
        {title}
      </header>
      {children}
    </section>
  );
}
