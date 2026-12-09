import Icon, { type IconName } from "../assets/icons/Icon";

interface IconProps {
  className?: string;
}

function createIcon(name: IconName, defaultClass: string) {
  return function AppIcon({ className = defaultClass }: IconProps) {
    return <Icon name={name} className={className} />;
  };
}

export const MenuIcon = createIcon("menu", "size-5");
export const PlusIcon = createIcon("plus", "size-5");
export const CloseIcon = createIcon("close", "size-4");
export const LockIcon = createIcon("lock", "size-4");
export const ArrowLeftIcon = createIcon("arrow-left", "size-5");
export const FilterIcon = createIcon("filter", "size-4");
export const CheckIcon = createIcon("check", "size-4");
export const MinimizeIcon = createIcon("minimize", "size-4");
export const MaximizeIcon = createIcon("maximize", "size-4");
export const RestoreIcon = createIcon("restore", "size-4");
export const HomeIcon = createIcon("home", "size-4");
export const SettingsIcon = createIcon("settings", "size-4");
export const TrashIcon = createIcon("trash", "size-4");
export const InfoIcon = createIcon("info", "size-4");
export const NoteIcon = createIcon("note", "size-4");
export const TodoIcon = createIcon("todo", "size-4");
export const SnippetIcon = createIcon("snippet", "size-4");
export const AppearanceIcon = createIcon("appearance", "size-4");
export const PowerIcon = createIcon("power", "size-4");
