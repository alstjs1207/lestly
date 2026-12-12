import { PlusIcon, UploadIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useFetcher } from "react-router";

import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";
import { Button } from "~/core/components/ui/button";
import { Input } from "~/core/components/ui/input";
import { Label } from "~/core/components/ui/label";
import { Textarea } from "~/core/components/ui/textarea";

import { MobileNav } from "./mobile-nav";

interface InstructorFormProps {
  mode: "create" | "edit";
  pushAccounts: { profile_id: string; name: string; email?: string | null }[];
  /** Where 취소 and the mobile back button go. */
  backTo: string;
  defaultValues?: {
    instructor_id?: number;
    name?: string;
    push_profile_id?: string;
    info?: string;
    photo_url?: string;
    career?: string[];
    sns?: { instagram?: string; youtube?: string };
  };
}

export default function InstructorForm({
  mode,
  pushAccounts,
  backTo,
  defaultValues,
}: InstructorFormProps) {
  const fetcher = useFetcher<{ error?: string }>();
  const isSubmitting = fetcher.state !== "idle";
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 경력 동적 필드
  const [career, setCareer] = useState<string[]>(defaultValues?.career || []);

  // 프로필 사진 상태
  const [photoPreview, setPhotoPreview] = useState<string | null>(
    defaultValues?.photo_url || null,
  );
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      const reader = new FileReader();
      reader.onload = (event) => {
        setPhotoPreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const actionUrl =
    mode === "create"
      ? "/api/admin/instructors/create"
      : `/api/admin/instructors/${defaultValues?.instructor_id}/update`;

  const addCareer = () => {
    setCareer([...career, ""]);
  };

  const removeCareer = (index: number) => {
    setCareer(career.filter((_, i) => i !== index));
  };

  const updateCareer = (index: number, value: string) => {
    const updated = [...career];
    updated[index] = value;
    setCareer(updated);
  };

  const title = mode === "create" ? "강사 등록" : "강사 수정";
  const submitLabel = isSubmitting
    ? "저장 중..."
    : mode === "create"
      ? "강사 등록"
      : "수정 완료";

  return (
    <fetcher.Form
      method="post"
      action={actionUrl}
      encType="multipart/form-data"
      className="six-ui pg six-cls six-ins-form"
    >
      <MobileNav
        title={title}
        back={backTo}
        right={mode === "edit" ? defaultValues?.name : undefined}
      />
      <header className="pg-head six-w">
        <div>
          <h1>{title}</h1>
        </div>
        <div className="actions">
          <Link className="btn" to={backTo}>
            취소
          </Link>
          <button
            type="submit"
            className="btn primary"
            disabled={isSubmitting}
          >
            {submitLabel}
          </button>
        </div>
      </header>
      {fetcher.data?.error && (
        <p className="badbox six-form-error" role="alert">
          {fetcher.data.error}
        </p>
      )}
      <input type="hidden" name="career" value={JSON.stringify(career)} />
      {/* 기존 프로필 사진 URL (수정 모드에서 이미지 변경 없을 때) */}
      {defaultValues?.photo_url && !photoFile && photoPreview && (
        <input
          type="hidden"
          name="existing_photo_url"
          value={defaultValues.photo_url}
        />
      )}

      <div className="six-split" data-cols="form">
        <div className="card2 six-cf-main">
          <h3 className="six-w">기본 정보</h3>
          <div className="fgrid">
            <div className="field span2">
              <Label htmlFor="name">
                강사명 <span className="req">*</span>
              </Label>
              <Input
                id="name"
                name="name"
                required
                defaultValue={defaultValues?.name}
                placeholder="강사 이름"
              />
            </div>

            <div className="field span2">
              <Label htmlFor="push_profile_id">
                예약·취소 알림을 받을 계정 <span className="optl">선택</span>
              </Label>
              <select
                id="push_profile_id"
                name="push_profile_id"
                defaultValue={defaultValues?.push_profile_id ?? ""}
                className="input full select val six-native-select"
              >
                <option value="">연결하지 않음</option>
                {defaultValues?.push_profile_id &&
                  !pushAccounts.some(
                    (account) =>
                      account.profile_id === defaultValues.push_profile_id,
                  ) && (
                    <option value={defaultValues.push_profile_id}>
                      현재 연결 계정 (연결 해제 또는 변경 필요)
                    </option>
                  )}
                {pushAccounts.map((account) => (
                  <option key={account.profile_id} value={account.profile_id}>
                    {account.email || account.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field span2">
              <Label htmlFor="info">
                강사 소개 <span className="optl">선택</span>
              </Label>
              <Textarea
                id="info"
                name="info"
                defaultValue={defaultValues?.info}
                placeholder="강사 소개"
                rows={3}
              />
            </div>

            <div className="field span2 six-career">
              <span className="six-label" id="career-label">
                경력 <span className="optl">선택</span>
              </span>
              {career.map((item, index) => (
                <div key={index} className="six-career-row">
                  <Input
                    aria-labelledby="career-label"
                    value={item}
                    onChange={(e) => updateCareer(index, e.target.value)}
                    placeholder="예: 10년 경력 캘리그라피 강사"
                  />
                  <button
                    type="button"
                    className="six-x"
                    aria-label={"경력 " + (index + 1) + " 삭제"}
                    onClick={() => removeCareer(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn sm six-career-add"
                onClick={addCareer}
              >
                <PlusIcon className="ic" aria-hidden="true" />
                경력 추가
              </button>
            </div>
          </div>
        </div>

        <div className="six-col">
          <section className="card2 six-photo">
            <h3 className="six-label">프로필 사진</h3>
            <div className="upl six-upl-overlay">
              {photoPreview ? (
                <img
                  className="thumb six-thumb-round"
                  src={photoPreview}
                  alt="프로필 사진 미리보기"
                />
              ) : (
                <span className="thumb six-thumb-round" />
              )}
              <div>
                JPG·PNG·WebP · 5MB 이하
                <span className="fbar six-upl-acts">
                  <button
                    type="button"
                    className="btn sm six-upl-pick"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <UploadIcon className="ic" aria-hidden="true" />
                    파일 선택
                  </button>
                  {photoPreview && (
                    <button
                      type="button"
                      className="btn sm six-upl-remove"
                      onClick={handleRemovePhoto}
                    >
                      <XIcon className="ic" aria-hidden="true" />
                      제거
                    </button>
                  )}
                </span>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              aria-label="프로필 사진 파일"
              onChange={handleFileChange}
            />
          </section>
          <section className="card2 six-sns">
            <h3 className="six-w">SNS</h3>
            <div className="field">
              <Label htmlFor="sns_instagram">
                Instagram <span className="optl six-m">선택</span>
              </Label>
              <Input
                id="sns_instagram"
                name="sns_instagram"
                defaultValue={defaultValues?.sns?.instagram}
                placeholder="https://"
              />
            </div>
            <div className="field">
              <Label htmlFor="sns_youtube">
                YouTube <span className="optl six-m">선택</span>
              </Label>
              <Input
                id="sns_youtube"
                name="sns_youtube"
                defaultValue={defaultValues?.sns?.youtube}
                placeholder="https://"
              />
            </div>
          </section>
        </div>
      </div>

      <div ref={reserveMobileDockSpace} className="m-dock six-m">
        <div className="sum">
          <b className="tnum" />
          <span />
        </div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "저장 중..." : mode === "create" ? "등록" : "수정 완료"}
        </Button>
      </div>
    </fetcher.Form>
  );
}
