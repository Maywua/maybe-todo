import menu from "./menu.svg?raw";
import plus from "./plus.svg?raw";
import close from "./close.svg?raw";
import lock from "./lock.svg?raw";
import arrowLeft from "./arrow-left.svg?raw";
import filter from "./filter.svg?raw";
import check from "./check.svg?raw";
import minimize from "./minimize.svg?raw";
import maximize from "./maximize.svg?raw";
import restore from "./restore.svg?raw";
import home from "./home.svg?raw";
import settings from "./settings.svg?raw";
import trash from "./trash.svg?raw";
import info from "./info.svg?raw";
import note from "./note.svg?raw";
import todo from "./todo.svg?raw";
import snippet from "./snippet.svg?raw";
import appearance from "./appearance.svg?raw";
import power from "./power.svg?raw";

const ICONS = {
  menu,
  plus,
  close,
  lock,
  "arrow-left": arrowLeft,
  filter,
  check,
  minimize,
  maximize,
  restore,
  home,
  settings,
  trash,
  info,
  note,
  todo,
  snippet,
  appearance,
  power,
} as const;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  className?: string;
}

export default function Icon({ name, className = "size-4" }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={`app-icon ${className}`}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
