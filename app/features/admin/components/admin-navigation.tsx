import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  Ellipsis,
  GraduationCap,
  House,
  Settings,
  Users,
  X,
} from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { Link, NavLink, useLocation, useNavigation } from "react-router";

import LogoutMenuItem from "~/core/components/logout-menu-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/core/components/ui/dropdown-menu";
import { NotificationBell } from "~/features/notifications/components/notification-bell";

const entries = [
  { to: "/admin", label: "홈화면", short: "홈", Icon: House },
  {
    to: "/admin/schedules",
    label: "일정 관리",
    short: "일정",
    Icon: CalendarDays,
  },
  { to: "/admin/attendance", label: "출결 관리", short: "출결", Icon: Check },
  { to: "/admin/students", label: "수강생 관리", short: "수강생", Icon: Users },
  { to: "/admin/programs", label: "클래스 관리", Icon: BookOpen },
  { to: "/admin/instructors", label: "강사 관리", Icon: GraduationCap },
  { to: "/admin/notifications", label: "알림 관리", Icon: Bell },
  { to: "/admin/settings", label: "설정", Icon: Settings },
];
const mainTabs = entries.slice(0, 4);

function MobileAdminMenu({ menu }: { menu: typeof entries }) {
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const path = navigation.location?.pathname ?? pathname;
  const primaryIndex = mainTabs.findIndex(
    ({ to }) => path === to || (to !== "/admin" && path.startsWith(to + "/")),
  );
  const activeIndex = primaryIndex < 0 ? mainTabs.length : primaryIndex;
  const barRef = useRef<HTMLElement>(null);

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
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="더보기"
          className="tab-button more-toggle"
          data-selected={activeIndex === mainTabs.length}
        >
          <Ellipsis className="ic closed-icon" />
          <X className="ic open-icon" />
          <span className="tab-label" aria-hidden="true">
            <span>더보기</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="six-more"
          side="top"
          align="end"
          sideOffset={14}
        >
          {menu.slice(4).map(({ to, label, Icon }) => (
            <DropdownMenuItem key={to} asChild>
              <Link to={to}>
                <Icon />
                {label}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem asChild>
            <Link to="/admin/account">계정 설정</Link>
          </DropdownMenuItem>
          <LogoutMenuItem>로그아웃</LogoutMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}

export function AdminNavigation({
  org,
  name,
  notifications,
  pending,
  organizationId,
}: {
  organizationId: string;
  org: string;
  name: string;
  notifications: boolean;
  pending: number;
}) {
  const menu = entries.filter((e) => notifications || e.Icon !== Bell);
  const account = (
    <DropdownMenu>
      <DropdownMenuTrigger className="a-user">
        <span className="avatar">{name.slice(0, 1)}</span>
        <span>
          <b>{name}</b>
          <small>관리자</small>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem asChild>
          <Link to="/admin/account">계정 설정</Link>
        </DropdownMenuItem>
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
              {Icon === Check && pending > 0 && (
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
      <MobileAdminMenu menu={menu} />
    </>
  );
}
