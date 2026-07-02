import { memo, useEffect, useRef, useState, type ComponentProps } from "react";
import {
  Bell,
  ChevronRight,
  Cloud,
  Command,
  Download,
  FileText,
  Heart,
  Layers,
  Loader2,
  Mail,
  MessageSquare,
  Moon,
  Palette,
  Pause,
  Plus,
  Search,
  Settings as SettingsIcon,
  Share2,
  Sparkles,
  SquareStack,
  Star,
  Sun,
  Type,
  User,
  UserCircle2,
  Wifi,
} from "lucide-react";


import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { UIRoot, UIScope } from "@/lib/ui-context";
import { feedback } from "@/lib/feedback";

/* ═══════════════════════════════════════════════════════════════════════════
   Design System primitives — every visual decision funnels through here
   ═══════════════════════════════════════════════════════════════════════════ */

type TabId = "foundations" | "controls" | "surfaces" | "feedback" | "about";

const TABS: { id: TabId; label: string; icon: typeof Star }[] = [
  { id: "foundations", label: "Design", icon: Palette },
  { id: "controls", label: "Controls", icon: Command },
  { id: "surfaces", label: "Surfaces", icon: SquareStack },
  { id: "feedback", label: "Feedback", icon: Sparkles },
  { id: "about", label: "About", icon: UserCircle2 },
];


/** Section eyebrow above a grouped list. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1.5 ml-4 mt-7 first:mt-4 ios-group-label text-muted-foreground/70">
      {children}
    </p>
  );
}

/** Standard glass surface — all list containers and cards share this material. */
function Surface({
  className,
  strong,
  ...rest
}: ComponentProps<"div"> & { strong?: boolean }) {
  return (
    <div
      className={cn(
        "overflow-hidden",
        strong ? "ds-surface-strong" : "ds-surface",
        className,
      )}
      {...rest}
    />
  );
}

/**
 * Persistently mounted tab panel. Inactive panels are visually hidden but
 * skip layout/paint via `content-visibility: hidden`, and reserve their
 * intrinsic size so scroll position and layout stay stable across switches.
 */
const TabPanel = memo(function TabPanel({
  id,
  active,
  children,
}: {
  id: TabId;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`panel-${id}`}
      aria-labelledby={`tab-${id}`}
      aria-hidden={!active}
      tabIndex={active ? 0 : -1}
      style={{
        contentVisibility: active ? "visible" : "hidden",
        contain: "layout paint style",
        display: active ? "block" : "none",
      }}
    >
      {children}
    </div>
  );
});

/** Icon tile — normalized square container behind a lucide icon. */
function IconTile({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("ds-tile", className)}>{children}</div>;
}

/** Grouped inset list — Settings-style. */
function Group({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-4">
      <Surface>
        <ul className="divide-y ds-divider">{children}</ul>
      </Surface>
      {footer && (
        <p className="ml-4 mr-4 mt-1.5 ios-caption-1 text-muted-foreground/70">
          {footer}
        </p>
      )}
    </div>
  );
}

/** Row — normalized height, tile size, spacing, press feedback. */
function Row({
  icon,
  iconBg = "bg-white/10",
  title,
  detail,
  trailing,
  onClick,
}: {
  icon?: React.ReactNode;
  iconBg?: string;
  title: React.ReactNode;
  detail?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
}) {
  const clickable = !!onClick;
  return (
    <li>
      <div
        role={clickable ? "button" : undefined}
        onClick={onClick}
        className={cn(
          "ds-row",
          clickable && "cursor-pointer transition-colors active:bg-white/[0.06]",
        )}
      >
        {icon && <IconTile className={iconBg}>{icon}</IconTile>}
        <div className="min-w-0 flex-1 py-2.5">
          <div className="truncate ios-subhead">{title}</div>
          {detail && (
            <div className="mt-0.5 truncate ios-caption-1 text-muted-foreground">
              {detail}
            </div>
          )}
        </div>
        {trailing !== undefined && (
          <div className="flex shrink-0 items-center gap-1.5 ios-subhead text-muted-foreground">
            {trailing}
          </div>
        )}
      </div>
    </li>
  );
}

