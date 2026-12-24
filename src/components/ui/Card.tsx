import { type HTMLAttributes, forwardRef } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "bordered";
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className = "", variant = "bordered", children, ...props }, ref) => {
    const variants = {
      default: "bg-[var(--brand-surface)]",
      bordered:
        "bg-[var(--brand-surface)] border border-[var(--brand-border)] shadow-sm",
    };

    return (
      <div
        ref={ref}
        className={`animate-card-enter rounded-2xl p-5 md:p-6 ${variants[variant]} ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";
