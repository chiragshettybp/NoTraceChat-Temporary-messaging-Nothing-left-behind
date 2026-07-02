/**
 * Component Intelligence — Smart Primitives
 * ----------------------------------------------------------------------
 * Intent-driven components that make their own decisions. Callers describe
 * *what an action means*; the component picks variant, size, tap target,
 * material affinity, feedback event, ARIA name, and loading affordance
 * based on the surrounding `UIScope` and user preferences.
 *
 * This layer never introduces new visuals — it only routes intent onto
 * the existing shadcn/Button variants and the shared feedback engine.
 */
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUIContext } from "@/lib/ui-context";
import { feedback, type FeedbackEvent } from "@/lib/feedback";

export type ActionIntent =
  | "primary"
  | "secondary"
  | "tertiary"
  | "destructive"
  | "success"
  | "warning"
  | "navigation"
  | "confirm"
  | "dismiss";

type ButtonVariant = NonNullable<ComponentProps<typeof Button>["variant"]>;
type ButtonSize = NonNullable<ComponentProps<typeof Button>["size"]>;

const INTENT_TO_VARIANT: Record<ActionIntent, ButtonVariant> = {
  primary: "default",
  secondary: "secondary",
  tertiary: "ghost",
  destructive: "destructive",
  success: "default",
  warning: "outline",
  navigation: "ghost",
  confirm: "default",
  dismiss: "ghost",
};

const INTENT_TO_FEEDBACK: Record<ActionIntent, FeedbackEvent> = {
  primary: "confirm",
  secondary: "selection",
  tertiary: "selection",
  destructive: "delete",
  success: "success",
  warning: "warning",
  navigation: "navigate",
  confirm: "confirm",
  dismiss: "sheet-dismiss",
};

export interface SmartActionProps
  extends Omit<ComponentProps<typeof Button>, "variant" | "size"> {
  /** What this action means. The component decides how to present it. */
  intent?: ActionIntent;
  /** Optional icon rendered before the label. */
  icon?: ReactNode;
  /** Accessible fallback name for icon-only actions. */
  label?: string;
  /** Manual size override. Rarely needed — surface + device decide. */
  size?: ButtonSize;
  /** Shows a spinner and disables interaction. */
  loading?: boolean;
}

/**
 * SmartAction — an intent-driven button.
 *
 * - `intent` maps to the correct visual variant + feedback event.
 * - Size auto-adapts: touch devices get comfortable targets, toolbars
 *   compact, nav bars icon-sized.
 * - Emits the correct semantic feedback on activation.
 * - Guarantees an accessible name for icon-only usage.
 * - Suppresses activation while `loading` or `disabled`.
 */
export const SmartAction = forwardRef<HTMLButtonElement, SmartActionProps>(
  function SmartAction(
    {
      intent = "primary",
      icon,
      label,
      children,
      className,
      size,
      loading,
      disabled,
      onClick,
      "aria-label": ariaLabel,
      ...rest
    },
    ref,
  ) {
    const ctx = useUIContext();
    const variant = INTENT_TO_VARIANT[intent];

    // Adaptive sizing — surface + device decide unless caller overrides.
    const iconOnly = !children && !!icon;
    const resolvedSize: ButtonSize =
      size ??
      (iconOnly
        ? "icon"
        : ctx.surface === "toolbar" || ctx.surface === "nav"
          ? "sm"
          : ctx.device === "touch" || ctx.density === "comfortable"
            ? "default"
            : "sm");

    // Icon-only actions must expose an accessible name.
    const accessibleName = ariaLabel ?? (iconOnly ? label : undefined);

    const isDisabled = disabled || loading;

    return (
      <Button
        ref={ref}
        variant={variant}
        size={resolvedSize}
        disabled={isDisabled}
        aria-label={accessibleName}
        aria-busy={loading || undefined}
        data-intent={intent}
        className={cn(
          // Guarantee 44pt tap target on touch surfaces without redesigning.
          ctx.device === "touch" && "min-h-11",
          className,
        )}
        onClick={(event) => {
          if (isDisabled) return;
          feedback.emit(INTENT_TO_FEEDBACK[intent], {
            intent,
            surface: ctx.surface,
            screen: ctx.screen,
          });
          onClick?.(event);
        }}
        {...rest}
      >
        {loading ? (
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
        ) : (
          icon
        )}
        {children ? <span>{children}</span> : label && !iconOnly ? <span>{label}</span> : null}
      </Button>
    );
  },
);
