export default function AboutPanel() {
  return (
    <div className="px-6 py-8">
      <div className="flex items-center gap-4">
        <div>
          <h2 className="text-[18px] font-semibold tracking-tight">
            Maybe Todo
          </h2>
          <p className="mt-1 text-[12.5px] text-muted">
            一个有自己情绪的代办~
          </p>
        </div>
      </div>

      <div className="mt-12 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4 border-b border-line/70 pb-3">
          <span className="text-[12.5px] text-ink/70">版本</span>
          <span className="text-[12.5px] text-muted">v0.1.0</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-line/70 pb-3">
          <span className="text-[12.5px] text-ink/70">数据</span>
          <span className="text-[12.5px] text-muted">仅本地</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[12.5px] text-ink/70">网络同步</span>
          <span className="text-[12.5px] text-muted">未开启</span>
        </div>
      </div>
    </div>
  );
}
