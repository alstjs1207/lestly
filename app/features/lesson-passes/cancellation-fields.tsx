import { useState } from "react";

export function PassCancellationFields() {
  const [reason, setReason] = useState("member"),
    [restore, setRestore] = useState("");
  return (
    <fieldset className="my-4 space-y-3">
      <label className="field">
        취소 사유
        <select
          className="input full"
          name="cancellation_reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        >
          <option value="member">수강생 사정</option>
          <option value="company">업체 사정 · 1회 돌려주기</option>
        </select>
      </label>
      {reason === "member" && (
        <label className="field">
          횟수 처리
          <select
            className="input full"
            value={restore}
            onChange={(e) => setRestore(e.target.value)}
          >
            <option value="">예약 당시 기한에 따라 처리</option>
            <option value="true">예외로 1회 돌려주기</option>
            <option value="false">돌려주지 않기</option>
          </select>
        </label>
      )}
      {(reason === "company" || restore) && (
        <input
          type="hidden"
          name="restore_credit"
          value={reason === "company" ? "true" : restore}
        />
      )}
      <label className="field">
        사유 메모
        <input
          className="input full"
          name="cancellation_note"
          maxLength={2000}
          required={reason === "member" && restore === "true"}
          placeholder="예외로 돌려줄 때 사유를 적어 주세요"
        />
      </label>
      <p className="hint">
        기한에 따라 처리하면 회차마다 따로 판단해요. 직접 고르면 모든 회차에
        같이 적용해요. 만료된 수강권에 돌아와도 기간은 늘어나지 않아요.
      </p>
    </fieldset>
  );
}
