import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import ThemeSwitcher from "~/core/components/theme-switcher";
import { useIsMobile } from "~/core/hooks/use-mobile";
import type { BookingPolicy } from "~/features/app-settings/booking-policy";
import type { StudentTypeOption } from "~/features/organizations/student-types";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { BookingBlockManager } from "./booking-block-manager";
import { BookingDaySettings } from "./booking-day-settings";
import {
  BookingRulesFields,
  ClassDefaultsFields,
} from "./booking-policy-fields";
import { BookingWindowFields } from "./booking-window-fields";
import { MobileNav } from "./mobile-nav";
import {
  SettingsCardHead,
  SettingsFeedback,
  SettingsSection,
} from "./settings-section";
import { StudentTypeSettings } from "./student-type-settings";

export interface SettingsValues {
  organization?: { name: string; description: string | null } | null;
  now: string;
  bookingPolicy: BookingPolicy;
  maxConcurrentStudents: number;
  disabledBookingTimes: string[];
  disabledBookingDays: number[];
  studentTypes: StudentTypeOption[];
  bookingBlockPrograms?: { id: number; title: string }[];
  bookingBlockDate?: string;
}

const NAVIGATION = [
  { id: "organization", label: "조직 정보" },
  { id: "class-defaults", label: "클래스 기본값" },
  { id: "booking-window", label: "예약 기간" },
  { id: "booking-rules", label: "예약 규칙" },
  { id: "booking-days", label: "휴무 요일" },
  { id: "booking-blocks", label: "날짜별 차단" },
  { id: "student-types", label: "수강생 유형" },
] as const;
type SectionAnchor = (typeof NAVIGATION)[number]["id"];

/**
 * One scrolling page of section cards; the chips stay on top and act as
 * anchors (scroll-spy keeps the current one highlighted). Every card saves on
 * its own, so inputs in other cards are kept.
 */
