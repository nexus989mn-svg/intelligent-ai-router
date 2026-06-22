import logo from "@/assets/nexus-icon.png";

interface LogoProps {
  size?: number;
  showText?: boolean;
}

export function Logo({ size = 32, showText = true }: LogoProps) {
  return (
    <div className="flex items-center gap-2">
      <img
        src={logo}
        alt="Nexus IA"
        width={size}
        height={size}
        loading="lazy"
        style={{ width: size, height: size }}
      />
      {showText ? (
        <span className="font-display text-lg font-semibold tracking-tight">
          Nexus<span className="text-primary"> IA</span>
        </span>
      ) : null}
    </div>
  );
}
