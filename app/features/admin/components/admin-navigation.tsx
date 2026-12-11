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
import { Link, NavLink, useLocation } from "react-router";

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
  const { pathname } = useLocation();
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
      <nav className="tabbar six-ui" aria-label="관리자 주요 메뉴">
        {menu.slice(0, 4).map(({ to, short, Icon }) => (
          <NavLink aria-label={short} key={to} end={to === "/admin"} to={to}>
            {({ isActive }) => (
              <span className={isActive ? "on" : ""}>
                <Icon className="ic" />
                {short}
              </span>
            )}
          </NavLink>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="더보기" className="more-toggle">
            <span
              className={
                menu.slice(4).some((e) => pathname.startsWith(e.to)) ? "on" : ""
              }
            >
              <Ellipsis className="ic closed-icon" />
              <X className="ic open-icon" />
              더보기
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
    </>
  );
}
