import logo from "@/assets/logo.png";

export function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <img
      src={logo}
      alt="NoTraceChat logo"
      className={`${className} object-contain select-none`}
      draggable={false}
    />
  );
}
