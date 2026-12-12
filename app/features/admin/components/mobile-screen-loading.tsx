import { Plus, Search } from "lucide-react";
import { Link } from "react-router";

import { Skeleton } from "~/core/components/ui/skeleton";

import { MobileNav } from "./mobile-nav";

export function loadingScreen(path: string) {
  switch (path.replace(/\/$/, "")) {
    case "/admin":
      return "home";
    case "/admin/schedules":
      return "schedule";
    case "/admin/attendance":
      return "attendance";
    case "/admin/students":
      return "students";
    case "/admin/programs":
      return "programs";
    case "/admin/instructors":
      return "instructors";
    case "/admin/settings":
      return "settings";
  }
  return /^\/admin\/students\/(?!bulk\/?$|new\/?$)[^/]+\/?$/.test(path)
    ? "detail"
    : null;
}
type Screen = NonNullable<ReturnType<typeof loadingScreen>>;

function Block({
  width = "100%",
  height = 12,
}: {
  width?: string;
  height?: number;
}) {
  return <Skeleton aria-hidden="true" style={{ width, height }} />;
}
function Blocks({ count, height }: { count: number; height: number }) {
  return Array.from({ length: count }, (_, i) => (
    <Block key={i} height={height} />
  ));
}
function Board() {
  return (
    <div className="loading-board">
      <i />
      <Blocks count={7} height={25} />
      <Blocks count={24} height={38} />
    </div>
  );
}
function Chips({ labels }: { labels: string[] }) {
  return (
    <div className="loading-chips">
      {labels.map((label, i) => (
        <span className={"chipf" + (!i ? " on" : "")} key={label}>
          {label}
        </span>
      ))}
    </div>
  );
}
function CreateLink({ to, children }: { to: string; children: string }) {
  return (
    <Link className="m-plus" to={to}>
      <Plus className="ic sm" />
      {children}
    </Link>
  );
}
function Fields({ title, rows }: { title: string; rows: number }) {
  return (
    <section className="loading-card">
      <h3>{title}</h3>
      {Array.from({ length: rows }, (_, i) => (
        <div className="row-between" key={i}>
          <Block width="24%" />
          <Block width="37%" />
        </div>
      ))}
    </section>
  );
}

export function MobileScreenLoading({ screen }: { screen: Screen }) {
  let content;
  switch (screen) {
    case "home":
      content = (
        <>
          <div className="row-between">
            <div className="loading-lines">
              <Block width="72px" height={10} />
              <Block width="150px" height={22} />
              <Block width="190px" />
            </div>
            <CreateLink to="/admin/schedules/new">일정</CreateLink>
          </div>
          <div className="loading-card loading-hero">
            <Block width="30%" />
            <Block width="66%" height={25} />
            <Block width="48%" />
            <Block height={40} />
          </div>
          <div className="loading-pair">
            {[0, 1].map((i) => (
              <div className="loading-card" key={i}>
                <Block width="60%" />
                <Block width="40%" height={22} />
                <Block />
              </div>
            ))}
          </div>
          <h3>주간 타임</h3>
          <Board />
        </>
      );
      break;
    case "schedule":
      content = (
        <>
          <div className="row-between">
            <h1>일정</h1>
            <div className="loading-chips">
              <CreateLink to="/admin/schedules/new">일정 등록</CreateLink>
              <span className="seg">
                <span className="on">주</span>
                <span>월</span>
              </span>
            </div>
          </div>
          <div className="row-between">
            <Block width="48%" height={22} />
            <span className="chipf">오늘</span>
          </div>
          <Board />
          <Block width="56%" height={18} />
          <div className="loading-card">
            <Block width="32%" />
            <div className="loading-pair">
              <Blocks count={6} height={46} />
            </div>
          </div>
        </>
      );
      break;
    case "attendance":
      content = (
        <>
          <div className="row-between">
            <h1>출결</h1>
            <Block width="115px" height={28} />
          </div>
          <div className="row-between">
            <Block width="150px" height={18} />
            <Block width="92px" height={28} />
          </div>
          <div className="loading-days">
            <Blocks count={7} height={44} />
          </div>
          <Chips labels={["날짜별", "지난 미확인"]} />
          <Block height={34} />
          {[0, 1].map((i) => (
            <div key={i} className="loading-card">
              <Block width="45%" />
              <div className="loading-pair">
                <Blocks count={4} height={64} />
              </div>
            </div>
          ))}
        </>
      );
      break;
    case "students":
    case "programs":
    case "instructors": {
      const student = screen === "students";
      const title = student
        ? "수강생"
        : screen === "programs"
          ? "클래스 관리"
          : "강사 관리";
      const add = (
        <CreateLink to={"/admin/" + screen + "/new"}>등록</CreateLink>
      );
      content = (
        <>
          {student ? (
            <div className="row-between">
              <div>
                <h1>{title}</h1>
                <Block width="80px" />
              </div>
              {add}
            </div>
          ) : (
            <MobileNav
              title={title}
              back="/admin"
              right={add}
              hideTabBar={false}
            />
          )}
          {student && (
            <span className="input full">
              <Search className="ic sm" />
              이름 또는 전화번호
            </span>
          )}
          {screen !== "instructors" && (
            <Chips
              labels={
                student
                  ? ["수강 중", "수강 종료", "탈퇴", "유형 ▾"]
                  : ["전체", "활성", "초안", "보관됨"]
              }
            />
          )}
          {Array.from({ length: student ? 5 : 4 }, (_, i) => (
            <div className="loading-card loading-list-row" key={i}>
              <Block
                width={student ? "36px" : "12px"}
                height={student ? 36 : 12}
              />
              <div className="loading-lines">
                <Block width="42%" />
                <Block width="76%" />
              </div>
            </div>
          ))}
        </>
      );
      break;
    }
    case "detail":
      content = (
        <>
          <MobileNav
            title=""
            back="/admin/students"
            right={<Block width="90px" height={28} />}
            hideTabBar={false}
          />
          <Block width="48%" height={24} />
          <Fields title="수업 정보" rows={3} />
          <Fields title="기본 정보" rows={5} />
          <Fields title="이번 달 일정" rows={3} />
        </>
      );
      break;
    case "settings":
      content = (
        <>
          <MobileNav title="설정" back="/admin" hideTabBar={false} />
          <Chips
            labels={[
              "조직 정보",
              "클래스 기본값",
              "예약 기간",
              "예약 규칙",
              "휴무 요일",
              "수강생 유형",
            ]}
          />
          {["조직 정보", "새 클래스 기본값"].map((title) => (
            <div className="loading-card" key={title}>
              <div className="row-between">
                <h3>{title}</h3>
                <button className="btn sm" disabled>
                  저장
                </button>
              </div>
              <Block width="30%" />
              <Block height={40} />
              <Block width="25%" />
              <Block height={40} />
            </div>
          ))}
        </>
      );
      break;
  }
  return (
    <div className="mobile-screen-loading" data-screen={screen}>
      <span className="sr-only" role="status">
        불러오는 중
      </span>
      {content}
    </div>
  );
}
