import { Check } from "lucide-react";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

const NoticeContext = createContext<(message: string) => void>(() => {});
export const useAdminNotice = () => useContext(NoticeContext);

export function AdminNoticeProvider({
  children,
  notice,
}: {
  children: ReactNode;
  notice?: { id: string; message: string } | null;
}) {
  const sequence = useRef(0);
  const [current, setCurrent] = useState<{
    id: number;
    message: string;
    leaving: boolean;
  } | null>(null);
  const show = useCallback(
    (message: string) =>
      setCurrent({ id: ++sequence.current, message, leaving: false }),
    [],
  );
  const dismiss = useCallback(
    () =>
      setCurrent((value) =>
        value && !value.leaving ? { ...value, leaving: true } : value,
      ),
    [],
  );
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (notice && notice.id !== seen.current) {
      seen.current = notice.id;
      show(notice.message);
    }
  }, [notice, show]);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(
      () => {
        setCurrent((value) =>
          value?.id !== current.id
            ? value
            : value.leaving
              ? null
              : { ...value, leaving: true },
        );
      },
      current.leaving ? 300 : 3520,
    );
    return () => clearTimeout(timer);
  }, [current]);
  return (
    <NoticeContext.Provider value={show}>
      {children}
      <div
        className="sch-toast-region"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {current && (
          <button
            key={current.id}
            type="button"
            className={"sch-toast" + (current.leaving ? " leaving" : "")}
            onClick={dismiss}
            aria-label={current.message + " · 닫기"}
          >
            <Check className="ic sm" aria-hidden="true" />
            <span>{current.message}</span>
          </button>
        )}
      </div>
    </NoticeContext.Provider>
  );
}
