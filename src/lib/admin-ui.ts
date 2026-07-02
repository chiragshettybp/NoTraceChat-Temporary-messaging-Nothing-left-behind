const ROLE_LABELS: Record<string, string> = {
  readonly: "Readonly",
  support: "Support",
  moderator: "Moderator",
  super_admin: "Super admin",
};

export function adminRequiredRole(result: unknown): string | undefined {
  if (!result || typeof result !== "object" || !("requiredRole" in result)) return undefined;
  const role = (result as { requiredRole?: unknown }).requiredRole;
  return typeof role === "string" ? role : undefined;
}

export function adminErrorMessage(error: unknown, requiredRole?: string): string {
  if (error === "FORBIDDEN") {
    const role = requiredRole ? (ROLE_LABELS[requiredRole] ?? requiredRole) : "a higher";
    return `Access denied. ${role} role required.`;
  }
  if (error === "UNAUTHORIZED") return "Admin session expired. Please sign in again.";
  if (typeof error === "string" && error.startsWith("CSRF_REJECTED")) {
    return "Security check failed. Refresh the page and try again.";
  }
  if (typeof error === "string" && error.length > 0) return error;
  return "Request failed. Please try again.";
}