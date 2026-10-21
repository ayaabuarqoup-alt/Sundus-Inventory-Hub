import { lazy, Suspense, useState, type ReactNode } from "react";
import { Package, Globe } from "lucide-react";

const OnlineTeam = lazy(() => import("./workspace/OnlineTeam").then(module => ({ default: module.OnlineTeam })));

/** Authentication gates the workspace; the server determines role and scope.
 * Keep unsaved drafts mounted across account navigation; business state is remote.
 */
export function SignedInWorkspace({ accountId, arabic, setArabic, account, feedback, logoutPending, onLogout }: {
  accountId: string;
  arabic: boolean;
  setArabic: (value: boolean) => void;
  account: ReactNode;
  feedback: ReactNode;
  logoutPending: boolean;
  onLogout: () => void;
}) {
  const [view, setView] = useState<"workspace" | "account">("workspace");
  const t = (en: string, ar: string) => arabic ? ar : en;
  const signOut = <button disabled={logoutPending} onClick={onLogout}>{t("Sign out", "خروج")}</button>;
  return <>
    <div className="sundus-demo" hidden={view !== "workspace"}>
      <Suspense fallback={<div role="status">{t("Opening your workspace…", "جارٍ فتح مساحة العمل…")}</div>}>
        <OnlineTeam accountId={accountId} ar={arabic} setAr={setArabic} feedback={feedback} accountControls={<>
          <button onClick={() => setView("account")}>{t("My account", "حسابي")}</button>
          {signOut}
        </>}/>
      </Suspense>
    </div>
    {view === "account" && <div className="sundus-auth-shell"><div className="sundus" dir={arabic ? "rtl" : "ltr"}>
      <header><div className="brand"><span className="brandmark"><Package size={25}/></span>{t("Sundus Stock", "مخزون سندس")}</div>
        <div className="row">
          <button onClick={() => setView("workspace")}>{t("Workspace", "مساحة العمل")}</button>
          <button onClick={() => setArabic(!arabic)}><Globe size={16}/>{arabic ? "English" : "العربية"}</button>
          {signOut}
        </div>
      </header>
      <main>{feedback}{account}</main>
    </div></div>}
  </>;
}
