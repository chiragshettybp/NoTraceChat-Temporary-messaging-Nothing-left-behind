/** Return to the same dashboard's entry page without keeping a closed chat in history. */
export function closedChatDestination(dashboardId: string) {
  return {
    to: "/c/$dashboardId" as const,
    params: { dashboardId },
    replace: true,
  };
}