/** Chevron — standardized trailing affordance. */
function Chevron() {
  return <ChevronRight className="h-4 w-4 text-muted-foreground/60" />;
}

/** Full-width action button — shared height, radius, typography. */
function ActionButton({
  className,
  variant,
  ...rest
}: ComponentProps<typeof Button>) {
  return (
    <Button
      size="lg"
      variant={variant}
      className={cn("ds-control w-full ios-button-label", className)}
      {...rest}
    />
  );
}

/** iOS large-title navigation bar that collapses on scroll. */
function IOSNav({
  title,
  subtitle,
  scrollRef,
  trailing,
}: {
  title: string;
  subtitle?: string;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  trailing?: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    let last = false;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const next = el.scrollTop > 44;
        if (next !== last) {
          last = next;
          setCollapsed(next);
        }
      });
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [scrollRef]);

  return (
    <div
      data-elevated={collapsed}
      className="lg-nav sticky top-0 z-30 safe-top"
    >


      <div className="flex h-11 items-center justify-between px-4">
        <span
          className={cn(
            "ios-nav-title transition-opacity duration-200",
            collapsed ? "opacity-100" : "opacity-0",
          )}
        >
          {title}
        </span>
        <div className="flex items-center gap-1.5">{trailing}</div>
      </div>
      <div
        style={{ willChange: "max-height, opacity" }}
        className={cn(
          "overflow-hidden px-4 transition-[max-height,opacity,padding] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
          collapsed ? "max-h-0 opacity-0" : "max-h-40 pb-2 pt-1 opacity-100",
        )}
      >
        <h1 className="ios-large-title">{title}</h1>
        {subtitle && (
          <p className="mt-1 ios-footnote text-muted-foreground">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tab bodies — every surface, row, tile, button comes from primitives above
   ═══════════════════════════════════════════════════════════════════════════ */

const FoundationsTab = memo(function FoundationsTab() {
  const TOKENS = [
    ["background", "Background"],
    ["foreground", "Foreground"],
    ["card", "Card"],
    ["primary", "Primary"],
    ["secondary", "Secondary"],
    ["muted", "Muted"],
    ["accent", "Accent"],
    ["destructive", "Destructive"],
    ["border", "Border"],
    ["ring", "Ring"],
  ] as const;

  const SCALE = [
    ["Large Title", "ios-large-title"],
    ["Title 1", "ios-title-1"],
    ["Title 2", "ios-title-2"],
    ["Title 3", "ios-title-3"],
    ["Headline", "ios-headline"],
    ["Body", "ios-body"],
    ["Callout", "ios-callout"],
    ["Subhead", "ios-subhead"],
    ["Footnote", "ios-footnote text-muted-foreground"],
    ["Caption", "ios-caption-1 text-muted-foreground"],
  ] as const;

  return (
    <>
      <SectionLabel>Type Scale</SectionLabel>
      <Group footer="A native iOS type ramp — Large Title through Caption.">
        {SCALE.map(([label, cls]) => (
          <Row
            key={label}
            title={<span className={cls}>{label}</span>}
            trailing={<span className="ios-caption-1 text-muted-foreground/70">{label}</span>}
          />
        ))}
      </Group>

      <SectionLabel>Semantic Colors</SectionLabel>
      <div className="mx-4 grid grid-cols-2 gap-2.5">
        {TOKENS.map(([name, label]) => (
          <Surface key={name}>
            <div className="h-16 w-full" style={{ background: `var(--${name})` }} />
            <div className="px-3 py-2.5">
              <p className="ios-footnote font-medium">{label}</p>
              <p className="mt-0.5 ios-caption-2 text-muted-foreground">--{name}</p>
            </div>
          </Surface>
        ))}
      </div>

      <SectionLabel>Materials</SectionLabel>
      <div className="mx-4 space-y-3">
        <Surface strong className="p-4">
          <p className="ios-subhead font-medium">Glass — Thick</p>
          <p className="mt-1 ios-footnote text-muted-foreground">
            Blur 40 · Saturate 180% · Highlight edge
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="ios-subhead font-medium">Glass — Regular</p>
          <p className="mt-1 ios-footnote text-muted-foreground">
            Blur 24 · Saturate 160%
          </p>
        </Surface>
      </div>
    </>
  );
})

const ControlsTab = memo(function ControlsTab() {
  const [text, setText] = useState("");
  const [notify, setNotify] = useState(true);
  const [airdrop, setAirdrop] = useState(false);
  const [radio, setRadio] = useState("standard");
  const [slider, setSlider] = useState([62]);
  const [check, setCheck] = useState(true);

  return (
    <>
      <SectionLabel>Buttons</SectionLabel>
      <div className="mx-4 space-y-2.5">
        <ActionButton>
          <Plus /> Primary Action
        </ActionButton>
        <ActionButton variant="secondary">Secondary</ActionButton>
        <div className="flex gap-2.5">
          <ActionButton variant="outline" className="flex-1">
            Outline
          </ActionButton>
          <ActionButton variant="ghost" className="flex-1">
            Ghost
          </ActionButton>
        </div>
        <ActionButton variant="destructive">Destructive</ActionButton>
      </div>

      <SectionLabel>Text Input</SectionLabel>
      <Group>
        <Row
          title={
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Name"
              className="h-8 border-0 bg-transparent px-0 ios-subhead shadow-none focus-visible:ring-0"
            />
          }
        />
        <Row
          title={
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search"
                className="h-8 border-0 bg-transparent px-0 ios-subhead shadow-none focus-visible:ring-0"
              />
            </div>
          }
        />
        <Row
          title={
            <Select>
              <SelectTrigger className="h-8 w-full border-0 bg-transparent p-0 ios-subhead shadow-none focus:ring-0">
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="us">United States</SelectItem>
                <SelectItem value="uk">United Kingdom</SelectItem>
                <SelectItem value="jp">Japan</SelectItem>
              </SelectContent>
            </Select>
          }
        />
      </Group>

      <SectionLabel>Toggles</SectionLabel>
      <Group footer="Switches use the native iOS on/off metaphor.">
        <Row
          icon={<Bell className="h-4 w-4" />}
          iconBg="tint-red"
          title="Notifications"
          trailing={<Switch checked={notify} onCheckedChange={setNotify} />}
        />
        <Row
          icon={<Wifi className="h-4 w-4" />}
          iconBg="tint-blue"
          title="AirDrop"
          detail={airdrop ? "Everyone for 10 minutes" : "Receiving Off"}
          trailing={<Switch checked={airdrop} onCheckedChange={setAirdrop} />}
        />
        <Row
          icon={<Moon className="h-4 w-4" />}
          iconBg="tint-indigo"
          title="Dark Appearance"
          trailing={<Switch defaultChecked />}
        />
      </Group>


      <SectionLabel>Selection</SectionLabel>
      <Group>
        {[
          ["standard", "Standard"],
          ["compact", "Compact"],
          ["comfortable", "Comfortable"],
        ].map(([value, label]) => (
          <Row
            key={value}
            title={label}
            onClick={() => setRadio(value)}
            trailing={radio === value ? <Check /> : null}
          />
        ))}
      </Group>

      <SectionLabel>Slider</SectionLabel>
      <Group>
        <li className="px-4 py-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="ios-subhead">Brightness</span>
            <span className="ios-footnote ios-tabular text-muted-foreground">{slider[0]}%</span>
          </div>
          <div className="flex items-center gap-3">
            <Sun className="h-4 w-4 text-muted-foreground" />
            <Slider value={slider} onValueChange={setSlider} max={100} step={1} />
            <Sun className="h-5 w-5 text-muted-foreground" />
          </div>
        </li>
      </Group>

      <SectionLabel>Checkbox & Radio (Form)</SectionLabel>
      <Group>
        <li className="flex items-center gap-3 px-4 py-3.5">
          <Checkbox
            id="terms"
            checked={check}
            onCheckedChange={(v) => setCheck(!!v)}
          />
          <Label htmlFor="terms" className="ios-subhead">
            I accept the terms
          </Label>
        </li>
        <li className="px-4 py-3.5">
          <RadioGroup defaultValue="a" className="space-y-2.5">
            {[
              ["a", "Standard"],
              ["b", "Priority"],
              ["c", "Express"],
            ].map(([v, l]) => (
              <div key={v} className="flex items-center gap-2.5">
                <RadioGroupItem value={v} id={`r-${v}`} />
                <Label htmlFor={`r-${v}`} className="ios-subhead">
                  {l}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </li>
      </Group>

      <SectionLabel>Textarea</SectionLabel>
      <div className="mx-4">
        <Textarea
          placeholder="Say something…"
          rows={4}
          className="ds-surface resize-none p-3 ios-subhead"
        />
      </div>
    </>
  );
})

function Check() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-primary" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

const SurfacesTab = memo(function SurfacesTab() {
  return (
    <>
      <SectionLabel>Featured</SectionLabel>
      <div className="mx-4">
        <Surface strong className="p-5">
          <p className="ios-eyebrow text-muted-foreground">
            Today · Editor's Pick
          </p>
          <h3 className="mt-1 ios-title-2">A quieter interface</h3>
          <p className="mt-2 ios-subhead text-muted-foreground">
            Materials, motion, and rhythm — tuned to fade into the background so
            content leads.
          </p>
          <div className="mt-4 flex items-center gap-2">
            <Button size="sm" className="h-9 rounded-full px-4 ios-footnote font-semibold">
              Get
            </Button>
            <Button size="sm" variant="ghost" className="h-9 rounded-full px-3 ios-footnote">
              Learn more
            </Button>
          </div>
        </Surface>
      </div>

      <SectionLabel>Cards</SectionLabel>
      <div className="mx-4 grid grid-cols-2 gap-2.5">
        {[
          { icon: Layers, tint: "from-orange-400/80 to-pink-500/80", label: "Layers", detail: "12 items" },
          { icon: Cloud, tint: "from-sky-400/80 to-blue-600/80", label: "iCloud", detail: "In sync" },
          { icon: Heart, tint: "from-rose-400/80 to-red-600/80", label: "Favorites", detail: "48 saved" },
          { icon: Star, tint: "from-amber-300/80 to-yellow-500/80", label: "Featured", detail: "New" },
        ].map(({ icon: Icon, tint, label, detail }) => (
          <Surface key={label} className="p-3.5">
            <div className={cn("grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br shadow-sm", tint)}>
              <Icon className="h-4 w-4 text-white" />
            </div>
            <p className="mt-3 ios-subhead font-semibold">{label}</p>
            <p className="mt-0.5 ios-caption-1 text-muted-foreground">{detail}</p>
          </Surface>
        ))}
      </div>

      <SectionLabel>People</SectionLabel>
      <Group>
        {[
          ["Alex Chen", "Design"],
          ["Priya Sharma", "Engineering"],
          ["Jordan Rivera", "Product"],
        ].map(([name, role]) => (
          <Row
            key={name}
            icon={
              <Avatar className="h-7 w-7">
                <AvatarFallback className="ios-caption-2">
                  {(name as string).split(" ").map((n) => n[0]).join("")}
                </AvatarFallback>
              </Avatar>
            }
            iconBg="bg-transparent"
            title={name}
            detail={role}
            trailing={<Chevron />}
            onClick={() => {}}
          />
        ))}
      </Group>

      <SectionLabel>Now Playing</SectionLabel>
      <div className="mx-4">
        <Surface>
          <div className="flex items-center gap-3 p-3.5">
            <div className="h-14 w-14 shrink-0 rounded-xl bg-gradient-to-br from-fuchsia-500 via-rose-500 to-orange-500 shadow-lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate ios-subhead font-semibold">Ambient Study</p>
              <p className="truncate ios-footnote ios-tabular text-muted-foreground">Focus · 2:37 / 4:12</p>
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Pause"
              className="h-11 w-11 rounded-full hit-44"
            >
              <Pause className="h-5 w-5 fill-current" strokeWidth={0} />
            </Button>
          </div>
          <div className="h-[3px] w-full bg-white/[0.06]">
            <div className="h-full bg-white/70" style={{ width: "62%" }} />
          </div>
        </Surface>
      </div>
    </>
  );
})


const FeedbackTab = memo(function FeedbackTab() {
  const [progress, setProgress] = useState(48);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setProgress((p) => (p >= 100 ? 0 : p + 4)), 350);
    return () => clearInterval(t);
  }, []);

  const CountBadge = ({ n }: { n: number }) => (
    <span
      className="grid h-[18px] place-items-center rounded-full px-1.5 ios-caption-2 font-semibold text-white ios-tabular"
      style={{ minWidth: 18, background: "var(--ios-red)" }}
    >
      {n}
    </span>
  );


  return (
    <>
      <SectionLabel>Alerts</SectionLabel>
      <div className="mx-4 space-y-2.5">
        <Alert className="ds-surface">
          <Bell className="h-4 w-4" />
          <AlertTitle className="ios-subhead">Backup complete</AlertTitle>
          <AlertDescription className="ios-footnote">
            Your library was backed up moments ago.
          </AlertDescription>
        </Alert>
      </div>

      <SectionLabel>Badges</SectionLabel>
      <Group>
        <Row
          icon={<Mail className="h-4 w-4" />}
          iconBg="tint-blue"
          title="Mail"
          trailing={<CountBadge n={3} />}
        />
        <Row
          icon={<Bell className="h-4 w-4" />}
          iconBg="tint-red"
          title="Notifications"
          trailing={<CountBadge n={12} />}
        />
        <Row
          icon={<Cloud className="h-4 w-4" />}
          iconBg="tint-cyan"
          title="iCloud"
          trailing={<Badge variant="secondary" className="rounded-full">Synced</Badge>}
        />
      </Group>

      <SectionLabel>Progress</SectionLabel>
      <Group>
        <li className="px-4 py-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="ios-subhead">Downloading</span>
            <span className="ios-footnote ios-tabular text-muted-foreground">{progress}%</span>
          </div>
          <Progress value={progress} className="h-1.5 bg-white/10" />
        </li>
        <li className="px-4 py-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-11 w-11 rounded-xl" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        </li>
      </Group>

      <SectionLabel>Actions</SectionLabel>
      <div className="mx-4 space-y-2.5">
        <ActionButton
          onClick={() => {
            setLoading(true);
            setTimeout(() => {
              setLoading(false);
              toast.success("Saved", { description: "Your changes are live." });
            }, 1200);
          }}
        >
          {loading ? <Loader2 className="animate-spin" /> : "Save changes"}
        </ActionButton>

        <Dialog>
          <DialogTrigger asChild>
            <ActionButton variant="secondary">Open dialog</ActionButton>
          </DialogTrigger>
          <DialogContent className="max-w-[92vw]">
            <DialogHeader>
              <DialogTitle>Delete photo?</DialogTitle>
              <DialogDescription>
                This photo will be deleted from iCloud on all your devices.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:justify-stretch">
              <Button variant="outline" className="flex-1 rounded-xl">
                Cancel
              </Button>
              <Button variant="destructive" className="flex-1 rounded-xl">
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Sheet>
          <SheetTrigger asChild>
            <ActionButton variant="outline">Present sheet</ActionButton>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-3xl">
            <SheetHeader>
              <SheetTitle>Share</SheetTitle>
              <SheetDescription>
                Choose where to send this item.
              </SheetDescription>
            </SheetHeader>
            <div className="mt-4 grid grid-cols-4 gap-3">
              {[
                { label: "AirDrop", Icon: Share2 },
                { label: "Messages", Icon: MessageSquare },
                { label: "Mail", Icon: Mail },
                { label: "Notes", Icon: FileText },
              ].map(({ label, Icon }) => (
                <button
                  key={label}
                  className="flex flex-col items-center gap-1.5 rounded-2xl p-1 transition-opacity active:opacity-70"
                >
                  <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10">
                    <Icon className="h-6 w-6" strokeWidth={1.75} />
                  </div>
                  <span className="ios-caption-2">{label}</span>
                </button>
              ))}
            </div>

          </SheetContent>
        </Sheet>
      </div>

      <SectionLabel>Empty State</SectionLabel>
      <div className="mx-4">
        <Surface className="px-6 py-10 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-white/[0.06]">
            <Mail className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="mt-3 ios-subhead font-medium">No messages</p>
          <p className="mt-1 ios-footnote text-muted-foreground">
            New messages will appear here.
          </p>
        </Surface>
      </div>
    </>
  );
})

const AboutTab = memo(function AboutTab() {
  return (
    <>
      <div className="mx-4 mt-2">
        <Surface className="flex flex-col items-center px-6 py-8">
          <div className="grid h-20 w-20 place-items-center rounded-[22px] bg-gradient-to-br from-white/95 to-white/40 shadow-lg ring-1 ring-white/60">
            <Star className="h-9 w-9 text-black" fill="currentColor" strokeWidth={0} />
          </div>
          <p className="mt-4 ios-title-3">UI Foundation</p>
          <p className="ios-footnote text-muted-foreground">Version 1.0 · Native design system</p>
        </Surface>
      </div>


      <SectionLabel>Account</SectionLabel>
      <Group>
        <Row
          icon={<User className="h-4 w-4" />}
          iconBg="bg-white/15 !shadow-none"
          title="Signed in"
          detail="hello@example.com"
          trailing={<Chevron />}
          onClick={() => {}}
        />
        <Row
          icon={<SettingsIcon className="h-4 w-4" />}
          iconBg="tint-gray"
          title="Preferences"
          trailing={<Chevron />}
          onClick={() => {}}
        />
      </Group>

      <SectionLabel>Resources</SectionLabel>
      <Group>
        <Row
          icon={<Type className="h-4 w-4" />}
          iconBg="tint-purple"
          title="Typography guide"
          trailing={<Chevron />}
          onClick={() => {}}
        />
        <Row
          icon={<Palette className="h-4 w-4" />}
          iconBg="tint-pink"
          title="Color tokens"
          trailing={<Chevron />}
          onClick={() => {}}
        />
        <Row
          icon={<Download className="h-4 w-4" />}
          iconBg="tint-green"
          title="Get starter"
          trailing={<Chevron />}
          onClick={() => {}}
        />
      </Group>

      <p className="mt-6 px-6 text-center ios-caption-1 text-muted-foreground/70">
        Designed to feel like a native iPhone app.
      </p>
    </>
  );
})

/* ═══════════════════════════════════════════════════════════════════════════
   Root — iPhone canvas + tab bar
   ═══════════════════════════════════════════════════════════════════════════ */

export function UIFoundation() {
  const [tab, setTab] = useState<TabId>("foundations");
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [kbInset, setKbInset] = useState(0);
  const [deviceMode, setDeviceMode] = useState(false);

  // Adaptive keyboard inset (visualViewport) — reposition tab bar above IME.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKbInset(inset);
    };
    onResize();
    vv.addEventListener("resize", onResize);
    vv.addEventListener("scroll", onResize);
    return () => {
      vv.removeEventListener("resize", onResize);
      vv.removeEventListener("scroll", onResize);
    };
  }, []);

  // Adaptive device presentation — inset the phone frame on wide viewports,
  // fill the screen on true mobile widths. Uses matchMedia so it reacts live.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px) and (min-height: 720px)");
    const apply = () => setDeviceMode(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // Restore scroll position per-tab so navigation preserves spatial memory.
  const scrollMemory = useRef<Record<TabId, number>>({
    foundations: 0, controls: 0, surfaces: 0, feedback: 0, about: 0,
  });
  const prevTab = useRef<TabId>(tab);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    scrollMemory.current[prevTab.current] = el.scrollTop;
    el.scrollTop = scrollMemory.current[tab] ?? 0;
    prevTab.current = tab;
  }, [tab]);

  const meta = {
    foundations: { title: "Design", subtitle: "Typography, color, and materials." },
    controls: { title: "Controls", subtitle: "Buttons, inputs, and pickers." },
    surfaces: { title: "Surfaces", subtitle: "Cards, lists, and rich content." },
    feedback: { title: "Feedback", subtitle: "Alerts, progress, and overlays." },
    about: { title: "About", subtitle: "About this design system." },
  }[tab];

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-dvh w-full">
        <a href="#main-content" className="skip-link">Skip to content</a>
        <div
          ref={frameRef}
          className={cn(
            "relative mx-auto flex w-full max-w-[430px] flex-col overflow-hidden",
            "h-[100dvh]",
            deviceMode &&
              "my-6 h-[min(100dvh-3rem,860px)] rounded-[44px] border border-white/10 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]",
          )}
        >
          <UIRoot screen={tab} frameRef={frameRef} scrollRef={scrollRef}>
            <main
              id="main-content"
              ref={scrollRef}
              className="flex-1 overflow-y-auto overscroll-contain scroll-smooth"
              style={{
                paddingBottom: `calc(env(safe-area-inset-bottom) + 88px + ${kbInset}px)`,
              }}
            >
              <UIScope surface="nav" emphasis="secondary">
                <IOSNav
                  title={meta.title}
                  subtitle={meta.subtitle}
                  scrollRef={scrollRef}
                  trailing={
                    <button
                      className="hit-44 grid h-8 w-8 place-items-center rounded-full bg-white/10 text-foreground/85 transition-colors active:bg-white/15"
                      aria-label="Search"
                    >
                      <Search className="h-4 w-4" strokeWidth={2} />
                    </button>
                  }
                />
              </UIScope>

              <UIScope surface="root" emphasis="primary">
                <div className="ios-tab-enter">
                  <TabPanel id="foundations" active={tab === "foundations"}><FoundationsTab /></TabPanel>
                  <TabPanel id="controls" active={tab === "controls"}><ControlsTab /></TabPanel>
                  <TabPanel id="surfaces" active={tab === "surfaces"}><SurfacesTab /></TabPanel>
                  <TabPanel id="feedback" active={tab === "feedback"}><FeedbackTab /></TabPanel>
                  <TabPanel id="about" active={tab === "about"}><AboutTab /></TabPanel>
                </div>
              </UIScope>
            </main>

            <UIScope surface="toolbar" emphasis="secondary">
              <nav
                aria-label="Primary"
                data-elevated="true"
                className="lg-nav pointer-events-auto absolute inset-x-0 z-40 safe-bottom transition-[bottom] duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
                style={{ bottom: kbInset }}
              >
                <ul
                  role="tablist"
                  aria-label="Sections"
                  className="grid grid-cols-5 px-1 pb-1 pt-1.5"
                  onKeyDown={(e) => {
                    const idx = TABS.findIndex((t) => t.id === tab);
                    if (idx < 0) return;
                    let next = idx;
                    if (e.key === "ArrowRight") next = (idx + 1) % TABS.length;
                    else if (e.key === "ArrowLeft") next = (idx - 1 + TABS.length) % TABS.length;
                    else if (e.key === "Home") next = 0;
                    else if (e.key === "End") next = TABS.length - 1;
                    else return;
                    e.preventDefault();
                    const nid = TABS[next].id;
                    setTab(nid);
                    requestAnimationFrame(() => {
                      document.getElementById(`tab-${nid}`)?.focus();
                    });
                  }}
                >
                  {TABS.map(({ id, label, icon: Icon }) => {
                    const active = tab === id;
                    return (
                      <li key={id} role="presentation">
                        <button
                          id={`tab-${id}`}
                          role="tab"
                          type="button"
                          aria-selected={active}
                          aria-controls={`panel-${id}`}
                          tabIndex={active ? 0 : -1}
                          onClick={() => {
                            if (tab !== id) {
                              feedback.emit("navigate", { to: id });
                            }
                            setTab(id);
                          }}
                          className={cn(
                            "flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                            active ? "text-primary" : "text-muted-foreground/80",
                          )}
                        >
                          <Icon
                            aria-hidden="true"
                            focusable="false"
                            className={cn("h-[22px] w-[22px]", active ? "opacity-100" : "opacity-90")}
                            strokeWidth={active ? 2.2 : 1.8}
                          />
                          <span className="ios-tab-label">{label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div aria-hidden="true" className="mx-auto mb-1 h-[5px] w-[134px] rounded-full bg-white/60" />
              </nav>
            </UIScope>
          </UIRoot>
        </div>

        <Toaster position="top-center" />
      </div>
    </TooltipProvider>
  );
}
