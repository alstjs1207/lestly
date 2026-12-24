import {
  ChevronUp,
  CircleUser,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Ticket,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigation } from "react-router";
import { Theme, useTheme } from "remix-themes";

import LogoutMenuItem from "~/core/components/logout-menu-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/core/components/ui/dropdown-menu";
import { NotificationBell } from "~/features/notifications/components/notification-bell";

import {
  BellIcon,
  BookIcon,
  CalendarIcon,
  CheckSquareIcon,
  CloseIcon,
  GearIcon,
  HomeIcon,
  InstructorIcon,
  MoreIcon,
  UsersIcon,
} from "./six-icons";

const ATTENDANCE = "/admin/attendance",
  NOTIFICATIONS = "/admin/notifications";
const entries = [
  { to: "/admin", label: "홈화면", short: "홈", Icon: HomeIcon },
  {
    to: "/admin/schedules",
    label: "일정 관리",
    short: "일정",
    Icon: CalendarIcon,
  },
  {
    to: ATTENDANCE,
    label: "출결 관리",
    short: "출결",
    Icon: CheckSquareIcon,
  },
  {
    to: "/admin/students",
    label: "수강생 관리",
    short: "수강생",
    Icon: UsersIcon,
  },
  { to: "/admin/lesson-passes", label: "수강권 관리", Icon: Ticket },
  { to: "/admin/programs", label: "클래스 관리", Icon: BookIcon },
  { to: "/admin/instructors", label: "강사 관리", Icon: InstructorIcon },
  { to: NOTIFICATIONS, label: "알림 관리", Icon: BellIcon },
  { to: "/admin/settings", label: "설정", Icon: GearIcon },
];
const mainTabs = entries.slice(0, 4);
const themeOptions = [
  { value: "system", label: "시스템", Icon: Monitor },
  { value: "light", label: "라이트", Icon: Sun },
  { value: "dark", label: "다크", Icon: Moon },
];

type MenuCounts = { programs?: number | null; instructors?: number | null };

function MobileAdminMenu({
  menu,
  counts,
}: {
  menu: typeof entries;
  counts?: MenuCounts;
}) {
  const countOf = (to: string) =>
    to === "/admin/programs" && counts?.programs != null
      ? "활성 " + counts.programs
      : to === "/admin/instructors" && counts?.instructors != null
        ? counts.instructors + "명"
        : null;
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const path = navigation.location?.pathname ?? pathname;
  const primaryIndex = mainTabs.findIndex(
    ({ to }) => path === to || (to !== "/admin" && path.startsWith(to + "/")),
  );
  const activeIndex = primaryIndex < 0 ? mainTabs.length : primaryIndex;
  const barRef = useRef<HTMLElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // Closing by tap/click should not leave a focus ring on the ··· trigger.
  const closedByPointer = useRef(false);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const tabs = bar.querySelectorAll<HTMLElement>(".tab-button");
    const selected = tabs[activeIndex];
    function positionHighlight() {
      if (!bar || !selected.offsetWidth) return;
      bar.style.setProperty("--tab-x", selected.offsetLeft + "px");
      bar.style.setProperty("--tab-width", selected.offsetWidth + "px");
      bar.dataset.positioned = "true";
    }
    positionHighlight();
    // Labels resize independently while opening and closing, moving the selected tab.
    const observer = new ResizeObserver(positionHighlight);
    tabs.forEach((tab) => observer.observe(tab));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [activeIndex]);

  return (
    <nav ref={barRef} className="tabbar six-ui" aria-label="관리자 주요 메뉴">
      {mainTabs.map(({ to, short, Icon }, index) => (
        <NavLink
          key={to}
          end={to === "/admin"}
          to={to}
          className="tab-button"
          aria-label={short}
          data-selected={index === activeIndex}
        >
          <Icon className="ic" />
          <span className="tab-label" aria-hidden="true">
            <span>{short}</span>
          </span>
        </NavLink>
      ))}
      <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
        <DropdownMenuTrigger
          aria-label={moreOpen ? "메뉴 닫기" : "더보기"}
          className="tab-button more-toggle"
          data-selected={activeIndex === mainTabs.length}
        >
          <MoreIcon className="ic closed-icon" />
          <CloseIcon className="ic open-icon" />
          <span className="tab-label" aria-hidden="true">
            <span>더보기</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="six-more"
          side="top"
          align="end"
          alignOffset={-8}
          sideOffset={24}
          onPointerDown={() => (closedByPointer.current = true)}
          onPointerDownOutside={() => (closedByPointer.current = true)}
          onCloseAutoFocus={(event) => {
            if (closedByPointer.current) event.preventDefault();
            closedByPointer.current = false;
          }}
        >
          {menu.slice(4).map(({ to, label, Icon }) => (
            <DropdownMenuItem key={to} asChild>
              <Link to={to}>
                <Icon />
                {label}
                {countOf(to) && <span className="r">{countOf(to)}</span>}
              </Link>
            </DropdownMenuItem>
          ))}
          {/* Not in the canvas menu; kept after a divider until the account entry point is decided. */}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/admin/account">
              <CircleUser />
              계정 설정
            </Link>
          </DropdownMenuItem>
          <LogoutMenuItem>
            <LogOut />
            로그아웃
          </LogoutMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}

