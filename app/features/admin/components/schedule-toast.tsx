import { Check } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const NoticeContext = createContext<(message: string) => void>(() => {});
export const useAdminNotice = () => useContext(NoticeContext);

export function AdminNoticeProvider({ children, notice }: {
  children: ReactNode;
  notice?: { id: string; message: string } | null;
}) {
  const [current, setCurrent] = useState<{ message: string } | null>(null);
  const show = useCallback((message: string) => setCurrent({ message }), []);
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (notice && notice.id !== seen.current) {
      seen.current = notice.id;
      show(notice.message);
    }
  }, [notice, show]);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), 3200);
    return () => clearTimeout(timer);
  }, [current]);
  return (
    <NoticeContext.Provider value={show}>
      {children}
      <div className="sch-toast-region" role="status" aria-live="polite" aria-atomic="true">
        {current && (
          <button type="button" className="sch-toast" onClick={() => setCurrent(null)}
            aria-label={current.message + " · 닫기"}>
            <Check className="ic sm" aria-hidden="true" />
            <span>{current.message}</span>
          </button>
        )}
      </div>
    </NoticeContext.Provider>
  );
}
