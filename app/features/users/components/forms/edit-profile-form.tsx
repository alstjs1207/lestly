import { type Route } from "@rr/app/features/users/api/+types/edit-profile";
import { UserIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import FetcherFormButton from "~/core/components/fetcher-form-button";
import FormErrors from "~/core/components/form-error";
import FormSuccess from "~/core/components/form-success";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "~/core/components/ui/avatar";
import { Button } from "~/core/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/core/components/ui/card";
import { Checkbox } from "~/core/components/ui/checkbox";
import { Input } from "~/core/components/ui/input";
import { Label } from "~/core/components/ui/label";

export default function EditProfileForm({
  name,
  avatarUrl,
  marketingConsent,
}: {
  name: string;
  marketingConsent: boolean;
  avatarUrl: string | null;
}) {
  const fetcher = useFetcher<Route.ComponentProps["actionData"]>();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (fetcher.data && "success" in fetcher.data && fetcher.data.success) {
      formRef.current?.blur();
      formRef.current?.querySelectorAll("input").forEach((input) => {
        input.blur();
      });
    }
  }, [fetcher.data]);
  const [avatar, setAvatar] = useState<string | null>(avatarUrl);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const onChangeAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAvatar(URL.createObjectURL(file));
      setRemoveAvatar(false);
    }
  };
  const onRemoveAvatar = () => {
    setAvatar(null);
    setRemoveAvatar(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };
  return (
    <fetcher.Form
      method="post"
      className="w-full max-w-screen-md"
      encType="multipart/form-data"
      ref={formRef}
      action="/api/users/profile"
    >
      <Card className="justify-between">
        <CardHeader>
          <CardTitle>프로필 수정</CardTitle>
          <CardDescription>프로필 정보를 관리합니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex w-full flex-col gap-7">
            <div className="flex items-center gap-10">
              <div className="flex flex-col items-start gap-2">
                <Label htmlFor="avatar">아바타</Label>
                <div className="relative">
                  <Avatar className="size-24">
                    {avatar ? <AvatarImage src={avatar} alt="Avatar" /> : null}
                    <AvatarFallback>
                      <UserIcon className="text-muted-foreground size-10" />
                    </AvatarFallback>
                  </Avatar>
                  {avatar ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="absolute -top-1 -right-1 size-6 rounded-full"
                      onClick={onRemoveAvatar}
                    >
                      <XIcon className="size-3" />
                    </Button>
                  ) : null}
                </div>
              </div>
              <div className="text-muted-foreground flex w-1/2 flex-col gap-2 text-sm">
                <div className="flex flex-col gap-1">
                  <span>최대 크기: 1MB</span>
                  <span>허용 형식: PNG, JPG, GIF, WebP</span>
                </div>
                <Input
                  id="avatar"
                  name="avatar"
                  type="file"
                  ref={fileInputRef}
                  onChange={onChangeAvatar}
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  aria-invalid={Boolean(
                    fetcher.data &&
                      "fieldErrors" in fetcher.data &&
                      fetcher.data.fieldErrors?.avatar,
                  )}
                />
                {fetcher.data &&
                  "fieldErrors" in fetcher.data &&
                  fetcher.data.fieldErrors?.avatar && (
                    <div role="alert">
                      <FormErrors errors={fetcher.data.fieldErrors.avatar} />
                    </div>
                  )}
              </div>
              <input
                type="hidden"
                name="removeAvatar"
                value={removeAvatar ? "true" : "false"}
              />
            </div>
            <div className="flex flex-col items-start space-y-2">
              <Label htmlFor="name" className="flex flex-col items-start gap-1">
                이름
              </Label>
              <Input
                id="name"
                name="name"
                required
                type="text"
                placeholder="이름을 입력하세요"
                defaultValue={name}
              />
              {fetcher.data &&
              "fieldErrors" in fetcher.data &&
              fetcher.data.fieldErrors?.name ? (
                <FormErrors errors={fetcher.data?.fieldErrors?.name} />
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="marketingConsent"
                name="marketingConsent"
                defaultChecked={marketingConsent}
              />
              <Label htmlFor="marketingConsent">마케팅 이메일 수신 동의</Label>
            </div>
            {fetcher.data &&
            "fieldErrors" in fetcher.data &&
            fetcher.data.fieldErrors?.marketingConsent ? (
              <FormErrors
                errors={fetcher.data?.fieldErrors?.marketingConsent}
              />
            ) : null}
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-4">
          <FetcherFormButton
            submitting={fetcher.state === "submitting"}
            label="프로필 저장"
            className="w-full"
          />
          {fetcher.data && "success" in fetcher.data && fetcher.data.success ? (
            <FormSuccess message="프로필이 업데이트되었습니다" />
          ) : null}
          {fetcher.data && "error" in fetcher.data && fetcher.data.error ? (
            <FormErrors errors={[fetcher.data.error]} />
          ) : null}
        </CardFooter>
      </Card>
    </fetcher.Form>
  );
}