export function AdminNavigation({
  org,
  name,
  email,
  notifications,
  pending,
  organizationId,
  counts,
}: {
  organizationId: string;
  counts?: MenuCounts;
  org: string;
  name: string;
  email?: string;
  notifications: boolean;
  pending: number;
}) {
  const [theme, setTheme, metadata] = useTheme();
  const preference =
    metadata.definedBy === "SYSTEM" ? "system" : (theme ?? "system");
  const menu = entries.filter((e) => notifications || e.to !== NOTIFICATIONS);
  const account = (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="a-user"
        aria-label={(name || "관리자") + " 계정 메뉴"}
      >
        <span className="avatar">{name.slice(0, 1)}</span>
        <span>
          <b>{name}</b>
          <small>관리자</small>
        </span>
        <ChevronUp className="ic sm account-chevron" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="six-account-menu"
        side="top"
        align="start"
        sideOffset={8}
      >
        <DropdownMenuLabel className="account-identity">
          <b>{name}</b>
          {email && <small>{email}</small>}
        </DropdownMenuLabel>
        <DropdownMenuItem asChild className="account-menu-item">
          <Link to="/admin/account">계정 설정</Link>
        </DropdownMenuItem>
        <div className="account-mode">
          <span>화면 모드</span>
          <DropdownMenuRadioGroup
            className="account-mode-options"
            aria-label="화면 모드"
            value={preference}
            onValueChange={(value) =>
              setTheme(
                value === "system"
                  ? null
                  : value === "light"
                    ? Theme.LIGHT
                    : Theme.DARK,
              )
            }
          >
            {themeOptions.map(({ value, label, Icon }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className="account-mode-option"
                onSelect={(event) => event.preventDefault()}
              >
                <Icon className="ic sm" aria-hidden="true" />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </div>
        <DropdownMenuSeparator />
        <LogoutMenuItem>로그아웃</LogoutMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <>
      <aside className="a-side six-ui">
        <Link to="/admin" className="a-org">
          <span className="logo">{org.slice(0, 1)}</span>
          <span>
            <b>{org}</b>
            <small>관리자</small>
          </span>
        </Link>
        <nav className="a-nav" aria-label="관리자 메뉴">
          {menu.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              end={to === "/admin"}
              to={to}
              className={({ isActive }) => (isActive ? "on" : "")}
            >
              <Icon className="ic" />
              {label}
              {to === ATTENDANCE && pending > 0 && (
                <span className="cnt">{pending}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="six-account">
          {account}
          {notifications && (
            <NotificationBell
              organizationId={organizationId}
              notificationsEnabled
            />
          )}
        </div>
      </aside>
      <MobileAdminMenu menu={menu} counts={counts} />
    </>
  );
}
