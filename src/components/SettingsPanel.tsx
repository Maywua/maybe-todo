import { PAGE_SIZE_OPTIONS, type Settings } from "../lib/settings";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onToast: (message: string) => void;
}

export default function SettingsPanel({
  settings,
  onChange,
  onToast,
}: Props) {
  const choosePageSize = (pageSize: number) => {
    if (pageSize === settings.pageSize) return;
    onChange({ ...settings, pageSize });
    onToast(`每页便签数已设为 ${pageSize} 条`);
  };

  return (
    <div className="px-5 py-5">
      <div className="flex flex-col gap-3">
        <section className="rounded-2xl border border-line bg-card/65 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-[14px] font-medium">每页便签数</h2>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                决定首页和回收站每次加载的数量，滚动到底部会继续加载。
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="每页便签数"
              className="flex shrink-0 gap-1.5"
            >
              {PAGE_SIZE_OPTIONS.map((size) => {
                const active = size === settings.pageSize;
                return (
                  <button
                    key={size}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => choosePageSize(size)}
                    className={`cursor-pointer rounded-xl border px-3 py-1.5 text-[12.5px] transition ${
                      active
                        ? "bg-(--theme-dark) text-paper"
                        : "border-line bg-paper text-ink/70 hover:text-ink"
                    }`}
                  >
                    {size} 条
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
