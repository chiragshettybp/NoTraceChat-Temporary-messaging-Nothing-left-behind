import { createFileRoute, Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/onlyadmin/settings")({
  head: () => ({ meta: [{ title: "Admin — Settings" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Settings</h1><p className="text-sm text-muted-foreground">System settings are managed from the System page; rate thresholds have their own section.</p></div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Platform settings</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Maintenance mode, dashboard durations, cleanup cadence, and allowed file types.</p><Button asChild><Link to="/onlyadmin/system">Open System</Link></Button></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Rate limits</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Requests, uploads, messages, cooldowns, and temporary ban thresholds.</p><Button asChild variant="outline"><Link to="/onlyadmin/rate-limits">Open Rate Limits</Link></Button></CardContent></Card>
      </div>
    </div>
  );
}