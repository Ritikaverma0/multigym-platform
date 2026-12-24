import { type ButtonHTMLAttributes, forwardRef } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className = "", variant = "primary", size = "md", children, ...props },
    ref
  ) => {
    const baseStyles =
      "inline-flex items-center justify-center font-medium transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] rounded-xl disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer gap-2 whitespace-nowrap";

    const variants = {
      primary:
        "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] hover:brightness-110 shadow-sm",
      secondary:
        "bg-[var(--brand-surface)] text-[var(--brand-text)] border border-[var(--brand-border)] hover:bg-[var(--brand-surface-hover)]",
      ghost:
        "text-[var(--brand-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-surface-hover)]",
      danger:
        "bg-red-600/90 text-white hover:bg-red-500 shadow-sm",
    };

    const sizes = {
      sm: "px-3 py-1.5 text-sm",
      md: "px-4 py-2 text-sm",
      lg: "px-6 py-3 text-base",
    };

    return (
      <button
        ref={ref}
        className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
