import type { FormEvent, ReactNode } from "react";

import { useAdminNotice } from "./schedule-toast";
import { objectLabel } from "./schedule-move-format";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import type { SettingsSectionId } from "~/features/app-settings/settings-sections";

type SectionResult = {
  success: boolean;
  section?: SettingsSectionId;
  error?: string | null;
};

/**
 * Canvas `.card2` settings card: `.hd` (h3 + scope sub + `btn primary sm`
 * save) followed by the fields. One card may save one or two server sections
 * (예약 규칙 = booking_times + cancellation_policy). Each section is still
 * posted on its own, exactly as before, so the server keeps its per-section
 * validation and merge semantics.
 */
export function SettingsSection({
  id,
  sections,
  title,
  scope,
  saveLabel,
  children,
}: {
  id: string;
  sections: [SettingsSectionId] | [SettingsSectionId, SettingsSectionId];
  title: string;
  scope?: ReactNode;
  /** Web label; mobile shows the canvas "저장". */
  saveLabel: string;
  children: ReactNode;
}) {
  // Two hooks always, so the hook order never depends on props.
  const first = useFetcher<SectionResult>();
  const second = useFetcher<SectionResult>();
  const fetchers = sections.length > 1 ? [first, second] : [first];
  const [shown, setShown] = useState(false);
  const busy = fetchers.some((fetcher) => fetcher.state !== "idle");
  const error = fetchers.find((fetcher) => fetcher.data?.error)?.data?.error;
  const saved = fetchers.every((fetcher) => fetcher.data?.success);
  const feedback = shown && !busy;
  const hideFeedback = () => setShown(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    sections.forEach((section, index) => {
      const body = new FormData();
      for (const [key, value] of form)
        if (key !== "section") body.append(key, value);
      body.set("section", section);
      void fetchers[index].submit(body, {
        method: "post",
        action: "/api/admin/settings",
      });
    });
    setShown(true);
  };
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="card2 set-card">
      <form
        method="post"
        action="/api/admin/settings"
        aria-label={`${title} 설정`}
        onSubmit={submit}
        onChangeCapture={hideFeedback}
        onClickCapture={(event) => {
          if ((event.target as HTMLElement).closest('button[type="button"]'))
            hideFeedback();
        }}
      >
        <input type="hidden" name="section" value={sections[0]} />
        <SettingsCardHead
          id={id}
          title={title}
          scope={scope}
          saveLabel={saveLabel}
          busy={busy}
        />
        <fieldset disabled={busy} aria-busy={busy} className="set-body">
          {children}
        </fieldset>
        <SettingsFeedback
          error={feedback ? error : null}
          success={feedback && saved ? objectLabel(title) + " 저장했어요" : null}
        />
      </form>
    </section>
  );
}

export function SettingsCardHead({
  id,
  title,
  scope,
  saveLabel,
  busy,
  disabled,
}: {
  id: string;
  title: string;
  scope?: ReactNode;
  saveLabel: string;
  busy: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="hd">
      <div>
        <h3 id={`${id}-title`}>{title}</h3>
        {scope && <div className="sub">{scope}</div>}
      </div>
      <button
        type="submit"
        className="btn primary sm"
        disabled={busy || disabled}
        aria-label={busy ? "저장 중" : saveLabel}
      >
        {busy ? (
          "저장 중…"
        ) : (
          <>
            <span className="set-save-web">{saveLabel}</span>
            <span className="set-save-m" aria-hidden="true">
              저장
            </span>
          </>
        )}
      </button>
    </div>
  );
}

export function SettingsFeedback({
  error,
  success,
}: {
  error?: string | null;
  success?: string | null;
}) {
  const show = useAdminNotice();
  useEffect(() => {
    if (success && !error) show(success);
  }, [success, error, show]);
  return (
    <div aria-live="polite" className="set-feedback">
      {error ? (
        <p role="alert" className="errm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
