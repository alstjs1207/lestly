import { Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

/** Dark top toast from the canvas (`.toast`): "2명 추가했어요 · …". */
export function useScheduleToast(ms = 3200) {
  const [message, setMessage] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), ms);
    return () => clearTimeout(t);
  }, [message, tick, ms]);
  const show = useCallback((text: string) => {
    setMessage(text);
    setTick((n) => n + 1);
  }, []);
  return { message, show };
}

export function ScheduleToast({ message }: { message: string }) {
  return (
    <div className="sch-toast-region" role="status" aria-live="polite">
      {message && (
        <div className="sch-toast">
          <Check className="ic sm" aria-hidden="true" />
          {message}
        </div>
      )}
    </div>
  );
}
