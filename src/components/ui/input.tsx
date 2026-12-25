import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export function Input({
  label,
  hint,
  error,
  leftIcon,
  rightSlot,
  id,
  className = "",
  ...props
}: InputProps) {
  const inputId = id ?? props.name;

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium tracking-wide text-slate-700 dark:text-slate-300"
        >
          {label}
          {props.required && (
            <span className="ml-1 text-blue-600 dark:text-blue-400">*</span>
          )}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3.5 text-slate-400">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-blue-500/35 disabled:cursor-not-allowed disabled:opacity-60 ${
            leftIcon ? "pl-10" : ""
          } ${rightSlot ? "pr-10" : ""} ${
            error
              ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/25 dark:border-rose-500/70 dark:focus:border-rose-400 dark:focus:ring-rose-500/30"
              : "border-slate-300 hover:border-slate-400 focus:border-blue-600 dark:border-slate-700/70 dark:hover:border-slate-600 dark:focus:border-blue-500/80"
          } ${className}`}
          {...props}
        />
        {rightSlot && (
          <div className="absolute right-2.5 flex items-center">{rightSlot}</div>
        )}
      </div>
      {error ? (
        <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Textarea({
  label,
  hint,
  error,
  id,
  className = "",
  ...props
}: TextareaProps) {
  const inputId = id ?? props.name;

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium tracking-wide text-slate-700 dark:text-slate-300"
        >
          {label}
          {props.required && (
            <span className="ml-1 text-blue-600 dark:text-blue-400">*</span>
          )}
        </label>
      )}
      <textarea
        id={inputId}
        className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-blue-500/35 disabled:cursor-not-allowed disabled:opacity-60 ${
          error
            ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/25 dark:border-rose-500/70 dark:focus:border-rose-400 dark:focus:ring-rose-500/30"
            : "border-slate-300 hover:border-slate-400 focus:border-blue-600 dark:border-slate-700/70 dark:hover:border-slate-600 dark:focus:border-blue-500/80"
        } ${className}`}
        {...props}
      />
      {error ? (
        <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}
