"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/context/AuthContext";
import { MAX_ADMIN_NAME, MIN_ADMIN_PASSWORD } from "@/lib/admin-input";
import { addAdmin, getAdmins, removeAdmin } from "@/services/admin";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Field, Input } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Badge, Card, Notice, Skeleton } from "@/components/ui/Surface";
import type { User } from "@/types";

export default function AdminAdminsPage() {
  const { profile } = useAuth();
  const [admins, setAdmins] = useState<User[] | null>(null);
  const [loadError, setLoadError] = useState("");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  /* ფანჯრის ტექსტი ცალკე ასლიდან იხატება და დახურვისას არ იცლება: ფანჯარა
     ეფექტში იხურება, ანუ დახატვის შემდეგ, და ველის გასუფთავება ერთ კადრს
     ცარიელ ან „undefined" ტექსტს აჩენდა. */
  const [confirmEmail, setConfirmEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const [removing, setRemoving] = useState<User | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [removed, setRemoved] = useState("");

  const load = useCallback(() => {
    getAdmins()
      .then(setAdmins)
      .catch(() =>
        setLoadError("სია ვერ ჩაიტვირთა. განაახლეთ გვერდი და სცადეთ ხელახლა.")
      );
  }, []);

  useEffect(load, [load]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setDone("");
    setConfirmEmail(email.trim());
    setConfirming(true);
  }

  async function grant() {
    setBusy(true);
    try {
      const { created } = await addAdmin({ email, name, password });
      setDone(
        created
          ? `ანგარიში შეიქმნა: ${confirmEmail}. პაროლი გადაეცით პირადად ან ტელეფონით, არა ელფოსტით. შეცვლა მას თავად შეუძლია შესვლის გვერდიდან, „დაგავიწყდათ პაროლი?"-ით.`
          : `${confirmEmail} უკვე იყო დარეგისტრირებული და ახლა ადმინისტრატორია. პაროლი არ შეცვლილა: ის შედის ისე, როგორც აქამდე.`
      );
      setEmail("");
      setName("");
      setPassword("");
      load();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "ადმინისტრატორის დამატება ვერ მოხერხდა. სცადეთ ხელახლა."
      );
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  async function revoke() {
    if (!removing) return;
    setRemoveBusy(true);
    setRemoveError("");
    setRemoved("");
    try {
      await removeAdmin(removing.uid);
      setRemoved(`${removing.email} აღარ არის ადმინისტრატორი. ანგარიში შენარჩუნებულია.`);
      load();
    } catch (caught) {
      setRemoveError(
        caught instanceof Error ? caught.message : "როლის მოხსნა ვერ მოხერხდა. სცადეთ ხელახლა."
      );
    } finally {
      setRemoveBusy(false);
      setRemoveOpen(false);
    }
  }

  return (
    <>
      <PanelHeading
        title="ადმინისტრატორები"
        description="ადმინისტრატორი ყველაფერს ხედავს და ცვლის: ვენდორების საბანკო რეკვიზიტებს, შეკვეთებს, გადარიცხვებსა და პარამეტრებს. როლი მიანიჭეთ მხოლოდ იმას, ვისაც ეს სამსახურით ევალება."
      />

      <div className="flex max-w-3xl flex-col gap-5">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-gray-900">
            მოქმედი ადმინისტრატორები
          </h2>
          {loadError ? (
            <div className="mt-4">
              <Notice>{loadError}</Notice>
            </div>
          ) : !admins ? (
            <Skeleton className="mt-4 h-24" />
          ) : (
            <ul className="mt-3 divide-y divide-gray-200">
              {admins.map((admin) => (
                <li
                  key={admin.uid}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-gray-900">
                      {admin.displayName || admin.email}
                    </p>
                    {admin.displayName && (
                      <p className="truncate text-sm text-gray-600">{admin.email}</p>
                    )}
                  </div>
                  {/* საკუთარ რიგს ღილაკი არ აქვს: სერვერი საკუთარ როლის
                      მოხსნას ისედაც უარყოფს, და ღილაკი, რომელიც ყოველთვის
                      შეცდომას აჩენს, ღილაკი არ არის. */}
                  {admin.uid === profile?.uid ? (
                    <Badge tone="info">თქვენ</Badge>
                  ) : (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setRemoveError("");
                        setRemoved("");
                        setRemoving(admin);
                        setRemoveOpen(true);
                      }}
                    >
                      როლის მოხსნა
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {removeError && (
            <div className="mt-3">
              <Notice>{removeError}</Notice>
            </div>
          )}
          {removed && (
            <div className="mt-3">
              <Notice tone="success">{removed}</Notice>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-semibold text-gray-900">
            ადმინისტრატორის დამატება
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            თუ ამ ელფოსტით ანგარიში ჯერ არ არსებობს, ის შეიქმნება თქვენ მიერ
            მითითებული პაროლით. თუ არსებობს, მიენიჭება მხოლოდ როლი.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            <Field label="ელფოსტა" required>
              <Input
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>

            <Field label="სახელი" hint="ჩანს ამ სიაში და შეტყობინებებში">
              <Input
                type="text"
                autoComplete="off"
                maxLength={MAX_ADMIN_NAME}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>

            <Field
              label="პაროლი"
              hint={`მინიმუმ ${MIN_ADMIN_PASSWORD} სიმბოლო. არსებულ ანგარიშზე პაროლი არ იცვლება.`}
            >
              <PasswordInput
                minLength={MIN_ADMIN_PASSWORD}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>

            {error && <Notice>{error}</Notice>}
            {done && <Notice tone="success">{done}</Notice>}

            <div>
              <Button type="submit" disabled={busy}>
                ადმინისტრატორის დამატება
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <ConfirmDialog
        open={confirming}
        title="ადმინისტრატორის დამატება"
        description={`${confirmEmail} მიიღებს სრულ წვდომას პანელზე, მათ შორის ვენდორების საბანკო რეკვიზიტებსა და გადარიცხვებზე. დანარჩენ ადმინისტრატორებს ამის შესახებ შეტყობინება მიუვათ.`}
        confirmLabel="დიახ, დაემატოს"
        busy={busy}
        onConfirm={grant}
        onCancel={() => setConfirming(false)}
      />

      <ConfirmDialog
        open={removeOpen}
        title="ადმინისტრატორის როლის მოხსნა"
        description={
          removing
            ? `${removing.displayName || removing.email} (${removing.email}) მაშინვე დაკარგავს წვდომას პანელზე. ანგარიში და შეკვეთების ისტორია რჩება. დანარჩენ ადმინისტრატორებს ამის შესახებ შეტყობინება მიუვათ.`
            : ""
        }
        confirmLabel="დიახ, მოიხსნას"
        tone="danger"
        busy={removeBusy}
        onConfirm={revoke}
        onCancel={() => setRemoveOpen(false)}
      />
    </>
  );
}
