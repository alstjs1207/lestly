import { type CSSProperties, useEffect, useRef, useState } from "react";

const CARD_WIDTH = 160;
const CARD_HEIGHT = 156;
const CARD_GAP = 12;
const DAY_HEIGHT = 96;
const GRID_SCALE = 1.18;
const GRID_TILT = 8;
const initialLayout = { columns: 4, rows: 4, height: 640 };

const columns = [
  [
    "월",
    ["필라테스", "07:00", "기구 필라테스 그룹", "5/6 · 1자리", 83, "pil"],
    ["PT", "12:30", "1:1 PT", "1/1 · 마감", 100, "pt"],
    ["플라워", "19:30", "꽃다발 원데이", "8/12 · 4자리", 67, "flo"],
    ["요가", "21:00", "빈야사 요가", "9/15 · 6자리", 60, "yog"],
  ],
  [
    "화",
    ["필라테스", "10:00", "기구 필라테스 그룹", "8/8 · 마감", 100, "pil"],
    ["베이킹", "14:00", "휘낭시에 원데이", "6/8 · 진행 중", 75, "bak"],
    ["보컬", "20:00", "보컬 2:1 레슨", "1/2 · 1자리", 50, "voc"],
    ["도자기", "11:00", "물레 체험 원데이", "4/6 · 2자리", 67, "cer"],
  ],
  [
    "수",
    ["PT", "06:30", "1:1 PT", "0/1 · 1자리", 0, "pt"],
    ["미술", "15:00", "수채화 정규반", "7/10 · 3자리", 70, "art"],
    ["플라워", "19:00", "센터피스 원데이", "10/10 · 마감", 100, "flo"],
    ["필라테스", "20:00", "기구 필라테스 그룹", "3/6 · 3자리", 50, "pil"],
  ],
  [
    "목",
    ["요가", "07:00", "모닝 하타 요가", "10/15 · 5자리", 67, "yog"],
    ["PT", "18:00", "2:1 그룹 PT", "2/2 · 마감", 100, "pt"],
    ["베이킹", "11:00", "쿠키 원데이", "5/10 · 5자리", 50, "bak"],
    ["도자기", "19:30", "도자기 정규반", "4/8 · 4자리", 50, "cer"],
  ],
] as const;

export function LoginBrand() {
  const background = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState(initialLayout);

  useEffect(() => {
    const element = background.current;
    if (!element) return;

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) {
        setLayout(initialLayout);
        return;
      }

      // Cover the inverse-rotated viewport, including the off-screen headers.
      const radians = (GRID_TILT * Math.PI) / 180;
      const gridWidth =
        (width * Math.cos(radians) + height * Math.sin(radians)) / GRID_SCALE;
      const gridHeight =
        Math.ceil(
          (height * Math.cos(radians) + width * Math.sin(radians)) / GRID_SCALE,
        ) +
        DAY_HEIGHT * 2;
      const next = {
        columns: Math.ceil((gridWidth + CARD_GAP) / (CARD_WIDTH + CARD_GAP)),
        rows: Math.max(
          4,
          Math.ceil(
            (gridHeight - DAY_HEIGHT) / ((CARD_HEIGHT + CARD_GAP) * 4),
          ) * 4,
        ),
        height: gridHeight,
      };
      setLayout((current) =>
        current.columns === next.columns &&
        current.rows === next.rows &&
        current.height === next.height
          ? current
          : next,
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <aside className="login-brand">
      <div className="login-columns" ref={background} aria-hidden="true">
        <div
          className="login-grid"
          style={
            {
              "--login-columns": layout.columns,
              "--login-card-width": `${CARD_WIDTH}px`,
              "--login-card-height": `${CARD_HEIGHT}px`,
              "--login-card-gap": `${CARD_GAP}px`,
              "--login-day-height": `${DAY_HEIGHT}px`,
              "--login-grid-height": `${layout.height}px`,
              "--login-grid-scale": GRID_SCALE,
              "--login-grid-tilt": `${-GRID_TILT}deg`,
            } as CSSProperties
          }
        >
          {Array.from({ length: layout.columns }, (_, col) => {
            const [day, ...cards] = columns[col % columns.length];
            return (
              <div className="login-column" key={col}>
                <div className="login-day">{day}</div>
                <div
                  className="login-track"
                  style={
                    {
                      "--duration": `${([26, 32, 22, 30][col % columns.length] * layout.rows) / 4}s`,
                    } as CSSProperties
                  }
                >
                  {[0, 1].map((copy) => (
                    <div className="login-card-group" key={copy}>
                      {Array.from({ length: layout.rows }, (_, row) => {
                        const [tag, time, title, count, percent, color] =
                          cards[row % cards.length];
                        return (
                          <div
                            className={`login-sample-card ${percent === 100 ? "full" : ""} ${count.includes("진행 중") ? "live" : ""}`}
                            key={row}
                          >
                            <span className={`login-tag tag-${color}`}>
                              <i />
                              {tag}
                            </span>
                            <small>{time}</small>
                            <b>{title}</b>
                            <small>{count}</small>
                            <div className="login-meter">
                              <i style={{ width: `${percent}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="login-brand-copy">
        <div className="login-word">
          <img src="/favicon.svg" alt="" />
          Lestly
        </div>
        <h2>
          수강생 관리부터 일정까지
          <br />한 곳에서.
        </h2>
        <p>더 쉽고 효율적인 일정 관리를 경험하세요.</p>
      </div>
    </aside>
  );
}

export function LoginMessageHeader({
  organization,
  onForget,
  subtitle,
}: {
  organization: string;
  onForget?: () => void;
  subtitle?: string;
}) {
  return (
    <header className="login-message-header">
      <img src="/favicon.svg" alt="" />
      <div>
        <b>{organization}</b>
        <small>{subtitle ?? (onForget ? "최근 이용한 곳" : "수업 초대")}</small>
      </div>
      {onForget && (
        <button type="button" onClick={onForget}>
          다른 곳이에요?
        </button>
      )}
    </header>
  );
}

export function LoginThreads({
  returning,
  studentName,
}: {
  returning?: boolean;
  studentName?: string;
}) {
  return (
    <div className="login-threads">
      <span>{returning ? "다시 방문" : "오늘"}</span>
      {returning ? (
        <>
          <p>다시 오셨네요! 👋</p>
          <p>로그인하면 예약한 수업과 출결을 바로 볼 수 있어요.</p>
        </>
      ) : (
        <>
          <p>{studentName}님, 안녕하세요!</p>
          <p>이제 수업 예약과 출결을 휴대폰에서 바로 확인할 수 있어요.</p>
          <p>아래 버튼으로 연결해 주세요 🙂</p>
        </>
      )}
    </div>
  );
}