function useSectionSpy() {
  const [active, setActive] = useState<SectionAnchor>("organization");
  const lockUntil = useRef(0);
  useEffect(() => {
    const top = () =>
      (document.querySelector(".six-settings .set-top")?.getBoundingClientRect()
        .bottom ?? 0) + 24;
    const update = () => {
      if (Date.now() < lockUntil.current) return;
      const doc = document.documentElement;
      const line = spyAt(top());
      if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2) {
        // At the very end the last cards can no longer reach the top: keep a
        // chip the user picked while its card is on screen.
        setActive((current) => {
          const el = document.getElementById(current);
          return el &&
            el.getBoundingClientRect().top < window.innerHeight &&
            indexOf(current) > indexOf(line)
            ? current
            : line;
        });
        return;
      }
      setActive(line);
    };
    const hash = window.location.hash.slice(1);
    if (NAVIGATION.some(({ id }) => id === hash)) {
      setActive(hash as SectionAnchor);
      lockUntil.current = Date.now() + 400;
    } else update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const jump = (id: SectionAnchor) => {
    setActive(id);
    lockUntil.current = Date.now() + 900;
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    window.history.replaceState(window.history.state, "", `#${id}`);
  };
  return { active, jump };
}

const indexOf = (id: SectionAnchor) =>
  NAVIGATION.findIndex((item) => item.id === id);

function spyAt(line: number): SectionAnchor {
  let current: SectionAnchor = NAVIGATION[0].id;
  for (const { id } of NAVIGATION) {
    const el = document.getElementById(id);
    if (el && el.getBoundingClientRect().top <= line) current = id;
  }
  return current;
}

export function SettingsView({ loaderData }: { loaderData: SettingsValues }) {
  const {
    bookingPolicy: policy,
    maxConcurrentStudents,
    disabledBookingTimes,
    disabledBookingDays,
  } = loaderData;
  const { active, jump } = useSectionSpy();
  // SET-003: below 768px only the chosen section is shown (the others stay
  // mounted, like forceMount tabs, so inputs and pending saves are kept) and
  // switching never scrolls or touches the URL hash. Web keeps the anchors.
  const [mobileTab, setMobileTab] = useState<SectionAnchor>("organization");
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (NAVIGATION.some((item) => item.id === id))
      setMobileTab(id as SectionAnchor);
  }, []);
  // Client-only (needs the theme provider); the m-nav is mobile-only anyway.
  const isMobile = useIsMobile();
  const orgSave = useFetcher<{ success?: boolean; error?: string }>();
  const [orgShown, setOrgShown] = useState(false);
  const orgBusy = orgSave.state !== "idle";
  return (
    <div className="admin-settings six-settings" data-mobile-tab={mobileTab}>
      <div className="set-top">
        <MobileNav
          title="설정"
          back="/admin"
          backLabel="홈으로"
          right={isMobile ? <ThemeSwitcher /> : undefined}
        />
        <header className="pg-head set-head">
          <div>
            <h1>설정</h1>
          </div>
        </header>
        <nav aria-label="설정 영역 바로가기" className="fbar set-nav">
          {NAVIGATION.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              className={
                "chipf" +
                (active === id ? " on" : "") +
                (mobileTab === id ? " m-on" : "")
              }
              // Mobile: the chip of the one shown section; web: scroll-spy.
              aria-current={
                (isMobile ? mobileTab : active) === id ? "location" : undefined
              }
              onClick={(event) => {
                event.preventDefault();
                if (window.matchMedia("(max-width: 767px)").matches)
                  setMobileTab(id);
                else jump(id);
              }}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
      <div className="set-cards">
        <section
          id="organization"
          aria-labelledby="organization-title"
          className="card2 set-card"
        >
          <orgSave.Form
            method="post"
            action="/api/admin/organization"
            aria-label="조직 정보 설정"
            onSubmit={() => setOrgShown(true)}
            onChangeCapture={() => setOrgShown(false)}
          >
            <input type="hidden" name="inline" value="1" />
            <SettingsCardHead
              id="organization"
              title="조직 정보"
              saveLabel="조직 정보 저장"
              busy={orgBusy}
            />
            <fieldset disabled={orgBusy} className="set-body">
              <div className="fgrid set-org">
                <div className="field">
                  <label htmlFor="org-name">
                    조직 이름 <span className="req">*</span>
                  </label>
                  <input
                    id="org-name"
                    name="name"
                    className="input full"
                    defaultValue={loaderData.organization?.name}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="org-description">
                    조직 설명 <span className="optl">선택</span>
                  </label>
                  {/* One line like the canvas input, but a textarea so saved
                      line breaks survive a save. */}
                  <textarea
                    id="org-description"
                    name="description"
                    rows={1}
                    className="input full set-org-desc"
                    defaultValue={loaderData.organization?.description ?? ""}
                  />
                </div>
              </div>
            </fieldset>
            <SettingsFeedback
              error={orgShown && !orgBusy ? orgSave.data?.error : null}
              success={
                orgShown && !orgBusy && orgSave.data?.success
                  ? "조직 정보를 저장했어요"
                  : null
              }
            />
          </orgSave.Form>
        </section>
        <SettingsSection
          id="class-defaults"
          sections={["class_defaults"]}
          title="새 클래스 기본값"
          scope="새 클래스에만 적용"
          saveLabel="클래스 기본값 저장"
        >
          <ClassDefaultsFields
            key={JSON.stringify([
              policy.durationMinutes,
              policy.defaultDurationMinutes,
              maxConcurrentStudents,
            ])}
            policy={policy}
            capacity={maxConcurrentStudents}
          />
        </SettingsSection>
        <SettingsSection
          id="booking-window"
          sections={["booking_window"]}
          title="예약 가능한 기간"
          scope={
            <>
              수강생이 신청할 수 있는 날짜<span className="set-web"> 범위</span>
            </>
          }
          saveLabel="예약 기간 저장"
        >
          <BookingWindowFields
            key={JSON.stringify(policy.bookingWindow)}
            window={policy.bookingWindow}
            now={loaderData.now}
          />
        </SettingsSection>
        <SettingsSection
          id="booking-rules"
          sections={["booking_times", "cancellation_policy"]}
          title="예약 규칙"
          scope="취소 기한은 새 예약부터 적용"
          saveLabel="예약 규칙 저장"
        >
          <BookingRulesFields
            key={JSON.stringify([
              policy.firstStart,
              policy.lastStart,
              policy.startIntervalMinutes,
              policy.leadMinutes,
              disabledBookingTimes,
              policy.cancellationPolicy,
            ])}
            policy={policy}
            disabledTimes={disabledBookingTimes}
            cancellation={policy.cancellationPolicy}
          />
        </SettingsSection>
        <SettingsSection
          id="booking-days"
          sections={["booking_days"]}
          title="휴무 요일"
          scope="수강생 신청만 막아요 · 관리자 등록은 가능"
          saveLabel="휴무 요일 저장"
        >
          <BookingDaySettings
            key={JSON.stringify(disabledBookingDays)}
            disabledDays={disabledBookingDays}
          />
        </SettingsSection>
        <BookingBlockManager
          today={toKSTDateString(new Date(loaderData.now))}
          programs={loaderData.bookingBlockPrograms ?? []}
          defaultDate={loaderData.bookingBlockDate}
        />
        {/* Room below the last card so every chip can bring its card up. */}
        <div className="set-last">
          <StudentTypeSettings types={loaderData.studentTypes} />
        </div>
      </div>
    </div>
  );
}
